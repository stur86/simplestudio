// Copy and paste of notes. Copied notes keep their distances, not their place.

import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { flattenSong, songTicks } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import type { NoteRef } from "./edits.ts";

/** One copied note. */
export interface ClipNote {
  /** MIDI number, integer 0..127. */
  pitch: number;
  /** Ticks from the start of the first copied note. */
  offset: number;
  /** Ticks. */
  length: number;
  /** 0..1. */
  velocity: number;
}

/**
 * Copy notes, each at the place where the user selected it.
 *
 * @param refs - A ref to a note that is not in the song is ignored.
 * @returns Sorted by offset, then pitch.
 */
export function copyNotes(song: Song, refs: readonly NoteRef[]): ClipNote[] {
  // Sorted by start, so the first note gives the origin of the offsets.
  const notes = findSelected(song, refs);
  const origin = notes[0]?.start ?? 0;
  return notes
    .map(({ pitch, start, length, velocity }) => ({
      pitch,
      offset: start - origin,
      length,
      velocity,
    }))
    .sort((a, b) => a.offset - b.offset || a.pitch - b.pitch);
}

/**
 * Make the command that pastes notes. Notes that would start after the end of the
 * song are left out.
 *
 * @param atTick - Where the first note starts, in ticks from the start of the song.
 * @param newId - Makes the id of each new note.
 * @returns One command, or none if there is no note to paste, and the ids of the new
 *   notes in the order of the command.
 */
export function pasteNotes(
  song: Song,
  clip: readonly ClipNote[],
  trackId: string,
  atTick: number,
  newId: () => string,
): { commands: SongCommand[]; noteIds: string[] } {
  const end = songTicks(song);
  // A note that sounds past the end can stay: the command makes it shorter.
  const notes = clip
    .filter(({ offset }) => atTick + offset < end)
    .map(({ pitch, offset, length, velocity }) => ({
      id: newId(),
      pitch,
      start: atTick + offset,
      length,
      velocity,
    }));
  return {
    commands: notes.length > 0 ? [{ type: "addNotes", trackId, notes }] : [],
    noteIds: notes.map(({ id }) => id),
  };
}

/** List the notes that the refs name, in the order of the song. */
function findSelected(song: Song, refs: readonly NoteRef[]): FlatNote[] {
  // Grouped once, so that a large selection does not search all refs for each note.
  const refsByNote = Map.groupBy(refs, ({ noteId }) => noteId);
  return flattenSong(song).filter(({ noteId, placementId }) =>
    refsByNote.get(noteId)?.some((ref) => ref.placementId === placementId),
  );
}
