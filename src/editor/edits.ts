// Selections and drags as song commands. Each function gives the whole change since
// a drag began, as a store gesture needs it.

import type { NoteChange, SongCommand } from "../song/commands.ts";
import { SongError } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { flattenSong, highestPitch, songTicks } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";

/** One note at the place where the user touched it. */
export interface NoteRef {
  noteId: string;
  /** The copy in which the user sees the note; null for a free note. */
  placementId: string | null;
}

/** A rectangle in a roll. */
export interface RollArea {
  /** Ticks from the start of the song. */
  fromTick: number;
  /** Not included. */
  toTick: number;
  lowPitch: number;
  /** Included. */
  highPitch: number;
}

/** A note that the user draws. */
export interface DrawnNote {
  id: string;
  trackId: string;
  pitch: number;
  /** Ticks from the start of the song. */
  start: number;
  /** Tick where the pointer is; it can be before `start`. */
  end: number;
  /** Length of one grid step in ticks. */
  grid: number;
  velocity: number;
}

/** List the notes that touch an area. A note with several copies is there once. */
export function selectArea(notes: FlatNote[], area: RollArea): NoteRef[] {
  const touched = notes.filter((note) => touchesArea(note, area));
  return firstOfEachNote(touched).map(({ noteId, placementId }) => ({ noteId, placementId }));
}

/**
 * Move notes together. At the edges of the song and of the pitch range they stop as
 * a group, so they keep their distances.
 *
 * @returns One command, or none if nothing moves.
 * @throws SongError "not-found" for a note that is not in the song.
 */
export function moveNotes(
  song: Song,
  refs: NoteRef[],
  by: { ticks: number; pitch: number },
): SongCommand[] {
  const notes = findNotes(song, refs);
  if (notes.length === 0) return [];

  const ticks = limitShift(by.ticks, notes.map(({ start }) => start), songTicks(song) - 1);
  const pitch = limitShift(by.pitch, notes.map((note) => note.pitch), highestPitchFor(song, notes));
  if (ticks === 0 && pitch === 0) return [];

  return updateCommand(
    notes.map((note) => ({
      noteId: note.noteId,
      placementId: note.placementId,
      start: note.start + ticks,
      pitch: note.pitch + pitch,
    })),
  );
}

/**
 * Change the length of notes by the same number of ticks.
 *
 * @param minLength - A longer note does not become shorter than this.
 * @returns One command, or none if nothing changes.
 * @throws SongError "not-found" for a note that is not in the song.
 */
export function resizeNotes(
  song: Song,
  refs: NoteRef[],
  by: number,
  minLength: number,
): SongCommand[] {
  const changes = findNotes(song, refs).flatMap(({ noteId, placementId, length }) => {
    // A note that is already shorter than the minimum keeps its length.
    const shortest = Math.max(1, Math.min(minLength, length));
    const newLength = Math.max(shortest, length + by);
    return newLength === length ? [] : [{ noteId, placementId, length: newLength }];
  });
  return updateCommand(changes);
}

/** Make the command for a drawn note, which is at least one grid step long. */
export function drawNote(options: DrawnNote): SongCommand {
  const { id, trackId, pitch, start, end, grid, velocity } = options;
  const length = Math.max(grid, end - start);
  return { type: "addNotes", trackId, notes: [{ id, pitch, start, length, velocity }] };
}

/** Tell if a note has a part of its sound in an area. */
function touchesArea(note: FlatNote, area: RollArea): boolean {
  return (
    note.start < area.toTick &&
    note.start + note.length > area.fromTick &&
    note.pitch >= area.lowPitch &&
    note.pitch <= area.highPitch
  );
}

/** Keep only the first entry of each note, because its copies share one stored note. */
function firstOfEachNote(notes: FlatNote[]): FlatNote[] {
  const seenIds = new Set<string>();
  return notes.filter(({ noteId }) => {
    if (seenIds.has(noteId)) return false;
    seenIds.add(noteId);
    return true;
  });
}

/**
 * Find the notes that the refs name, each note once: a command cannot change the
 * same note twice.
 */
function findNotes(song: Song, refs: NoteRef[]): FlatNote[] {
  // Grouped once, because a drag does this for a large selection at each pointer move.
  const copiesByNote = Map.groupBy(flattenSong(song), ({ noteId }) => noteId);
  const notes = refs.map(({ noteId, placementId }) => {
    const note = copiesByNote.get(noteId)?.find((copy) => copy.placementId === placementId);
    if (!note) throw new SongError("not-found", "This note is not in the song.");
    return note;
  });
  return firstOfEachNote(notes);
}

/** Give the highest pitch that all these notes can have on their tracks. */
function highestPitchFor(song: Song, notes: FlatNote[]): number {
  const trackIds = new Set(notes.map(({ trackId }) => trackId));
  return Math.min(...song.tracks.filter(({ id }) => trackIds.has(id)).map(highestPitch));
}

/** Limit a shift so that all values, moved together, stay in 0..max. */
function limitShift(shift: number, values: number[], max: number): number {
  const lowest = Math.min(...values);
  const highest = Math.max(...values);
  return Math.max(-lowest, Math.min(max - highest, shift));
}

/** Put changes in one command, or give no command if there are no changes. */
function updateCommand(changes: NoteChange[]): SongCommand[] {
  return changes.length > 0 ? [{ type: "updateNotes", changes }] : [];
}
