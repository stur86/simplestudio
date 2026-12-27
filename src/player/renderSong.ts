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
 */
export type AudioEnding = "fade" | "loop";

/** One channel of sound. */
export interface Audio {
  samples: Float32Array;
  /** Samples in one second. */
  sampleRate: number;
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
): Promise<Audio> {
  const isLoop = ending === "loop";
  const listed = isLoop ? loopedNotes(song, bars) : timedNotes(song, bars, 0);
  const [first] = listed;
  if (!first) return { samples: new Float32Array(0), sampleRate: SAMPLE_RATE };

  // The first bar starts exactly on a sample, after the notes of earlier passes.
  const before = isLoop ? Math.max(LOOP_BLEND, -first.start) : 0;
  const from = Math.ceil((LEAD + before) * SAMPLE_RATE);
  const startTime = from / SAMPLE_RATE;
  const notes = listed.map((note) => ({
    ...note,
    start: note.start + startTime,
    release: note.release + startTime,
  }));
  const endTime = isLoop
    ? startTime + secondsOf(song, bars)
    : notes.reduce((end, note) => Math.max(end, soundEndOf(note)), 0);

  const frames = isLoop ? from + Math.round(secondsOf(song, bars) * SAMPLE_RATE) : Math.ceil(endTime * SAMPLE_RATE);
  const context = new OfflineAudioContext(1, frames, SAMPLE_RATE);
  const engine = createEngine(context);
  playInSteps(context, engine, notes, (time) => onProgress(time / endTime));
  const buffer = await context.startRendering();
  await engine.close();
  const samples = buffer.getChannelData(0);
  if (isLoop) blendLoopEnd(samples, from);
  return { samples: samples.subarray(from, isLoop ? frames : soundEnd(samples, from)), sampleRate: SAMPLE_RATE };
}

/**
 * Change the last moment of a loop into the sound that comes before its first sample, so that the
 * end goes into the start without a click. The two are almost equal, but noise and plucked strings
 * are random, so each pass is a little different.
 *
 * @param from - Index of the first sample of the loop. The loop goes to the end of the samples.
 */
export function blendLoopEnd(samples: Float32Array, from: number): void {
  const count = Math.round(LOOP_BLEND * SAMPLE_RATE);
  const blendStart = samples.length - count;
  for (let i = 0; i < count; i++) {
    const part = (i + 1) / count;
    samples[blendStart + i] = (1 - part) * samples[blendStart + i]! + part * samples[from - count + i]!;
  }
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

/** Give the index after the last sample that can be heard, at least `min`. */
function soundEnd(samples: Float32Array, min: number): number {
  let end = samples.length;
  while (end > min && Math.abs(samples[end - 1]!) < SILENCE) end--;
  return end;
}
