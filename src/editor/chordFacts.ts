// Short texts about a note and the chords that fit with it.

import { findChords, roleInChord } from "../music/chordFinder.ts";
import { chordName, getChord } from "../music/chords.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import type { Song } from "../song/model.ts";
import { chordsOfTrack } from "../song/query.ts";

/** So many names fit in the line at the bottom. */
const NAMES_IN_HINT = 4;

/**
 * Tell what a note is in the chords of a bar, for the chord tracks that show behind a track.
 *
 * @returns For example "The third of C, the chord of bar 2".
 */
export function chordRelations(song: Song, trackId: string, bar: number, pitch: number): string[] {
  const overlays = song.tracks.find(({ id }) => id === trackId)?.overlays ?? [];
  return overlays.flatMap((id) => {
    const chord = chordsOfTrack(song, id).find((candidate) => candidate.bar === bar);
    if (!chord) return [];
    const keyChord = { root: chord.pitch % 12, chord: getChord(chord.type) };
    const role = roleInChord(keyChord, pitch);
    const name = `${chordName(keyChord)}, the chord of bar ${bar + 1}`;
    return [role === null ? `Not in ${name}` : `The ${role} of ${name}`];
  });
}

/** Describe a note in one line, for example "E: C, Am, Em". */
export function noteHint(song: Song, trackId: string, bar: number, pitch: number): string {
  const scale = song.tracks.find(({ id }) => id === trackId)?.scale ?? null;
  const names = findChords(pitch, scale)[0]?.chords.slice(0, NAMES_IN_HINT).map(chordName) ?? [];
  const facts = [`${NOTE_NAMES[pitch % 12]}: ${names.join(", ")}`];
  return [...facts, ...chordRelations(song, trackId, bar, pitch)].join(". ");
}
