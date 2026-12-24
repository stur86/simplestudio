// Writes whole bars of one part, and finds the bars that belong together. All ideas of the
// book use this. Pure functions only.

import type { BarRange } from "../editor/geometry.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import type { PartId } from "./parts.ts";

/** A note as [start in beats, length in beats, pitch]. */
export type ShortNote = readonly [start: number, length: number, pitch: number];

/** How hard the notes are played, 0..1: the same as a drawn note. */
const VELOCITY = 0.8;

/** Give all bars of a song. */
export function wholeSong({ bars }: Pick<Song, "bars">): BarRange {
  return { from: 0, to: bars };
}

/**
 * Give the bars that an idea can fill around a bar: the copy of a section, or the whole song
 * without sections. An idea never goes over the end of a section. Otherwise it would write
 * the same notes into linked copies two times.
 */
export function regionAt(song: Song, bar: number): BarRange {
  for (const { bar: from, sectionId } of song.placements) {
    const to = from + song.sections.find(({ id }) => id === sectionId)!.bars;
    if (bar >= from && bar < to) return { from, to };
  }
  return wholeSong(song);
}

/** List the notes of a part that start in some bars. */
export function notesIn(song: Song, trackId: PartId, { from, to }: BarRange): FlatNote[] {
  const ticks = barTicks(song);
  return flattenSong(song).filter(
    (note) => note.trackId === trackId && note.start >= from * ticks && note.start < to * ticks,
  );
}

/** Make notes for a song. The starts count from the start of a bar. */
export function toNotes(
  song: Pick<Song, "beatsPerBar">,
  notes: readonly ShortNote[],
  newId: () => string,
  bar = 0,
): NewNote[] {
  return notes.map(([start, length, pitch]) => ({
    id: newId(),
    pitch,
    start: bar * barTicks(song) + Math.round(start * TICKS_PER_BEAT),
    length: Math.round(length * TICKS_PER_BEAT),
    velocity: VELOCITY,
  }));
}

/** Make the commands that write notes in some bars, in place of all notes there. */
export function fillBars(
  song: Song,
  trackId: PartId,
  bars: BarRange,
  notes: readonly ShortNote[],
  newId: () => string,
): SongCommand[] {
  const noteIds = notesIn(song, trackId, bars).map(({ noteId }) => noteId);
  const commands: SongCommand[] = [];
  if (noteIds.length > 0) commands.push({ type: "removeNotes", noteIds });
  if (notes.length > 0) {
    commands.push({ type: "addNotes", trackId, notes: toNotes(song, notes, newId, bars.from) });
  }
  return commands;
}

/** Tell if some bars have notes that no idea wrote, so that they are the reader's own work. */
export function hasOwnNotes(
  song: Song,
  trackId: PartId,
  bars: BarRange,
  ideas: readonly (readonly ShortNote[])[],
): boolean {
  const present = notesIn(song, trackId, bars);
  if (present.length === 0) return false;
  const key = (notes: readonly { start: number; length: number; pitch: number }[]) =>
    notes
      .map(({ start, length, pitch }) => `${start}/${length}/${pitch}`)
      .sort()
      .join(" ");
  const written = key(present);
  return !ideas.some((idea) => key(toNotes(song, idea, () => "", bars.from)) === written);
}
