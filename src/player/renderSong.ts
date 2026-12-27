// A song as audio samples. It uses the same engine as the playback, so the result is what
// the user hears, but the notes do not wait for a clock.

import type { Engine, Note } from "../engine/engine.ts";
import type { Patch } from "../instruments/model.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { barTicks, soundOfNote } from "../song/query.ts";
import { dueNotes, trackPatch } from "./timing.ts";

/** Samples in one second, as on a CD. */
const SAMPLE_RATE = 44_100;

/** Time before the first note, in seconds. A new engine needs a moment to settle. */
const LEAD = 0.05;

/** Seconds of the song between two moments at which the engine gets notes. */
const STEP = 1;

/** The samples after the last one above this level are cut off. This is -80 dB. */
const SILENCE = 1e-4;

/**
 * Seconds before the start of a loop in which all notes must be correct. The limiter of the engine
 * reacts to what it heard a moment ago.
 */
const LOOP_HISTORY = 1;

/** Seconds at the end of a loop that change into the sound before its start. */
const LOOP_BLEND = 0.02;

/**
 * What an export has after the last bar. "fade": the end of the last notes, until it is silent.
 * "loop": nothing. The file is exactly as long as the bars, and the end of the last notes is at
 * its start, as in a loop that already runs. Thus it repeats without a gap.
 * "start-and-loop": the same, and also a start: a sound of the same length for the first pass.
 */
export type AudioEnding = "fade" | "loop" | "start-and-loop";

/** One channel of sound. */
export interface Audio {
  samples: Float32Array;
  /** Samples in one second. */
  sampleRate: number;
}

/** The sound of a song. */
export interface SongAudio extends Audio {
  /**
   * The samples to play once before a loop. They have no notes from an earlier pass, and the first
   * sample of the loop follows the last one here.
   */
  start?: Float32Array;
}

/** Some bars of a song: from `from` up to, but not including, `to`. */
export interface Bars {
  from: number;
  to: number;
}

/** One note with its sound and its times, in seconds. */
export interface TimedNote {
  patch: Patch;
  note: Note;
  start: number;
  release: number;
}

/**
 * List all notes of some bars, sorted by start. As in the playback, muted tracks are
 * silent, and notes end at the last bar.
 *
 * @param startTime - Time of the first bar, in seconds.
 */
export function timedNotes(song: Song, bars: Bars, startTime: number): TimedNote[] {
  const secondsPerTick = 60 / (song.tempo * TICKS_PER_BEAT);
  const from = bars.from * barTicks(song);
  const to = bars.to * barTicks(song);
  const timeAt = (tick: number) => startTime + (tick - from) * secondsPerTick;
  const tracks = new Map(song.tracks.map((track) => [track.id, track]));

  return dueNotes(song, from, to).flatMap(({ trackId, pitch, velocity, start, length }) => {
    const track = tracks.get(trackId);
    if (!track) return [];
    return {
      patch: trackPatch(song, track, pitch),
      note: { pitch: soundOfNote(song, track, pitch).pitch, velocity },
      start: timeAt(start),
      release: timeAt(Math.min(start + length, to)),
    };
  });
}

/**
 * List the notes for one pass of a loop that already runs: first the notes of the passes before it
 * that can still be heard, then the notes of the pass. Sorted by start.
 *
 * @returns The notes, with 0 as the start of the pass. The ones before it have negative times.
 */
export function loopedNotes(song: Song, bars: Bars): TimedNote[] {
  const pass = timedNotes(song, bars, 0);
  const length = secondsOf(song, bars);
  const notes = [...pass];
  for (let shift = length; ; shift += length) {
    const earlier = pass
      .map((note) => ({ ...note, start: note.start - shift, release: note.release - shift }))
      .filter((note) => soundEndOf(note) > -LOOP_HISTORY);
    if (earlier.length === 0) return notes;
    notes.unshift(...earlier);
  }
}

/**
 * Make the sound of some bars.
 *
 * @param ending - What happens after the last bar.
 * @param createEngine - Makes an engine that plays into a context.
 * @param onProgress - Called with the finished part, 0..1, if the browser permits it.
 * @returns No samples if nothing can be heard.
 */
export async function renderSong(
  song: Song,
  bars: Bars,
  ending: AudioEnding,
  createEngine: (context: BaseAudioContext) => Engine,
  onProgress: (fraction: number) => void = () => {},
): Promise<SongAudio> {
  const notes = timedNotes(song, bars, 0);
  const [first] = notes;
  if (!first) return { samples: new Float32Array(0), sampleRate: SAMPLE_RATE };

  if (ending === "fade") {
    const end = notes.reduce((latest, note) => Math.max(latest, soundEndOf(note)), 0);
    const { samples } = await renderNotes(notes, 0, end, createEngine, onProgress);
    return { samples: samples.subarray(0, soundEnd(samples)), sampleRate: SAMPLE_RATE };
  }

  const hasStart = ending === "start-and-loop";
  const parts = hasStart ? 2 : 1;
  const length = secondsOf(song, bars);
  const looped = loopedNotes(song, bars);
  const before = Math.max(LOOP_BLEND, -(looped[0]?.start ?? 0));
  const loop = await renderNotes(looped, before, length, createEngine, (part) => onProgress(part / parts));
  const leadIn = loop.before.subarray(-Math.round(LOOP_BLEND * SAMPLE_RATE));
  blendEnd(loop.samples, leadIn);
  if (!hasStart) return { samples: loop.samples, sampleRate: SAMPLE_RATE };

  // The loop comes after this part too, so both have the same end.
  const start = await renderNotes(notes, 0, length, createEngine, (part) => onProgress((1 + part) / parts));
  blendEnd(start.samples, leadIn);
  return { samples: loop.samples, start: start.samples, sampleRate: SAMPLE_RATE };
}

/**
 * Make the sound of some notes, from the time 0.
 *
 * @param before - Seconds before the time 0 that also have sound.
 * @param length - Seconds after the time 0.
 * @returns The samples from the time 0, and the ones before it.
 */
async function renderNotes(
  listed: TimedNote[],
  before: number,
  length: number,
  createEngine: (context: BaseAudioContext) => Engine,
  onProgress: (fraction: number) => void,
): Promise<{ before: Float32Array; samples: Float32Array }> {
  // The time 0 is exactly on a sample.
  const from = Math.ceil((LEAD + before) * SAMPLE_RATE);
  const startTime = from / SAMPLE_RATE;
  const notes = listed.map((note) => ({
    ...note,
    start: note.start + startTime,
    release: note.release + startTime,
  }));
  const context = new OfflineAudioContext(1, from + Math.round(length * SAMPLE_RATE), SAMPLE_RATE);
  const engine = createEngine(context);
  playInSteps(context, engine, notes, (time) => onProgress(time / (startTime + length)));
  const buffer = await context.startRendering();
  await engine.close();
  const samples = buffer.getChannelData(0);
  return { before: samples.subarray(0, from), samples: samples.subarray(from) };
}

/**
 * Change the last moment of a sound into the sound that comes before the first sample of a loop,
 * so that the loop can follow it without a click. The two are almost equal, but noise and plucked
 * strings are random, so each pass is a little different.
 *
 * @param leadIn - The sound just before the loop. It is as long as the change.
 */
export function blendEnd(samples: Float32Array, leadIn: Float32Array): void {
  const first = samples.length - leadIn.length;
  leadIn.forEach((target, i) => {
    const part = (i + 1) / leadIn.length;
    samples[first + i] = (1 - part) * samples[first + i]! + part * target;
  });
}

/** Give the length of some bars in seconds. */
function secondsOf(song: Song, { from, to }: Bars): number {
  return ((to - from) * barTicks(song) * 60) / (song.tempo * TICKS_PER_BEAT);
}

/** Give the time when a note is silent. An engine needs a little more than the release time. */
function soundEndOf({ release, patch }: TimedNote): number {
  return release + 2 * patch.controls.release;
}

/**
 * Give the notes to the engine a few seconds at a time, while the context renders. With all
 * notes from the start, a long song takes minutes, because each note costs time until it ends.
 */
function playInSteps(
  context: OfflineAudioContext,
  engine: Engine,
  notes: TimedNote[],
  onTime: (time: number) => void,
): void {
  let next = 0;
  /** Play the notes that start before a time. */
  function playUntil(time: number): void {
    for (let item = notes[next]; item && item.start < time; item = notes[++next]) {
      engine.play(item.patch, item.note, item.start).release(item.release);
    }
  }

  // Some browsers cannot stop an offline context. It is slow there, but correct.
  if (typeof context.suspend !== "function") return playUntil(Infinity);
  playUntil(2 * STEP);
  const lastStart = notes.at(-1)?.start ?? 0;
  for (let time = STEP; time + STEP <= lastStart; time += STEP) {
    void context.suspend(time).then(() => {
      // Without the resume, a failure here would keep the user waiting for ever.
      try {
        playUntil(time + 2 * STEP);
        onTime(time);
      } finally {
        void context.resume();
      }
    });
  }
}

/** Give the index after the last sample that can be heard. */
function soundEnd(samples: Float32Array): number {
  let end = samples.length;
  while (end > 0 && Math.abs(samples[end - 1]!) < SILENCE) end--;
  return end;
}
