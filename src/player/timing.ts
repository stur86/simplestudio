// Which notes to start, and how loud their track is. Pure functions for the player.

import { resolvePatch } from "../instruments/instrument.ts";
import type { Patch } from "../instruments/model.ts";
import type { Song, Track } from "../song/model.ts";
import { flattenSong, soundOfNote } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";

/**
 * List the notes that start in a range and that can be heard. A track is silent if
 * it is muted, if its volume is 0, or if only other tracks are solo.
 *
 * @param from - Ticks, fractions permitted; a note exactly here is in the list.
 * @param to - Ticks, fractions permitted; a note exactly here is not in the list.
 * @returns Notes in the order of `flattenSong`.
 */
export function dueNotes(song: Song, from: number, to: number): FlatNote[] {
  const notes = flattenSong(song);
  const audible = audibleTrackIds(song);
  // The player calls this many times each second, so it must not scan the full list.
  const inRange = notes.slice(firstIndexFrom(notes, from), firstIndexFrom(notes, to));
  return inRange.filter((note) => audible.has(note.trackId));
}

/**
 * Give the sound of a note: its instrument at the level of the track.
 *
 * @param track - A track of the song. Its volume must be above 0.
 * @param pitch - The pitch in the song. It matters only on a drum track.
 * @throws SongError "not-found" if the song does not have its instrument.
 */
export function trackPatch(song: Song, track: Track, pitch: number): Patch {
  const patch = resolvePatch(soundOfNote(song, track, pitch).instrument);
  return { ...patch, trimDb: patch.trimDb + 20 * Math.log10(track.volume) };
}

/** List the ids of the tracks that can be heard. */
function audibleTrackIds(song: Song): Set<string> {
  // A muted solo track still makes the other tracks silent: mute wins over solo.
  const hasSolo = song.tracks.some((track) => track.solo);
  const audible = song.tracks.filter(
    (track) => !track.muted && track.volume > 0 && (track.solo || !hasSolo),
  );
  return new Set(audible.map((track) => track.id));
}

/**
 * Find the index of the first note that starts at or after a tick, by binary
 * search. If there is none, the result is the length of the list.
 *
 * @param notes - Sorted by start.
 */
function firstIndexFrom(notes: readonly FlatNote[], tick: number): number {
  let low = 0;
  let high = notes.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    // The index is always inside the list, but the compiler cannot know that.
    if (notes[middle]!.start < tick) low = middle + 1;
    else high = middle;
  }
  return low;
}
