// The number of beats in a bar: a loop to hear it, and its change in a song that has notes.

import { randomId } from "../editor/randomId.ts";
import { applyCommand, createSong } from "../song/commands.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import type { BeatsPerBar, Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { hitsOf, writeHits } from "./drumPatterns.ts";
import type { Pattern } from "./drumPatterns.ts";
import { startPart } from "./parts.ts";

/** All permitted numbers of beats. */
export const BEATS_CHOICES: readonly BeatsPerBar[] = [2, 3, 4];

/** A low drum on the first beat, and a tick on the others. */
const COUNT_PATTERNS: Readonly<Record<BeatsPerBar, Pattern>> = {
  2: { kick: "x...", closedHat: "..x." },
  3: { kick: "x.....", closedHat: "..x.x." },
  4: { kick: "x.......", closedHat: "..x.x.x." },
};

/** Make a loop that only counts the beats. */
export function createCountSong(beatsPerBar: BeatsPerBar, tempo: number): Song {
  const bars = 2;
  const empty = createSong({ bars, beatsPerBar, tempo });
  return [
    ...startPart(empty, "drums", randomId),
    writeHits("drums", hitsOf(COUNT_PATTERNS[beatsPerBar], beatsPerBar, bars), randomId),
  ].reduce(applyCommand, empty);
}

/**
 * Make the commands that change the beats of a song and keep each note in its bar. Shorter
 * bars lose the notes of the beats that go. The song must have no sections.
 */
export function changeBeats(
  song: Song,
  beatsPerBar: BeatsPerBar,
  newId: () => string,
): { commands: SongCommand[]; lostNotes: number } {
  const oldBar = barTicks(song);
  const newBar = barTicks({ beatsPerBar });
  const noteIds = song.tracks.flatMap(({ notes }) => notes.map(({ id }) => id));
  const commands: SongCommand[] = [];
  let keptNotes = 0;
  if (noteIds.length > 0) commands.push({ type: "removeNotes", noteIds });
  commands.push({ type: "setBeatsPerBar", beatsPerBar });
  for (const track of song.tracks) {
    const notes = track.notes.flatMap(({ pitch, start, length, velocity }): NewNote[] => {
      const bar = Math.floor(start / oldBar);
      const offset = start - bar * oldBar;
      if (offset >= newBar) return [];
      const newStart = bar * newBar + offset;
      // A note that ended with its bar must not go into the next one.
      const isInBar = offset + length <= oldBar;
      const space = isInBar ? newBar - offset : song.bars * newBar - newStart;
      return [{ id: newId(), pitch, start: newStart, length: Math.min(length, space), velocity }];
    });
    keptNotes += notes.length;
    if (notes.length > 0) commands.push({ type: "addNotes", trackId: track.id, notes });
  }
  return { commands, lostNotes: noteIds.length - keptNotes };
}
