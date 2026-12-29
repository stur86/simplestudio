// A song as audio samples. It uses the same engine as the playback, so the result is what the user
// hears. But it makes each different note only once, and adds the notes together before the limiter.
// One difference: the playback stops the oldest note if too many sound together, and this does not.

import type { Note, OfflineSound } from "../engine/engine.ts";
import type { Patch } from "../instruments/model.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { barTicks, soundOfNote } from "../song/query.ts";
import { addNotes } from "./noteSounds.ts";
import type { Mix } from "./noteSounds.ts";
import { dueNotes, trackPatch } from "./timing.ts";

/** Samples in one second, as on a CD. */
const SAMPLE_RATE = 44_100;

/** Time before the first note, in seconds. A new engine needs a moment to settle. */
const LEAD = 0.05;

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
 * Make the sound of some bars.
 *
 * @param ending - What happens after the last bar.
 * @param sound - Makes the notes and limits their sum.
 * @param onProgress - Called with the finished part, 0..1.
 * @returns No samples if nothing can be heard.
 */
export async function renderSong(
  song: Song,
  bars: Bars,
  ending: AudioEnding,
  sound: OfflineSound,
  onProgress: (fraction: number) => void = () => {},
): Promise<SongAudio> {
  const notes = timedNotes(song, bars, 0);
  if (notes.length === 0) return { samples: new Float32Array(0), sampleRate: SAMPLE_RATE };
  const newMix = (seconds: number, isLoop: boolean): Mix => ({
    samples: new Float32Array(Math.round(seconds * SAMPLE_RATE)),
    isLoop,
  });

  if (ending === "fade") {
    const end = notes.reduce((latest, note) => Math.max(latest, soundEndOf(note)), 0);
    const mix = newMix(end, false);
    await addNotes(notes, [mix], SAMPLE_RATE, sound, onProgress);
    const { samples } = await limit(mix.samples, new Float32Array(0), sound);
    return { samples: samples.subarray(0, soundEnd(samples)), sampleRate: SAMPLE_RATE };
  }

  const length = secondsOf(song, bars);
  const loop = newMix(length, true);
  const start = ending === "start-and-loop" ? newMix(length, false) : null;
  await addNotes(notes, start ? [loop, start] : [loop], SAMPLE_RATE, sound, onProgress);
  const limited = await limit(loop.samples, endOfLoop(loop.samples, LOOP_HISTORY * SAMPLE_RATE), sound);
  const leadIn = limited.before.subarray(-Math.round(LOOP_BLEND * SAMPLE_RATE));
  blendEnd(limited.samples, leadIn);
  if (!start) return { samples: limited.samples, sampleRate: SAMPLE_RATE };

  // The loop comes after this part too, so both have the same end.
  const { samples } = await limit(start.samples, new Float32Array(0), sound);
  blendEnd(samples, leadIn);
  return { samples: limited.samples, start: samples, sampleRate: SAMPLE_RATE };
}

/** Give the last samples of a loop that already runs. A short loop is there more than once. */
export function endOfLoop(loop: Float32Array, count: number): Float32Array {
  const shift = loop.length - (count % loop.length);
  return Float32Array.from({ length: count }, (_, i) => loop[(i + shift) % loop.length]!);
}

/**
 * Send the sum of all notes through the master part of the engine.
 *
 * @param before - Samples that the limiter hears first, because it reacts to earlier sound.
 * @returns The samples, and the ones before them.
 */
async function limit(
  mix: Float32Array,
  before: Float32Array,
  sound: OfflineSound,
): Promise<{ before: Float32Array; samples: Float32Array }> {
  const from = Math.ceil(LEAD * SAMPLE_RATE) + before.length;
  const context = new OfflineAudioContext(1, from + mix.length, SAMPLE_RATE);
  const buffer = context.createBuffer(1, from + mix.length, SAMPLE_RATE);
  buffer.getChannelData(0).set(before, from - before.length);
  buffer.getChannelData(0).set(mix, from);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(sound.createMaster(context));
  source.start();
  const samples = (await context.startRendering()).getChannelData(0);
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

/** Give the index after the last sample that can be heard. */
function soundEnd(samples: Float32Array): number {
  let end = samples.length;
  while (end > 0 && Math.abs(samples[end - 1]!) < SILENCE) end--;
  return end;
}
