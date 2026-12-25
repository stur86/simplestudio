// The notes that a chord track plays. They are calculated, never stored.

import { getChord } from "../music/chords.ts";
import type { BarChord, ChordTrack, SongNote } from "./model.ts";

/**
 * Make the notes of some chords, in no special order.
 *
 * @param ticksPerBar - The length of a bar.
 * @param owner - Begins the id of each note. It names the list that holds the chords. The same
 *   chords and hits always give the same ids.
 */
export function chordNotes(
  chords: readonly BarChord[],
  mode: ChordTrack["mode"],
  ticksPerBar: number,
  owner: string,
): SongNote[] {
  return chords.flatMap(({ bar, pitch, type, rhythm }) => {
    const voices = getChord(type).steps.map((step) => pitch + step);
    return rhythm.flatMap(({ start, length, velocity }, index) =>
      voicesOfHit(voices, mode, index).map((voice) => ({
        id: `${owner}~${bar}~${start}~${voice}`,
        pitch: voice,
        start: bar * ticksPerBar + start,
        length,
        velocity,
      })),
    );
  });
}

/** Give the pitches of one hit of a bar. `voices` goes from the lowest pitch to the highest. */
function voicesOfHit(voices: number[], mode: ChordTrack["mode"], index: number): number[] {
  if (mode === "together") return voices;
  const step = index % voices.length;
  return [voices[mode === "up" ? step : voices.length - 1 - step]!];
}
