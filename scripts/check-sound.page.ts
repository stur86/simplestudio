// The browser part of check-sound.ts: renders notes offline and measures them.
// To add checks, append them to `checks` at the end of this file.

import { PRESETS } from "../src/instruments/catalogue.ts";
import { ARPEGGIOS } from "../src/instruments/model.ts";
import type { ArpeggioName, Controls, Patch, Preset, Sound } from "../src/instruments/model.ts";
import { EngineClosedError } from "../src/engine/engine.ts";
import type { Engine } from "../src/engine/engine.ts";
import { envelopeAt } from "../src/engine/voicePlan.ts";
import { createWebAudioEngine } from "../src/engine/webAudio.ts";
import { midiToFreq } from "../src/music/notes.ts";
import { renderSong } from "../src/player/renderSong.ts";
import type { AudioEnding, SongAudio } from "../src/player/renderSong.ts";
import { createInstrument } from "../src/instruments/instrument.ts";
import { applyCommand, createSong } from "../src/song/commands.ts";
import type { SongCommand } from "../src/song/commands.ts";
import type { Song } from "../src/song/model.ts";

/** One measured value and if it is good. */
interface Measurement {
  ok: boolean;
  text: string;
}

/** One line of the report. An exception in `run` is a failure. */
interface Check {
  name: string;
  run(): Promise<Measurement[]>;
}

/** Result of one check, as the runner receives it. */
export interface CheckResult {
  ok: boolean;
  detail: string;
}

declare global {
  interface Window {
    soundChecks: { names: string[]; run(index: number): Promise<CheckResult> };
  }
}

// ---- Constants ----

const RATE = 48000;
/** Frames in one block of Web Audio. Actions during a render occur at a block start. */
const BLOCK = 128;
/** Largest permitted constant delay of the output, in seconds. */
const MAX_LATENCY = 0.01;
/** Largest absolute sample that counts as silence (-80 dB). */
const SILENCE = 1e-4;
/** Largest permitted pitch error in cents. */
const PITCH_TOLERANCE = 5;
/** Low trim, so that the limiter does not change the level of a note. */
const QUIET_DB = -12;
/** Velocity at which the brightness is as designed. */
const VELOCITY = 0.8;
/** High note for measurements that need a good time resolution (1760 Hz). */
const FAST_PITCH = 93;

// ---- Measurements ----

const show = (value: number) => (Number.isFinite(value) ? String(+value.toPrecision(3)) : `${value}`);

function atMost(label: string, value: number, limit: number): Measurement {
  return { ok: value <= limit, text: `${label} ${show(value)} (max ${show(limit)})` };
}

function atLeast(label: string, value: number, limit: number): Measurement {
  return { ok: value >= limit, text: `${label} ${show(value)} (min ${show(limit)})` };
}

function near(label: string, value: number, target: number, tolerance: number): Measurement {
  return {
    ok: Math.abs(value - target) <= tolerance,
    text: `${label} ${show(value)} (${show(target)} +-${show(tolerance)})`,
  };
}

function isTrue(label: string, ok: boolean): Measurement {
  return { ok, text: `${label} ${ok ? "yes" : "NO"}` };
}

// ---- Patches ----

function patchOf(sound: Sound, controls: Partial<Controls> = {}, trimDb = QUIET_DB): Patch {
  return {
    sound,
    trimDb,
    controls: {
      attack: 0.005,
      decay: 0.1,
      sustain: 1,
      release: 0.05,
      brightness: 0,
      vibratoDepth: 0,
      vibratoRate: 5,
      vibratoDelay: 0,
      arpeggio: "off",
      arpeggioRate: 10,
      ...controls,
    },
  };
}

const SINE: Sound = { type: "analog", oscillators: [{ wave: "sine", level: 1 }] };
const TRIANGLE: Sound = { type: "analog", oscillators: [{ wave: "triangle", level: 1 }] };
const SAW: Sound = { type: "analog", oscillators: [{ wave: "saw", level: 1 }] };
const SQUARE: Sound = { type: "analog", oscillators: [{ wave: "pulse", level: 1 }] };
const NARROW_PULSE: Sound = {
  type: "analog",
  oscillators: [{ wave: "pulse", width: 0.25, level: 1 }],
};
const NOISE: Sound = { type: "analog", oscillators: [], noise: 1 };
const FILTERED: Sound = {
  type: "analog",
  oscillators: [
    { wave: "saw", level: 0.6, cents: -6 },
    { wave: "saw", level: 0.6, cents: 6 },
  ],
  noise: 0.1,
  filter: { type: "lowpass", cutoff: 1200, keyTrack: 0.5, q: 4, envOctaves: 2, envDecay: 0.2 },
};
const FM: Sound = {
  type: "fm",
  pairs: [{ carrier: 1, modulator: 2, index: 1, indexDecay: 0.2, indexSustain: 0.5, level: 1 }],
};
const PLUCK: Sound = { type: "pluck", ring: 4, tone: 0.5 };

const SOUNDS: Record<string, Sound> = {
  sine: SINE,
  triangle: TRIANGLE,
  saw: SAW,
  square: SQUARE,
  "narrow pulse": NARROW_PULSE,
  noise: NOISE,
  "filtered saws": FILTERED,
  fm: FM,
  pluck: PLUCK,
};

// ---- Rendering ----

/** Move a time to the start of a block, where a render can stop for an action. */
const grid = (time: number) => (Math.round((time * RATE) / BLOCK) * BLOCK) / RATE;

/** Do an action during a render, at a time from `grid`. */
type At = (time: number, action: () => void) => void;

/** Render what `score` plays. An error in an action makes the render fail. */
async function render(
  seconds: number,
  score: (engine: Engine, at: At, context: OfflineAudioContext) => void,
): Promise<Float32Array> {
  const context = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  const errors: unknown[] = [];
  const actionsAt = new Map<number, (() => void)[]>();
  const at: At = (time, action) => {
    const actions = actionsAt.get(time);
    if (actions) {
      actions.push(action);
      return;
    }
    // The context permits only one stop at each time.
    const list = [action];
    actionsAt.set(time, list);
    void context.suspend(time).then(() => {
      try {
        for (const act of list) act();
      } catch (error) {
        errors.push(error);
      }
      return context.resume();
    });
  };
  score(createWebAudioEngine({ context }), at, context);
  const buffer = await context.startRendering();
  if (errors.length > 0) throw errors[0];
  return buffer.getChannelData(0);
}

/** Render one held note that starts at 0. */
function renderHeld(patch: Patch, pitch: number, seconds: number, velocity = VELOCITY) {
  return render(seconds, (engine) => void engine.play(patch, { pitch, velocity }));
}

// ---- Analysis ----

const frame = (time: number) => Math.round(time * RATE);

/** Largest absolute sample between two times. Infinity if a sample is not finite. */
function peak(samples: Float32Array, from = 0, to = samples.length / RATE): number {
  let largest = 0;
  for (const value of samples.subarray(Math.max(0, frame(from)), frame(to))) {
    if (!Number.isFinite(value)) return Infinity;
    largest = Math.max(largest, Math.abs(value));
  }
  return largest;
}

/** Largest change from one sample to the next between two times. */
function largestStep(samples: Float32Array, from: number, to: number): number {
  let largest = 0;
  for (let i = Math.max(1, frame(from)); i < Math.min(samples.length, frame(to)); i++) {
    largest = Math.max(largest, Math.abs(samples[i]! - samples[i - 1]!));
  }
  return largest;
}

/** Largest change of the slope: a click is a large value, a smooth sine is not. */
function largestBend(samples: Float32Array): number {
  let largest = 0;
  for (let i = 2; i < samples.length; i++) {
    largest = Math.max(largest, Math.abs(samples[i]! - 2 * samples[i - 1]! + samples[i - 2]!));
  }
  return largest;
}

/** Part of the samples that repeat a high level exactly: the flat tops of clipped waves. */
function flatPart(samples: Float32Array, from: number): number {
  const part = samples.subarray(frame(from));
  const high = peak(part) * 0.7;
  return part.filter((value, i) => Math.abs(value) > high && value === part[i - 1]).length / part.length;
}

/** Time of the first sample that is not silence. Infinity if there is none. */
function onset(samples: Float32Array, from = 0): number {
  const index = samples.findIndex((value, i) => i >= frame(from) && Math.abs(value) > SILENCE);
  return index < 0 ? Infinity : index / RATE;
}

/** Measure the partial at `freq` in a Hann window of `width` seconds round `time`. */
function partial(samples: Float32Array, freq: number, time: number, width: number) {
  const length = Math.round(width * RATE);
  const first = frame(time) - Math.floor(length / 2);
  let real = 0;
  let imag = 0;
  let sum = 0;
  for (let i = 0; i < length; i++) {
    const weight = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / length);
    const angle = (2 * Math.PI * freq * (first + i)) / RATE;
    const value = (samples[first + i] ?? 0) * weight;
    real += value * Math.cos(angle);
    imag -= value * Math.sin(angle);
    sum += weight;
  }
  return { level: (2 * Math.hypot(real, imag)) / sum, phase: Math.atan2(imag, real) };
}

/** Level of the partial at `freq` between two times. */
const levelOf = (samples: Float32Array, freq: number, from: number, to: number) =>
  partial(samples, freq, (from + to) / 2, to - from).level;

/** Difference in cents between the partial near `freq` at `time` and `freq`. */
function centsOff(samples: Float32Array, freq: number, time: number, width = 4 / freq): number {
  const hop = 16 / RATE; // short, so that the phase cannot turn more than half a cycle
  const before = partial(samples, freq, time - hop / 2, width);
  const after = partial(samples, freq, time + hop / 2, width);
  if (before.level < SILENCE || after.level < SILENCE) return Infinity;
  let turn = (after.phase - before.phase) / (2 * Math.PI);
  turn -= Math.round(turn);
  const ratio = 1 + turn / hop / freq;
  return ratio > 0 ? 1200 * Math.log2(ratio) : -Infinity;
}

/** Find the constant delay of the output that gives the smallest error. */
function alignDelay(errorAt: (delay: number) => number): { delay: number; error: number } {
  let best = { delay: 0, error: Infinity };
  for (let delay = 0; delay <= MAX_LATENCY + 1e-9; delay += 0.00025) {
    const error = errorAt(delay);
    if (error < best.error) best = { delay, error };
  }
  return best;
}

/** Times from `from` up to `to`. */
function times(from: number, to: number, step: number): number[] {
  return Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
}

/** Power spectrum with a Blackman-Harris window (side lobes at -92 dB). `size`: power of 2. */
function powerSpectrum(samples: Float32Array, from: number, size: number): Float64Array {
  const real = new Float64Array(size);
  const imag = new Float64Array(size);
  const first = frame(from);
  for (let i = 0, j = 0; i < size; i++) {
    const angle = (2 * Math.PI * i) / size;
    const weight =
      0.35875 - 0.48829 * Math.cos(angle) + 0.14128 * Math.cos(2 * angle) - 0.01168 * Math.cos(3 * angle);
    real[j] = (samples[first + i] ?? 0) * weight;
    // Count j up with its bits in reversed order.
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j |= bit;
  }
  for (let half = 1; half < size; half *= 2) {
    for (let k = 0; k < half; k++) {
      const cos = Math.cos((Math.PI * k) / half);
      const sin = -Math.sin((Math.PI * k) / half);
      for (let a = k; a < size; a += 2 * half) {
        const b = a + half;
        const re = real[b]! * cos - imag[b]! * sin;
        const im = real[b]! * sin + imag[b]! * cos;
        real[b] = real[a]! - re;
        imag[b] = imag[a]! - im;
        real[a]! += re;
        imag[a]! += im;
      }
    }
  }
  return Float64Array.from({ length: size / 2 }, (_, i) => real[i]! ** 2 + imag[i]! ** 2);
}

// ---- Checks for any patch; also usable for presets ----

/** One note is not silent, stays in +-1, ends, and does not click. */
function noteCheck(name: string, patch: Patch, pitch: number, velocity = VELOCITY): Check {
  return {
    name: `note: ${name} at pitch ${pitch}`,
    async run() {
      const { attack, release } = patch.controls;
      const start = 0.1;
      const released = start + Math.max(0.5, attack * 1.2);
      const end = released + 1.6 * release;
      const samples = await render(end + 0.15, (engine) => {
        engine.play(patch, { pitch, velocity }, start).release(released);
      });
      const loudest = peak(samples);
      const begin = onset(samples);
      const steady = largestStep(samples, released - 0.1, released);
      return [
        atLeast("peak", loudest, 0.01),
        atMost("peak", loudest, 1),
        atMost("before start", peak(samples, 0, start), SILENCE),
        // The attack is linear, so only a jump can give a high level this early.
        atMost("start jump", peak(samples, begin, begin + Math.min(attack / 5, 0.002)) / loudest, 0.35),
        atMost(
          "step at release",
          largestStep(samples, released - 0.002, released + 0.02),
          1.5 * steady + SILENCE,
        ),
        atMost("end jump", peak(samples, end - 0.002, end + 0.02) / loudest, 0.01),
        atMost("after end", peak(samples, end + MAX_LATENCY + 0.005), SILENCE),
      ];
    },
  };
}

/** A steady note of one oscillator has no energy outside its harmonics. */
function falseToneCheck(name: string, patch: Patch, pitch = 96, minPeak = 0.01): Check {
  return {
    name: `false tones: ${name} at pitch ${pitch}`,
    async run() {
      const size = 16384;
      const start = 0.3;
      const samples = await renderHeld(patch, pitch, start + size / RATE + 0.05);
      const power = powerSpectrum(samples, start, size);
      const spacing = (midiToFreq(pitch) * size) / RATE; // bins between harmonics
      let inside = 0;
      let outside = 0;
      power.forEach((value, bin) => {
        const harmonic = Math.round(bin / spacing);
        // The window spreads each partial over 4 bins on each side.
        if (harmonic >= 1 && Math.abs(bin - harmonic * spacing) <= 6) inside += value;
        else outside += value;
      });
      return [
        atLeast("peak", peak(samples), minPeak),
        atMost("dB outside harmonics", 10 * Math.log10(outside / inside), -50),
      ];
    },
  };
}

// ---- Notes ----

const noteChecks: Check[] = [
  ...Object.entries(SOUNDS).map(([name, sound]) => noteCheck(name, patchOf(sound, {}, 0), 60)),
  noteCheck("sine with long stages", patchOf(SINE, { attack: 0.6, decay: 1, sustain: 0.5, release: 1 }, 0), 60),
  noteCheck("pluck, fast attack", patchOf(PLUCK, { attack: 0.001 }, 0), 72, 1),
  noteCheck("sine that decays to 0", patchOf(SINE, { decay: 0.1, sustain: 0 }, 0), 72),
  ...["sine", "saw", "filtered saws", "fm", "pluck"].flatMap((name) =>
    [0, 127].map((pitch): Check => ({
      name: `limit: ${name} at pitch ${pitch}`,
      async run() {
        const loudest = peak(await renderHeld(patchOf(SOUNDS[name]!, {}, 0), pitch, 0.5));
        return [atLeast("peak", loudest, 0.001), atMost("peak", loudest, 1)];
      },
    })),
  ),
];

/** A smooth sine shows each click as a large bend. */
const clickChecks: Check[] = (
  [
    ["release in the sustain stage", 0.4037],
    ["release in the attack stage", 0.0113],
    ["release in the decay stage", 0.0531],
  ] as const
).map(([name, held]) => ({
  name: `click: ${name}`,
  async run() {
    const patch = patchOf(SINE, { attack: 0.02, decay: 0.1, sustain: 0.6, release: 0.1 });
    const samples = await render(0.8, (engine) => {
      engine.play(patch, { pitch: 57, velocity: VELOCITY }, 0.05).release(0.05 + held);
    });
    const loudest = peak(samples);
    return [atLeast("peak", loudest, 0.01), atMost("bend", largestBend(samples) / loudest, 0.01)];
  },
}));

// ---- Envelope ----

const STAGES = { attack: 0.1, decay: 0.3, sustain: 0.4, release: 0.2 };

/** The level follows `envelopeAt` from `start`, then falls from `released`. */
function envelopeCheck(
  name: string,
  start: number,
  released: number,
  score: (engine: Engine, patch: Patch, at: At) => void,
): Check {
  return {
    name: `envelope: ${name}`,
    async run() {
      const seconds = 1.4;
      const samples = await render(seconds, (engine, at) => score(engine, patchOf(SINE, STAGES), at));
      const expected = (time: number) =>
        time < released
          ? envelopeAt(STAGES, time - start)
          : envelopeAt(STAGES, released - start) *
            Math.exp((-5 * (time - released)) / STAGES.release);
      const freq = midiToFreq(FAST_PITCH);
      const points = times(0.02, seconds - 0.02, 0.005).map((time) => ({
        time,
        level: partial(samples, freq, time, 4 / freq).level,
      }));
      /** Scale the expected curve to the measured one and give the largest difference. */
      const compare = (delay: number) => {
        const targets = points.map(({ time }) => expected(time - delay));
        const gain =
          points.reduce((sum, { level }, i) => sum + level * targets[i]!, 0) /
          targets.reduce((sum, target) => sum + target ** 2, 0);
        const errors = points.map(({ level }, i) => Math.abs(level / gain - targets[i]!));
        return { gain, error: Math.max(...errors) };
      };
      const { delay, error } = alignDelay((delay) => compare(delay).error);
      const { gain } = compare(delay);
      return [
        atLeast("level", gain, 0.01),
        atMost("largest error", error, 0.02),
        atMost("latency ms", delay * 1000, MAX_LATENCY * 1000),
      ];
    },
  };
}

const NOTE = { pitch: FAST_PITCH, velocity: VELOCITY };
const LIVE = grid(0.3);

/**
 * Play a note without sound from time 0. A new DynamicsCompressorNode changes
 * its gain during the first 0.1 s, which hides the envelope of the first note.
 */
function warmUp(engine: Engine): void {
  engine.play(patchOf(SINE), { pitch: 60, velocity: 0 });
}

const envelopeChecks: Check[] = [
  envelopeCheck("release in the sustain stage", 0.1, 0.9, (engine, patch) => {
    engine.play(patch, NOTE, 0.1).release(0.9);
  }),
  envelopeCheck("release in the decay stage", 0.1, 0.27, (engine, patch) => {
    engine.play(patch, NOTE, 0.1).release(0.27);
  }),
  envelopeCheck("release in the attack stage", 0.1, 0.16, (engine, patch) => {
    engine.play(patch, NOTE, 0.1).release(0.16);
  }),
  envelopeCheck("live release in the attack stage", 0.25, LIVE, (engine, patch, at) => {
    const handle = engine.play(patch, NOTE, 0.25);
    at(LIVE, () => handle.release());
  }),
  envelopeCheck("live release in the decay stage", 0.1, LIVE, (engine, patch, at) => {
    const handle = engine.play(patch, NOTE, 0.1);
    at(LIVE, () => handle.release());
  }),
  envelopeCheck("a release in the past means now", 0.1, LIVE, (engine, patch, at) => {
    const handle = engine.play(patch, NOTE, 0.1);
    at(LIVE, () => handle.release(0.15));
  }),
  envelopeCheck("only the first release has an effect", 0.1, 0.7, (engine, patch, at) => {
    const handle = engine.play(patch, NOTE, 0.1);
    handle.release(0.7);
    handle.release(0.2);
    at(LIVE, () => handle.release());
  }),
  envelopeCheck("a start in the past means now", LIVE, 0.9, (engine, patch, at) => {
    warmUp(engine);
    at(LIVE, () => engine.play(patch, NOTE, 0.05).release(0.9));
  }),
  envelopeCheck("no start time means now", LIVE, 0.9, (engine, patch, at) => {
    warmUp(engine);
    at(LIVE, () => engine.play(patch, NOTE).release(0.9));
  }),
  envelopeCheck("later changes to the patch have no effect", 0.1, 0.9, (engine, patch) => {
    const handle = engine.play(patch, NOTE, 0.1);
    Object.assign(patch.controls, { attack: 1, sustain: 1, release: 4, vibratoDepth: 2 });
    handle.release(0.9);
  }),
  {
    name: "envelope: a release before the start makes no sound",
    async run() {
      const samples = await render(0.6, (engine) => {
        engine.play(patchOf(SINE, STAGES), NOTE, 0.2).release(0.1);
      });
      return [atMost("peak", peak(samples), SILENCE)];
    },
  },
];

// ---- Pitch ----

/** Largest pitch error in cents, after the constant delay of the output is removed. */
function pitchError(
  samples: Float32Array,
  points: number[],
  freqAt: (time: number) => number,
  width?: number,
): Measurement[] {
  const { delay, error } = alignDelay((delay) =>
    Math.max(
      ...points.map((time) =>
        Math.abs(centsOff(samples, freqAt(time), time + delay, width ?? 4 / freqAt(time))),
      ),
    ),
  );
  return [
    atMost("cents off", error, PITCH_TOLERANCE),
    atMost("latency ms", delay * 1000, MAX_LATENCY * 1000),
  ];
}

const pitchChecks: Check[] = [
  ...(
    [
      ["sine", SINE, [33, 60, 69, 108]],
      ["square", SQUARE, [33, 60, 69, 96]],
      ["narrow pulse", NARROW_PULSE, [33, 69, 96]],
      ["fm", FM, [33, 60, 69, 96]],
      ["pluck", PLUCK, [40, 60, 69, 96]],
    ] as const
  ).map(([name, sound, pitches]): Check => ({
    name: `pitch: ${name}`,
    async run() {
      const errors = await Promise.all(
        pitches.map(async (pitch) => {
          const samples = await renderHeld(patchOf(sound), pitch, 0.5);
          return near(`${pitch}:`, centsOff(samples, midiToFreq(pitch), 0.2, 0.2), 0, PITCH_TOLERANCE);
        }),
      );
      return errors;
    },
  })),
  {
    name: "pitch: oscillator offsets",
    async run() {
      const offset: Sound = {
        type: "analog",
        oscillators: [{ wave: "sine", level: 1, semitones: 7, cents: 20 }],
      };
      const samples = await renderHeld(patchOf(offset), 69, 0.5);
      return [near("cents off", centsOff(samples, midiToFreq(76.2), 0.25, 0.2), 0, PITCH_TOLERANCE)];
    },
  },
  {
    name: "pitch: pitchDrop falls linearly and arrives",
    async run() {
      const drop: Sound = { ...SINE, pitchDrop: { semitones: 12, time: 0.2 } };
      const start = 0.1;
      const samples = await render(0.8, (engine) => void engine.play(patchOf(drop), NOTE, start));
      const semitones = (time: number) => 12 * Math.max(0, 1 - (time - start) / 0.2);
      return pitchError(samples, times(start + 0.01, 0.75, 0.01), (time) =>
        midiToFreq(FAST_PITCH + semitones(time)),
      );
    },
  },
];

// ---- Arpeggio ----

/** Each step has its pitch from its start to its end, so there is no glide. */
function arpeggioCheck(name: string, sound: Sound, arpeggio: ArpeggioName, rate: number): Check {
  return {
    name: `arpeggio: ${name}, ${arpeggio}, ${rate} steps/s`,
    async run() {
      const pattern = ARPEGGIOS[arpeggio];
      const start = 0.1;
      const stepCount = pattern.length * 2 + 1;
      const patch = patchOf(sound, { arpeggio, arpeggioRate: rate });
      const samples = await render(start + stepCount / rate + 0.1, (engine) => {
        engine.play(patch, NOTE, start);
      });
      const freqAt = (time: number) =>
        midiToFreq(FAST_PITCH + pattern[Math.floor((time - start) * rate) % pattern.length]!);
      // The measuring window must not touch the next step. The attack is also skipped.
      const margin = 0.0025;
      const points = Array.from({ length: stepCount }, (_, step) => {
        const from = start + step / rate;
        return times(from + (step === 0 ? 0.005 : margin), from + 1 / rate - margin, 0.004);
      }).flat();
      return pitchError(samples, points, freqAt);
    },
  };
}

const arpeggioChecks: Check[] = [
  arpeggioCheck("sine", SINE, "major", 10),
  arpeggioCheck("sine", SINE, "octave", 40),
  arpeggioCheck("fm", FM, "minor", 10),
  arpeggioCheck("pluck", PLUCK, "major", 10),
  arpeggioCheck("pluck", PLUCK, "fifth", 20),
];

// ---- Vibrato ----

/** Pitch of a note with vibrato, in cents from the note, each 2 ms. */
async function vibratoTrack(sound: Sound, controls: Partial<Controls>, seconds: number) {
  const samples = await renderHeld(patchOf(sound, controls), FAST_PITCH, seconds + 0.02);
  return times(0.012, seconds, 0.002).map((time) => ({
    time,
    cents: centsOff(samples, midiToFreq(FAST_PITCH), time),
  }));
}

const largestCents = (track: { cents: number }[]) =>
  Math.max(...track.map(({ cents }) => Math.abs(cents)));

const vibratoChecks: Check[] = [
  ...(["sine", "fm", "pluck"] as const).map((name): Check => ({
    name: `vibrato: depth and rate, ${name}`,
    async run() {
      const track = await vibratoTrack(SOUNDS[name]!, { vibratoDepth: 0.5, vibratoRate: 6 }, 1);
      const cents = track.map((point) => point.cents);
      // Times at which the pitch rises through the note, one for each cycle.
      const crossings = track.filter(
        (point, i) => i > 0 && track[i - 1]!.cents < 0 && point.cents >= 0,
      );
      const cycles = crossings.length - 1;
      return [
        near("highest cents", Math.max(...cents), 50, 4),
        near("lowest cents", Math.min(...cents), -50, 4),
        near("rate", cycles / (crossings.at(-1)!.time - crossings[0]!.time), 6, 0.1),
      ];
    },
  })),
  {
    name: "vibrato: rises during the delay",
    async run() {
      const controls = { vibratoDepth: 1, vibratoRate: 10, vibratoDelay: 1 };
      const track = await vibratoTrack(SINE, controls, 1.5);
      // The largest deviation in one cycle of 0.1 s shows the depth in that cycle.
      const depth = (from: number) =>
        largestCents(track.filter(({ time }) => time >= from && time < from + 0.1));
      return [
        atMost("cents at 0..0.1 s", depth(0), 12),
        near("cents at 0.45..0.55 s", depth(0.45), 50, 8),
        near("cents after the delay", depth(1.2), 100, 5),
      ];
    },
  },
];

// ---- Timbre ----

/** Levels of harmonics of a steady C4, as a fraction of the first one. */
async function harmonics(patch: Patch, numbers: number[], from = 0.2, seconds = 0.2) {
  const samples = await renderHeld(patch, 60, from + seconds + 0.1);
  const level = (n: number) => levelOf(samples, midiToFreq(60) * n, from, from + seconds);
  return numbers.map((n) => level(n) / level(1));
}

const timbreChecks: Check[] = [
  falseToneCheck("saw", patchOf(SAW)),
  falseToneCheck("square", patchOf(SQUARE)),
  falseToneCheck("narrow pulse", patchOf(NARROW_PULSE)),
  ...(
    [
      ["sine", SINE, [0, 0, 0]],
      ["triangle", TRIANGLE, [0, 1 / 9, 0]],
      ["saw", SAW, [1 / 2, 1 / 3, 1 / 4]],
      ["square", SQUARE, [0, 1 / 3, 0]],
      ["narrow pulse", NARROW_PULSE, [Math.SQRT1_2, 1 / 3, 0]],
    ] as const
  ).map(([name, sound, targets]): Check => ({
    name: `wave: ${name} has the correct harmonics`,
    async run() {
      const levels = await harmonics(patchOf(sound), [2, 3, 4]);
      return levels.map((level, i) => near(`harmonic ${i + 2}`, level, targets[i]!, 0.01));
    },
  })),
  {
    name: "fm: index falls to its sustain value",
    async run() {
      const pair = { carrier: 1, modulator: 4, index: 2, indexDecay: 0.1, indexSustain: 0.5, level: 1 };
      const [lower, upper] = await harmonics(patchOf({ type: "fm", pairs: [pair] }), [3, 5], 0.4);
      // Bessel functions for index 1: J1 / J0 = 0.4401 / 0.7652.
      return [near("harmonic 3", lower!, 0.575, 0.02), near("harmonic 5", upper!, 0.575, 0.02)];
    },
  },
  {
    name: "filter: lowpass removes high harmonics after the sweep",
    async run() {
      const sound: Sound = {
        ...SAW,
        filter: { type: "lowpass", cutoff: 500, keyTrack: 0, q: 0.7, envOctaves: 5, envDecay: 0.3 },
      };
      const [early] = await harmonics(patchOf(sound), [10], 0.01, 0.03);
      const [late] = await harmonics(patchOf(sound), [10], 0.6);
      return [
        atLeast("harmonic 10 at the start", early!, 0.05),
        atMost("harmonic 10 after the sweep", late!, 0.01),
      ];
    },
  },
];

// ---- Levels ----

/** Level of a steady quiet sine at `from`..`from` + 0.2 s. */
async function sineLevel(
  setUp: (engine: Engine, at: At) => void,
  { velocity = VELOCITY, trimDb = QUIET_DB, from = 0.2 } = {},
): Promise<number> {
  const samples = await render(from + 0.25, (engine, at) => {
    setUp(engine, at);
    engine.play(patchOf(SINE, {}, trimDb), { pitch: 69, velocity });
  });
  return levelOf(samples, 440, from, from + 0.2);
}

const levelChecks: Check[] = [
  {
    name: "level: velocity and trim",
    async run() {
      const normal = await sineLevel(() => {});
      // The brightness filter is far above this sine, so only the level changes.
      const soft = await sineLevel(() => {}, { velocity: 0.4 });
      const trimmed = await sineLevel(() => {}, { trimDb: QUIET_DB - 6 });
      return [
        atLeast("level", normal, 0.01),
        near("velocity 0.4 / 0.8", soft / normal, 0.5 ** 1.5, 0.01),
        near("trim -6 dB", trimmed / normal, 10 ** (-6 / 20), 0.01),
        atMost("velocity 0", await sineLevel(() => {}, { velocity: 0 }), SILENCE),
      ];
    },
  },
  {
    name: "volume: 0, 0.5, clamping and NaN",
    async run() {
      const full = await sineLevel((engine) => engine.setVolume(1));
      const ratio = async (...volumes: number[]) =>
        (await sineLevel((engine) => volumes.forEach((volume) => engine.setVolume(volume)))) / full;
      return [
        atLeast("level at 1", full, 0.01),
        near("initial", await ratio(), 0.8, 0.01),
        near("0.5", await ratio(0.5), 0.5, 0.01),
        near("0", await ratio(0), 0, 0.001),
        near("-1", await ratio(-1), 0, 0.001),
        near("7", await ratio(0.5, 7), 1, 0.01),
        near("0.5 then NaN", await ratio(0.5, NaN), 0.5, 0.01),
      ];
    },
  },
  {
    name: "volume: a change applies to a sounding note",
    async run() {
      const before = await sineLevel(() => {}, { from: 0.5 });
      const after = await sineLevel((engine, at) => at(LIVE, () => engine.setVolume(0.4)), { from: 0.5 });
      return [atLeast("level", before, 0.01), near("0.4 / 0.8", after / before, 0.5, 0.01)];
    },
  },
  ...(["sine", "saw", "square"] as const).map((name): Check => ({
    name: `limiter: chord of 8 notes, ${name}`,
    async run() {
      const patch = patchOf(SOUNDS[name]!, { attack: 0.001 }, 0);
      const samples = await render(1, (engine) => {
        engine.setVolume(1);
        for (const pitch of [36, 48, 55, 60, 64, 67, 72, 76]) {
          engine.play(patch, { pitch, velocity: 1 }, 0.1);
        }
      });
      const loudest = peak(samples);
      return [
        atLeast("peak", loudest, 0.1),
        atMost("peak", loudest, 1),
        // A limiter lowers the level; it must not cut the tops of a steady chord.
        atMost("part with cut tops", flatPart(samples, 0.3), 0.001),
      ];
    },
  })),
];

// ---- Time, voices and life cycle ----

/** True if `action` throws an error of `type`. */
function throws(action: () => unknown, type: new (...args: never[]) => Error): boolean {
  try {
    action();
  } catch (error) {
    return error instanceof type;
  }
  return false;
}

/** True if `action` gives a promise that rejects with an error of `type`. */
async function rejects(action: () => Promise<unknown>, type: new () => Error): Promise<boolean> {
  return action().then(
    () => false,
    (error) => error instanceof type,
  );
}

/** Run `action` and collect each AudioContext that is created during it. */
async function withContextList(action: (created: AudioContext[]) => Promise<Measurement[]>) {
  const Original = window.AudioContext;
  const created: AudioContext[] = [];
  window.AudioContext = class extends Original {
    constructor(options?: AudioContextOptions) {
      super(options);
      created.push(this);
    }
  };
  try {
    return await action(created);
  } finally {
    window.AudioContext = Original;
    for (const context of created) if (context.state !== "closed") void context.close();
  }
}

/** 70 pitches; the first 6 are far from the others. */
const MANY_PITCHES = [102, 104, 106, 108, 110, 112, ...times(33, 96, 1)];

/** Play 70 notes and check that the first 6 stop and the 7th continues. */
function voiceLimitCheck(name: string, firstStart: number, otherStart: number): Check {
  return {
    name: `voices: 70 notes, ${name}`,
    async run() {
      const patch = patchOf(SINE, {}, -36);
      const samples = await render(0.9, (engine, at) => {
        const play = (pitches: number[]) => () => {
          for (const pitch of pitches) engine.play(patch, { pitch, velocity: VELOCITY });
        };
        at(firstStart, play(MANY_PITCHES.slice(0, 6)));
        at(otherStart, play(MANY_PITCHES.slice(6)));
      });
      const from = otherStart + 0.02 + MAX_LATENCY + 0.01;
      const level = (pitch: number) => levelOf(samples, midiToFreq(pitch), from, from + 0.3);
      const seventh = level(MANY_PITCHES[6]!);
      return [
        atLeast("level of note 7", seventh, 0.001),
        atMost("notes 1-6 / note 7", Math.max(...MANY_PITCHES.slice(0, 6).map(level)) / seventh, 0.02),
      ];
    },
  };
}

const lifeChecks: Check[] = [
  {
    name: "time: a future note starts at its time",
    async run() {
      const patch = patchOf(SINE, { attack: 0.001, release: 0.02 }, 0);
      const samples = await render(0.7, (engine) => {
        engine.play(patch, NOTE, 0.1).release(0.2);
        engine.play(patch, NOTE, 0.4503);
      });
      const first = onset(samples);
      const second = onset(samples, 0.3);
      const tolerance = MAX_LATENCY / 2 + 0.0003;
      return [
        near("first", first, 0.1 + MAX_LATENCY / 2, tolerance),
        near("second", second, 0.4503 + MAX_LATENCY / 2, tolerance),
        near("ms between", (second - first) * 1000, 350.3, 0.2),
      ];
    },
  },
  {
    name: "time: now is the clock of the context",
    async run() {
      const differences: number[] = [];
      await render(0.6, (engine, at, context) => {
        const compare = () => differences.push(Math.abs(engine.now() - context.currentTime));
        compare();
        at(LIVE, compare);
        at(grid(0.5), compare);
      });
      return [near("readings", differences.length, 3, 0), atMost("difference", Math.max(...differences), 0.001)];
    },
  },
  {
    name: "stopAll: silences sounding and future notes, then new notes sound",
    async run() {
      const patch = patchOf(SINE, { release: 4 });
      const again = grid(0.9);
      const samples = await render(1.2, (engine, at) => {
        const handles = [
          engine.play(patch, NOTE),
          engine.play(patch, { ...NOTE, pitch: 60 }),
          engine.play(patch, { ...NOTE, pitch: 64 }),
          engine.play(patch, { ...NOTE, pitch: 67 }, 0.6),
          engine.play(patch, { ...NOTE, pitch: 72 }, LIVE + 0.01),
        ];
        handles[1]!.release(0.2);
        handles[2]!.release(0.7);
        at(LIVE, () => {
          engine.stopAll();
          for (const handle of handles) handle.release();
        });
        at(again, () => engine.play(patch, NOTE));
      });
      return [
        atLeast("peak before", peak(samples, 0.1, LIVE), 0.01),
        atMost("peak after", peak(samples, LIVE + 0.05 + MAX_LATENCY, again), SILENCE),
        atLeast("peak of a new note", peak(samples, again), 0.01),
      ];
    },
  },
  {
    name: "cut: silences its own notes, also future ones, and no others",
    async run() {
      const patch = patchOf(SINE, { release: 4 });
      const renderCuts = (keepOne: boolean) =>
        render(1.2, (engine, at) => {
          const handles = [
            engine.play(patch, NOTE),
            engine.play(patch, { ...NOTE, pitch: 60 }),
            engine.play(patch, { ...NOTE, pitch: 64 }, LIVE + 0.01),
            engine.play(patch, { ...NOTE, pitch: 67 }, 0.6),
          ];
          handles[1]!.release(0.7);
          if (keepOne) engine.play(patch, { ...NOTE, pitch: 72 });
          at(LIVE, () => {
            for (const handle of handles) handle.cut();
            for (const handle of handles) handle.release();
          });
        });
      const [cut, kept] = await Promise.all([renderCuts(false), renderCuts(true)]);
      return [
        atLeast("peak before", peak(cut, 0.1, LIVE), 0.01),
        atMost("peak after", peak(cut, LIVE + 0.05 + MAX_LATENCY), SILENCE),
        atLeast("peak of the note that stays", peak(kept, 0.9), 0.01),
      ];
    },
  },
  {
    name: "release: no error after the note has ended",
    async run() {
      const samples = await render(0.8, (engine, at) => {
        const handle = engine.play(patchOf(SINE), NOTE);
        handle.release(0.1);
        const short = engine.play(patchOf(SINE, { sustain: 0 }), NOTE);
        at(grid(0.6), () => {
          handle.release();
          short.release();
        });
      });
      return [atLeast("peak", peak(samples), 0.01), atMost("peak at the end", peak(samples, 0.6), SILENCE)];
    },
  },
  {
    name: "close: silence, errors, second call",
    async run() {
      const later: Promise<Measurement>[] = [];
      const samples = await render(0.8, (engine, at) => {
        const handle = engine.play(patchOf(SINE, { release: 4 }), NOTE);
        engine.play(patchOf(SINE), NOTE, 0.5);
        at(LIVE, () => {
          const closed = engine.close().then(() => engine.close());
          later.push(closed.then(() => isTrue("second close is fine", true)));
          later.push(
            Promise.resolve(
              isTrue("play throws", throws(() => engine.play(patchOf(SINE), NOTE), EngineClosedError)),
            ),
            rejects(() => engine.resume(), EngineClosedError).then((ok) => isTrue("resume rejects", ok)),
          );
          handle.release();
        });
      });
      return [
        atLeast("peak before", peak(samples, 0.1, LIVE), 0.01),
        atMost("peak after", peak(samples, LIVE + 0.05 + MAX_LATENCY), SILENCE),
        ...(await Promise.all(later)),
      ];
    },
  },
  {
    name: "close: a given context stays open",
    async run() {
      const context = new AudioContext();
      try {
        const engine = createWebAudioEngine({ context });
        engine.play(patchOf(SINE), NOTE);
        await engine.close();
        return [isTrue(`open (${context.state})`, context.state !== "closed")];
      } finally {
        await context.close();
      }
    },
  },
  {
    name: "context: created at the first use, closed by close",
    run: () =>
      withContextList(async (created) => {
        const engine = createWebAudioEngine();
        engine.stopAll();
        engine.setVolume(0.5);
        const before = [near("contexts", created.length, 0, 0), near("now", engine.now(), 0, 0)];
        await engine.resume();
        await engine.resume();
        engine.play(patchOf(SINE), NOTE);
        const early = engine.now();
        await new Promise((resolve) => setTimeout(resolve, 300));
        const during = [
          near("contexts after use", created.length, 1, 0),
          atLeast("clock moved", engine.now() - early, 0.05),
        ];
        await engine.close();
        return [...before, ...during, isTrue("closed", created[0]?.state === "closed")];
      }),
  },
  {
    name: "context: play is legal before resume",
    run: () =>
      withContextList(async (created) => {
        const engine = createWebAudioEngine();
        engine.play(patchOf(SINE), NOTE).release();
        const count = near("contexts after play", created.length, 1, 0);
        await engine.resume();
        await engine.close();
        return [count, near("contexts at the end", created.length, 1, 0)];
      }),
  },
  {
    name: "context: close before the first use",
    run: () =>
      withContextList(async (created) => {
        const engine = createWebAudioEngine();
        await engine.close();
        await engine.close();
        return [
          isTrue("play throws", throws(() => engine.play(patchOf(SINE), NOTE), EngineClosedError)),
          isTrue("resume rejects", await rejects(() => engine.resume(), EngineClosedError)),
          near("contexts", created.length, 0, 0),
        ];
      }),
  },
  {
    name: "play: invalid notes raise RangeError",
    async run() {
      const engine = createWebAudioEngine({ context: new OfflineAudioContext(1, RATE, RATE) });
      const invalid: [pitch: number, velocity: number, when?: number][] = [
        [-1, 0.5],
        [128, 0.5],
        [60.5, 0.5],
        [NaN, 0.5],
        [60, -0.1],
        [60, 1.1],
        [60, NaN],
        [60, 0.5, NaN],
        [60, 0.5, Infinity],
      ];
      return invalid.map(([pitch, velocity, when]) =>
        isTrue(
          `${pitch}/${velocity}${when === undefined ? "" : `/${when}`}`,
          throws(() => engine.play(patchOf(SINE), { pitch, velocity }, when), RangeError),
        ),
      );
    },
  },
  voiceLimitCheck("6 early and 64 later", grid(0.1), grid(0.4)),
  voiceLimitCheck("all at the same time", grid(0.1), grid(0.1)),
  {
    name: "voices: 70 loud notes do not clip",
    async run() {
      const patch = patchOf(SAW, { attack: 0.001 }, 0);
      const samples = await render(0.8, (engine) => {
        for (const pitch of MANY_PITCHES) engine.play(patch, { pitch, velocity: 1 });
      });
      const loudest = peak(samples);
      return [atLeast("peak", loudest, 0.1), atMost("peak", loudest, 1)];
    },
  },
];

// ---- Presets ----

/** Largest permitted distance from the median loudness, in dB. */
const LOUDNESS_TOLERANCE = 3;
const DRUM_LOUDNESS_TOLERANCE = 6;

const PRESET_START = 0.1;
const PRESET_RELEASE = PRESET_START + 0.5;
/** Time at which the voice of a preset must have ended. */
const presetEnd = ({ controls }: Preset) => PRESET_RELEASE + 1.6 * controls.release;

/** Render a preset at its audition pitch, held for 0.5 s, until it is silent. */
function renderPreset(preset: Preset): Promise<Float32Array> {
  return render(presetEnd(preset) + 0.15, (engine) => {
    const note = { pitch: preset.auditionPitch, velocity: VELOCITY };
    engine.play(preset, note, PRESET_START).release(PRESET_RELEASE);
  });
}

/** Apply one second-order filter: `b` feeds forward, `a` feeds back (its first value is 1). */
function biquad(
  samples: Float64Array,
  [b0, b1, b2]: readonly [number, number, number],
  [a1, a2]: readonly [number, number],
): Float64Array {
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  return samples.map((x) => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x, y1, y];
    return y;
  });
}

/** Loudness in dB: K-weighted RMS (ITU-R BS.1770) of the loudest window of 0.1 s. */
function loudness(samples: Float32Array): number {
  const shelf = biquad(
    Float64Array.from(samples),
    [1.53512485958697, -2.69169618940638, 1.19839281085285],
    [-1.69065929318241, 0.73248077421585],
  );
  const weighted = biquad(shelf, [1, -2, 1], [-1.99004745483398, 0.99007225036621]);
  const length = frame(0.1);
  let sum = 0;
  let largest = 0;
  weighted.forEach((value, i) => {
    sum += value ** 2 - (weighted[i - length] ?? 0) ** 2;
    largest = Math.max(largest, sum); // NaN stays NaN
  });
  return 10 * Math.log10(largest / length);
}

/** Median of the finite values. NaN if there are none. */
function median(values: number[]): number {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return (sorted[Math.ceil(middle) - 1]! + sorted[Math.floor(middle)]!) / 2;
}

/** True for a sound of one saw or pulse only: all its energy must be in the harmonics. */
function isOneSawOrPulse({ sound }: Preset): boolean {
  if (sound.type !== "analog" || sound.oscillators.length !== 1 || sound.noise) return false;
  return ["saw", "pulse"].includes(sound.oscillators[0]!.wave);
}

/**
 * The preset as a steady wave exactly at the note. Changes in time also give
 * energy outside the harmonics, and an offset moves the harmonics.
 */
function steady({ sound, trimDb, controls }: Preset): Patch {
  const plain: Sound =
    sound.type === "analog"
      ? {
          ...sound,
          pitchDrop: undefined,
          oscillators: sound.oscillators.map((oscillator) => ({ ...oscillator, semitones: 0, cents: 0 })),
        }
      : sound;
  return {
    sound: plain,
    trimDb,
    controls: { ...controls, attack: 0.005, sustain: 1, vibratoDepth: 0, arpeggio: "off" },
  };
}

const presetChecks: Check[] = [
  ...PRESETS.map((preset): Check => ({
    name: `preset: ${preset.name} at pitch ${preset.auditionPitch}`,
    async run() {
      const samples = await renderPreset(preset);
      const loudest = peak(samples);
      return [
        atLeast("peak", loudest, 0.01),
        atMost("peak", loudest, 1),
        atMost("after end", peak(samples, presetEnd(preset) + MAX_LATENCY + 0.005), SILENCE),
      ];
    },
  })),
  {
    name: "presets: loudness in dB from the median without drums",
    async run() {
      const levels = await Promise.all(
        PRESETS.map(async (preset) => ({
          name: preset.name,
          isDrum: preset.category === "drums",
          // The check of the preset itself reports an error in the render.
          level: await renderPreset(preset).then(loudness, () => NaN),
        })),
      );
      const middle = median(levels.filter(({ isDrum }) => !isDrum).map(({ level }) => level));
      return [
        atLeast("presets", PRESETS.length, 1),
        ...levels.map(({ name, isDrum, level }) =>
          near(name, level - middle, 0, isDrum ? DRUM_LOUDNESS_TOLERANCE : LOUDNESS_TOLERANCE),
        ),
      ];
    },
  },
  // A dark preset is correctly quiet at this pitch, so its peak only must not be silence.
  ...PRESETS.filter(isOneSawOrPulse).map((preset) =>
    falseToneCheck(`preset ${preset.name}`, steady(preset), 96, SILENCE),
  ),
];

// ---- Exported loops ----

/** Two equal bars of 2 s, with a chord at the start and a note that ends with the bar. */
function twoBars(preset: Preset): Song {
  const note = (id: string, pitch: number, start: number, length: number) => ({ id, pitch, start, length, velocity: 1 });
  const commands: SongCommand[] = [
    { type: "addInstrument", instrument: createInstrument("i", preset.id) },
    { type: "addTrack", trackId: "t", instrumentId: "i" },
    {
      type: "addNotes",
      trackId: "t",
      notes: [0, 96].flatMap((bar) => [
        note(`a${bar}`, 60, bar, 24),
        note(`b${bar}`, 64, bar, 24),
        note(`c${bar}`, 55, bar + 60, 36),
      ]),
    },
  ];
  return commands.reduce(applyCommand, createSong({ bars: 2, tempo: 120 }));
}

/** Export some bars from the start of a song. */
async function exported(song: Song, bars: number, ending: AudioEnding): Promise<SongAudio> {
  return renderSong(song, { from: 0, to: bars }, ending, (context) => createWebAudioEngine({ context }));
}

/** Check that the second sound can follow the first: a click is a larger step than those before it. */
function joinCheck(label: string, first: Float32Array, second: Float32Array): Measurement {
  const limit = 1.2 * largestStep(first.subarray(-2000), 0, Infinity) + SILENCE;
  return atMost(label, Math.abs(second[0]! - first.at(-1)!), limit);
}

/** Frames in one bar of `twoBars`, at the sample rate of an export. */
const LOOP_FRAMES = 2 * 44_100;

const loopChecks: Check[] = [
  {
    name: "loop: the start and the loop are equal to the first two passes of the playback",
    async run() {
      // Without noise, so that each pass is the same.
      const song = twoBars(PRESETS.find(({ id }) => id === "electric-piano")!);
      const { samples: loop, start } = await exported(song, 1, "start-and-loop");
      const { samples: both } = await exported(song, 2, "fade");
      // The last moment is a blend with the pass before, so it can be a little different.
      const difference = (part: Float32Array, from: number) =>
        peak(part.map((value, i) => value - both[from + i]!).subarray(0, -1000)) / peak(loop);
      return [
        near("frames", loop.length, LOOP_FRAMES, 0),
        atLeast("peak", peak(loop), 0.05),
        atMost("difference of the start / peak", difference(start!, 0), 0.02),
        atMost("difference of the loop / peak", difference(loop, LOOP_FRAMES), 0.02),
      ];
    },
  },
  ...PRESETS.filter(({ category }) => category !== "drums").map((preset): Check => ({
    name: `loop: no click, ${preset.name}`,
    async run() {
      const { samples: loop, start } = await exported(twoBars(preset), 1, "start-and-loop");
      return [
        near("frames", loop.length, LOOP_FRAMES, 0),
        near("frames of the start", start!.length, LOOP_FRAMES, 0),
        joinCheck("step from loop to loop", loop, loop),
        joinCheck("step from start to loop", start!, loop),
      ];
    },
  })),
];

// ---- All checks ----

const checks: Check[] = [
  ...noteChecks,
  ...clickChecks,
  ...envelopeChecks,
  ...pitchChecks,
  ...arpeggioChecks,
  ...vibratoChecks,
  ...timbreChecks,
  ...levelChecks,
  ...lifeChecks,
  ...presetChecks,
  ...loopChecks,
];

/** Make Math.random repeatable, so that noise and plucks are the same in each run. */
function seedRandom(): void {
  let state = 1;
  Math.random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

window.soundChecks = {
  names: checks.map(({ name }) => name),
  async run(index) {
    seedRandom();
    try {
      const measurements = await checks[index]!.run();
      return {
        ok: measurements.length > 0 && measurements.every(({ ok }) => ok),
        detail: measurements.map(({ ok, text }) => (ok ? text : `**${text}**`)).join(", "),
      };
    } catch (error) {
      return { ok: false, detail: String(error) };
    }
  },
};
