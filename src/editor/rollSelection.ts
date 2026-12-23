// Changes of a selection of notes. A selection names each note once, with the copy in
// which the user touched it.

import { songTicks, flattenSong } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import type { Song } from "../song/model.ts";
import { selectArea } from "./edits.ts";
import type { NoteRef } from "./edits.ts";
import { notesOfTrack } from "./trackView.ts";

/** Name a note at the place where it is shown. */
export function refOf({ noteId, placementId }: FlatNote): NoteRef {
  return { noteId, placementId };
}

/**
 * Give the selection after a press on a note.
 *
 * @returns The same array if the press changes nothing.
 */
export function selectPressed(
  song: Song,
  selection: readonly NoteRef[],
  pressed: FlatNote,
): readonly NoteRef[] {
  const selected = selection.find(({ noteId }) => noteId === pressed.noteId);
  if (!selected) return [refOf(pressed)];
  if (selected.placementId === pressed.placementId) return selection;

  // The other notes of the section follow, so that the drag moves one copy as a group.
  const siblingIds = new Set(
    flattenSong(song)
      .filter(({ sectionId }) => sectionId === pressed.sectionId)
      .map(({ noteId }) => noteId),
  );
  return selection.map((ref) =>
    siblingIds.has(ref.noteId) ? { ...ref, placementId: pressed.placementId } : ref,
  );
}

/** Add a note to a selection, or remove it if one of its copies is selected. */
export function toggleNote(selection: readonly NoteRef[], note: FlatNote): NoteRef[] {
  const others = selection.filter(({ noteId }) => noteId !== note.noteId);
  return others.length < selection.length ? others : [...others, refOf(note)];
}

/** Select every note of a track. */
export function selectTrack(song: Song, trackId: string): NoteRef[] {
  const everything = { fromTick: 0, toTick: songTicks(song), lowPitch: 0, highPitch: 127 };
  return selectArea(notesOfTrack(song, trackId), everything);
}

/**
 * Make a selection safe for a command. An edit can move a note into or out of a
 * section, or an undo can remove it, and the parent can still have the old ref.
 */
export function currentRefs(song: Song, selection: readonly NoteRef[]): NoteRef[] {
  const copiesByNote = Map.groupBy(flattenSong(song), ({ noteId }) => noteId);
  return selection.flatMap((ref) => {
    const copies = copiesByNote.get(ref.noteId);
    if (!copies?.[0]) return [];
    const isCurrent = copies.some(({ placementId }) => placementId === ref.placementId);
    return [isCurrent ? ref : refOf(copies[0])];
  });
}
