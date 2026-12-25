// The commands that add, change and remove single notes.

import { checkFilledText, checkInteger, checkNumber, findById, invalidData } from "./checks.ts";
import type { NewNote, NoteChange } from "./commands.ts";
import { SongError } from "./model.ts";
import type { Song, SongNote } from "./model.ts";
import { insertNotes, locateNotes, withoutNotes } from "./noteLists.ts";
import type { LocatedNote } from "./noteLists.ts";
import { barTicks, highestPitch } from "./query.ts";

/** Add notes to a track, or to the sections in which they start. */
export function addNotes(song: Song, trackId: string, newNotes: NewNote[]): Song {
  const track = findById(song.tracks, trackId, "track");
  if (track.chords) throw invalidData("A chord track has chords and a rhythm in place of notes.");
  const maxPitch = highestPitch(track);
  const usedIds = new Set(locateNotes(song).keys());
  const notes = newNotes.map(({ id, pitch, start, length, velocity }) => {
    checkFilledText(id, "id of the note");
    if (usedIds.has(id)) throw invalidData(`The song already has a note with the id "${id}".`);
    usedIds.add(id);
    const note = { id, pitch, start, length, velocity };
    checkNoteValues(note, maxPitch);
    return { trackId, note };
  });
  return insertNotes(song, notes);
}

/** Change notes. A note can move into a section or out of it. */
export function updateNotes(song: Song, changes: NoteChange[]): Song {
  const located = locateNotes(song);
  const changedIds = new Set<string>();
  const notes = changes.map((change) => {
    const { noteId } = change;
    if (changedIds.has(noteId)) throw invalidData("One command cannot change a note twice.");
    changedIds.add(noteId);
    const home = getLocated(located, noteId);
    const note = changeNote(home.note, change, placementStart(song, home, change.placementId));
    checkNoteValues(note, highestPitch(findById(song.tracks, home.trackId, "track")));
    return { trackId: home.trackId, note };
  });
  return insertNotes(withoutNotes(song, changedIds), notes);
}

/** Remove notes. A section note goes away in all copies. */
export function removeNotes(song: Song, noteIds: string[]): Song {
  const located = locateNotes(song);
  for (const noteId of noteIds) getLocated(located, noteId);
  return withoutNotes(song, new Set(noteIds));
}

/** Look up a note, or throw "not-found". */
function getLocated(located: Map<string, LocatedNote>, noteId: string): LocatedNote {
  const found = located.get(noteId);
  if (!found) throw new SongError("not-found", "This note is not in the song.");
  return found;
}

/**
 * Find where the start of a note counts from: the start of the given copy, or of
 * the song for a free note.
 */
function placementStart(song: Song, home: LocatedNote, placementId: string | null): number {
  if (placementId === null && home.sectionId === null) return 0;
  const placement = song.placements.find(({ id }) => id === placementId);
  if (!placement || placement.sectionId !== home.sectionId) {
    throw new SongError("not-found", "The note is not in this copy of a section.");
  }
  return placement.bar * barTicks(song);
}

/** Make the changed note, with its start counted from the start of the song. */
function changeNote(note: SongNote, change: NoteChange, offset: number): SongNote {
  const {
    pitch = note.pitch,
    start = note.start + offset,
    length = note.length,
    velocity = note.velocity,
  } = change;
  return { id: note.id, pitch, start, length, velocity };
}

/** Check the values of a note. `insertNotes` checks if the start is in the song. */
function checkNoteValues({ pitch, start, length, velocity }: SongNote, maxPitch: number): void {
  checkInteger(pitch, 0, maxPitch, "pitch");
  if (!Number.isInteger(start)) throw invalidData("The start of a note must be a whole number.");
  if (!Number.isInteger(length) || length < 1) {
    throw invalidData("The length of a note must be a whole number, at least 1.");
  }
  checkNumber(velocity, 0, 1, "velocity");
}
