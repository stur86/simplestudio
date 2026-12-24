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
 * Make the sound of some bars, with the end of the last notes. Silence after that is cut off.
 *
 * @param createEngine - Makes an engine that plays into a context.
 * @param onProgress - Called with the finished part, 0..1, if the browser permits it.
 * @returns No samples if nothing can be heard.
 */
export async function renderSong(
  song: Song,
  bars: Bars,
  createEngine: (context: BaseAudioContext) => Engine,
  onProgress: (fraction: number) => void = () => {},
): Promise<Audio> {
  const notes = timedNotes(song, bars, LEAD);
  if (notes.length === 0) return { samples: new Float32Array(0), sampleRate: SAMPLE_RATE };
  // An engine needs a little more than the release time until the sound has gone.
  const endTime = notes.reduce(
    (end, { release, patch }) => Math.max(end, release + 2 * patch.controls.release),
    0,
  );
  const context = new OfflineAudioContext(1, Math.ceil(endTime * SAMPLE_RATE), SAMPLE_RATE);
  const engine = createEngine(context);
  playInSteps(context, engine, notes, (time) => onProgress(time / endTime));
  const buffer = await context.startRendering();
  await engine.close();
  const samples = buffer.getChannelData(0);
  const lead = Math.round(LEAD * SAMPLE_RATE);
  return { samples: samples.subarray(lead, soundEnd(samples, lead)), sampleRate: SAMPLE_RATE };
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
