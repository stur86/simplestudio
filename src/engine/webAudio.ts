// The sound engine for browsers. It turns voice plans into Web Audio nodes.

import type { Patch } from "../instruments/model.ts";
import { checkNote, EngineClosedError } from "./engine.ts";
import type { Engine, Note, NoteHandle, OfflineSound } from "./engine.ts";
import { planVoice } from "./voicePlan.ts";
import { SharedWaves, Voice } from "./webAudioVoice.ts";

/** Master level of a new engine, as the `Engine` contract gives it. */
const INITIAL_VOLUME = 0.8;

const MAX_VOICES = 64;

/** Gain of each voice before the limiter, so that one note stays far below the threshold. */
const VOICE_HEADROOM = 0.3;

/** Time constant of a volume change in seconds: fast, but without a click. */
const VOLUME_SMOOTHING = 0.01;

// The limiter holds loud chords near its threshold. The soft clip after it
// catches the short peaks that pass before the limiter reacts.
const LIMIT_THRESHOLD_DB = -6;
const LIMIT_RATIO = 20;
const LIMIT_ATTACK = 0.002; // seconds
const LIMIT_RELEASE = 0.15; // seconds

/**
 * In Chromium a new compressor behaves as if it had just heard a very loud
 * sound, and would make the first note quieter. With this very slow attack for
 * the first moments, it settles without an audible effect.
 */
const SETTLING_ATTACK = 1; // seconds, the slowest permitted
const SETTLING_TIME = 0.03; // seconds

/** Level below which the soft clip changes nothing. */
const CLIP_START = 0.7;

/** Largest input level of the soft clip curve. */
const CLIP_RANGE = 4;

/** Highest output level: a little below 1, so that rounding cannot reach 1. */
const CLIP_CEILING = 0.99;

/** Odd, so that silence is exactly on a point and stays silence. */
const CLIP_POINTS = 8193;

/** The context and the nodes that all voices share. */
interface Graph {
  context: BaseAudioContext;
  waves: SharedWaves;
  /** Voices connect here. Its gain is the master level. */
  input: GainNode;
  /** The last node before the destination. */
  output: AudioNode;
}

/** Settings for `createWebAudioEngine`. */
export interface WebAudioEngineOptions {
  /**
   * Play into this context, for example an OfflineAudioContext in a test. The
   * engine then never closes it. By default the engine creates its own context
   * at the first `resume` or `play`.
   */
  context?: BaseAudioContext;
  /** Leave out the master level, the limiter and the soft clip. Default false. */
  isDry?: boolean;
}

/**
 * Create an engine that plays through Web Audio. Safe to call without a user
 * gesture; the clock is 0 until the context exists.
 */
export function createWebAudioEngine(options: WebAudioEngineOptions = {}): Engine {
  return new WebAudioEngine(options.context, options.isDry);
}

/** The parts of this engine, for an export. */
export const webAudioOfflineSound: OfflineSound = {
  createVoices: (context) => createWebAudioEngine({ context, isDry: true }),
  createMaster: (context) => buildMaster(context, INITIAL_VOLUME).input,
};

/** The Web Audio engine. It is private so that the application depends only on `Engine`. */
class WebAudioEngine implements Engine {
  private graph: Graph | null = null;
  private readonly voices = new Set<Voice>();
  private volume = INITIAL_VOLUME;
  private closed = false;

  constructor(
    private readonly givenContext?: BaseAudioContext,
    private readonly isDry = false,
  ) {}

  async resume(): Promise<void> {
    this.checkOpen();
    const { context } = this.openGraph();
    // An OfflineAudioContext runs when its owner starts it.
    if (context instanceof AudioContext) await context.resume();
  }

  now(): number {
    return (this.graph?.context ?? this.givenContext)?.currentTime ?? 0;
  }

  play(patch: Patch, note: Note, when?: number): NoteHandle {
    checkNote(note, when);
    this.checkOpen();
    const { context, waves, input } = this.openGraph();
    const start = Math.max(when ?? 0, this.now());
    this.makeRoom(start);
    const voice = new Voice({
      context,
      waves,
      plan: planVoice(patch, note),
      controls: patch.controls,
      start,
      output: input,
      onEnded: () => this.voices.delete(voice),
    });
    this.voices.add(voice);
    return {
      release: (releaseTime = 0) => voice.release(Math.max(releaseTime, this.now())),
      cut: () => voice.silence(this.now()),
    };
  }

  stopAll(): void {
    for (const voice of this.voices) voice.silence(this.now());
  }

  setVolume(volume: number): void {
    if (Number.isNaN(volume)) return;
    this.volume = Math.min(1, Math.max(0, volume));
    if (!this.graph) return;
    const { gain } = this.graph.input;
    const now = this.now();
    // Before the clock runs there is no sound that can click.
    if (now === 0) gain.setValueAtTime(this.volume * VOICE_HEADROOM, 0);
    else gain.setTargetAtTime(this.volume * VOICE_HEADROOM, now, VOLUME_SMOOTHING);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.stopAll();
    this.voices.clear();
    if (!this.graph) return;
    this.graph.output.disconnect();
    const { context } = this.graph;
    if (!this.givenContext && context instanceof AudioContext) await context.close();
  }

  /** Raise EngineClosedError if the engine is closed. */
  private checkOpen(): void {
    if (this.closed) throw new EngineClosedError();
  }

  /** Give the shared nodes; make them, and the context if necessary, at the first call. */
  private openGraph(): Graph {
    this.graph ??= buildGraph(this.givenContext ?? new AudioContext(), this.volume, this.isDry);
    return this.graph;
  }

  /** Silence the oldest voice if a new one at `start` would be one too many. */
  private makeRoom(start: number): void {
    // Voices that end before `start` do not count, so notes can be scheduled far ahead.
    const playing = [...this.voices].filter((voice) => voice.occupiedUntil > start);
    if (playing.length < MAX_VOICES) return;
    const oldest = playing.reduce((a, b) => (b.start < a.start ? b : a));
    oldest.silence(start);
  }
}

/** Build the nodes that all voices share. */
function buildGraph(context: BaseAudioContext, volume: number, isDry: boolean): Graph {
  const waves = new SharedWaves(context);
  if (!isDry) return { context, waves, ...buildMaster(context, volume) };
  const input = context.createGain();
  input.connect(context.destination);
  return { context, waves, input, output: input };
}

/** Build the master path: volume, compressor as limiter, soft clip, output. */
function buildMaster(context: BaseAudioContext, volume: number): Pick<Graph, "input" | "output"> {
  const input = context.createGain();
  input.gain.value = volume * VOICE_HEADROOM;

  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = LIMIT_THRESHOLD_DB;
  limiter.knee.value = 0;
  limiter.ratio.value = LIMIT_RATIO;
  limiter.attack.value = SETTLING_ATTACK;
  limiter.attack.setValueAtTime(LIMIT_ATTACK, context.currentTime + SETTLING_TIME);
  limiter.release.value = LIMIT_RELEASE;

  const clipInput = context.createGain();
  clipInput.gain.value = 1 / (compressorMakeupGain() * CLIP_RANGE);
  const clip = context.createWaveShaper();
  clip.curve = softClipCurve();

  input.connect(limiter).connect(clipInput).connect(clip).connect(context.destination);
  return { input, output: clip };
}

/** Give the gain that a DynamicsCompressorNode always adds; the Web Audio standard defines it. */
function compressorMakeupGain(): number {
  const fullScaleReductionDb = -LIMIT_THRESHOLD_DB * (1 - 1 / LIMIT_RATIO);
  return 10 ** ((0.6 * fullScaleReductionDb) / 20);
}

/**
 * Make the soft clip curve for levels from -CLIP_RANGE to CLIP_RANGE. It changes
 * nothing up to CLIP_START, then bends smoothly and stays below 1.
 */
function softClipCurve(): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(CLIP_POINTS);
  const room = 1 - CLIP_START;
  for (let i = 0; i < CLIP_POINTS; i++) {
    const level = CLIP_RANGE * ((2 * i) / (CLIP_POINTS - 1) - 1);
    const excess = Math.max(0, Math.abs(level) - CLIP_START);
    const size = Math.min(Math.abs(level), CLIP_START) + room * Math.tanh(excess / room);
    curve[i] = Math.sign(level) * Math.min(size, CLIP_CEILING);
  }
  return curve;
}
