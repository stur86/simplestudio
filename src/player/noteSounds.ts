// The sound of many notes as samples, without the limiter. Many notes of a song are equal, so
// each different note is made only once, and then added at all its places.

import type { OfflineSound } from "../engine/engine.ts";
import type { Patch } from "../instruments/model.ts";
import type { TimedNote } from "./renderSong.ts";

/**
 * Notes that are made in one context, one after the other. Each note of a context costs time until
 * it ends, also while it waits, so large groups are slow. A context has a cost too.
 */
const GROUP_SIZE = 12;

/** Contexts that work at the same time. The browser can give each one its own thread. */
const GROUPS_AT_ONCE = 4;

/** Versions of a note with noise or a plucked string. Equal ones would sound like a machine. */
const RANDOM_VERSIONS = 4;

/**
 * Browsers calculate sound in blocks of so many samples. In Chromium, an FM sound is a little different
 * if it starts inside a block, so each note starts at the edge of one.
 */
const BLOCK_FRAMES = 128;

/** Samples before the first note of a context. A new engine needs a moment to settle. */
const LEAD_FRAMES = 2048;

/** A different note, and all its places. */
export interface NoteGroup {
  note: TimedNote;
  /** Samples from the start to the release. */
  heldFrames: number;
  /** Where it starts, in samples, and its level there. */
  places: { frame: number; gain: number }[];
}

/** Samples to add notes to. */
export interface Mix {
  samples: Float32Array;
  /** What passes the end goes to the start, as in a loop that already runs. */
  isLoop: boolean;
}

/** Find the notes that have the same sound, and list their places. */
export function groupNotes(notes: readonly TimedNote[], sampleRate: number): NoteGroup[] {
  const groups = new Map<string, NoteGroup>();
  const counts = new Map<string, number>();
  for (const timed of notes) {
    const { patch, note, start, release } = timed;
    const heldFrames = Math.round((release - start) * sampleRate);
    // The trim is only a level, so two tracks with other volumes can share a note.
    let key = JSON.stringify([patch.sound, patch.controls, note.pitch, note.velocity, heldFrames]);
    if (isRandom(patch)) {
      const count = counts.get(key) ?? 0;
      counts.set(key, count + 1);
      key += count % RANDOM_VERSIONS;
    }
    const place = { frame: Math.round(start * sampleRate), gain: 10 ** (patch.trimDb / 20) };
    const group = groups.get(key);
    if (group) group.places.push(place);
    else groups.set(key, { note: timed, heldFrames, places: [place] });
  }
  return [...groups.values()];
}

/** Tell if a sound is different each time. */
function isRandom({ sound }: Patch): boolean {
  return sound.type === "pluck" || (sound.type === "analog" && (sound.noise ?? 0) > 0);
}

/**
 * Make all notes and add them to some mixes. Each mix gets the same notes.
 *
 * @param notes - Their times start at 0, the start of the mixes.
 * @param onProgress - Called with the finished part, 0..1.
 */
export async function addNotes(
  notes: readonly TimedNote[],
  mixes: readonly Mix[],
  sampleRate: number,
  sound: OfflineSound,
  onProgress: (fraction: number) => void,
): Promise<void> {
  // Notes of the same length together, so that a context has few empty samples.
  const waiting = groupNotes(notes, sampleRate).sort((a, b) => framesOf(a, sampleRate) - framesOf(b, sampleRate));
  const total = waiting.length;
  let finished = 0;

  /** Make one group after the other, until none is waiting. */
  async function work(): Promise<void> {
    for (let next = waiting.splice(-GROUP_SIZE); next.length > 0; next = waiting.splice(-GROUP_SIZE)) {
      const sounds = await makeSounds(next, sampleRate, sound);
      next.forEach(({ places }, index) => {
        for (const mix of mixes) for (const place of places) addSound(mix, sounds[index]!, place);
      });
      finished += next.length;
      onProgress(finished / total);
    }
  }
  await Promise.all(Array.from({ length: GROUPS_AT_ONCE }, work));
}

/** Give the length of a note until it is silent, in samples. */
function framesOf({ note, heldFrames }: NoteGroup, sampleRate: number): number {
  // An engine needs a little more than the release time.
  return heldFrames + Math.ceil(2 * note.patch.controls.release * sampleRate);
}

/** Make the samples of a few notes, at the level of their trim 0. */
async function makeSounds(groups: readonly NoteGroup[], sampleRate: number, sound: OfflineSound): Promise<Float32Array[]> {
  let end = LEAD_FRAMES;
  const slots = groups.map((group) => {
    const from = end;
    end += Math.ceil(framesOf(group, sampleRate) / BLOCK_FRAMES) * BLOCK_FRAMES;
    return { from, to: end };
  });
  const context = new OfflineAudioContext(1, end, sampleRate);
  const engine = sound.createVoices(context);
  groups.forEach(({ note: { patch, note }, heldFrames }, index) => {
    const { from } = slots[index]!;
    const voice = engine.play({ ...patch, trimDb: 0 }, note, from / sampleRate);
    voice.release((from + heldFrames) / sampleRate);
  });
  const samples = (await context.startRendering()).getChannelData(0);
  await engine.close();
  return slots.map(({ from, to }) => withoutSilentEnd(samples.subarray(from, to)));
}

/** Leave out the zeros at the end: many sounds stop before their release. */
function withoutSilentEnd(samples: Float32Array): Float32Array {
  let end = samples.length;
  while (end > 0 && samples[end - 1] === 0) end--;
  return samples.subarray(0, end);
}

/** Add a sound to a mix. */
export function addSound({ samples, isLoop }: Mix, sound: Float32Array, { frame, gain }: { frame: number; gain: number }): void {
  for (let from = 0, at = frame; from < sound.length; at = 0) {
    const count = Math.min(sound.length - from, samples.length - at);
    for (let i = 0; i < count; i++) samples[at + i]! += gain * sound[from + i]!;
    from += Math.max(0, count);
    if (!isLoop) return;
  }
}
