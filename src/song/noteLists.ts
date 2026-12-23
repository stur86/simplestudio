// Work on the lists of notes in a song: the free notes of each track, and the notes
// of each section part. Lists that do not change keep their identity.

import { SongError } from "./model.ts";
import type { Song, SongNote } from "./model.ts";
import { barTicks, placementAt, songTicks } from "./query.ts";

/** A note and the list that holds it. */
export interface LocatedNote {
  trackId: string;
  /** Null for a free note. */
  sectionId: string | null;
  note: SongNote;
}

/** Change items of a list. If no item changes, the result is the same list. */
export function mapShared<T>(items: T[], change: (item: T) => T): T[] {
  const changed = items.map(change);
  return changed.some((item, index) => item !== items[index]) ? changed : items;
}

/** Find each note of the song by its id. */
export function locateNotes(song: Song): Map<string, LocatedNote> {
  const located = new Map<string, LocatedNote>();
  for (const { id: trackId, notes } of song.tracks) {
    for (const note of notes) located.set(note.id, { trackId, sectionId: null, note });
  }
  for (const { id: sectionId, parts } of song.sections) {
    for (const { trackId, notes } of parts) {
      for (const note of notes) located.set(note.id, { trackId, sectionId, note });
    }
  }
  return located;
}

/** Remove notes by id, both free notes and section notes. */
export function withoutNotes(song: Song, noteIds: ReadonlySet<string>): Song {
  return editNoteLists(song, (notes) =>
    notes.some(({ id }) => noteIds.has(id)) ? notes.filter(({ id }) => !noteIds.has(id)) : notes,
  );
}

/** Add notes to the lists that they name, without other changes to the notes. */
export function withNotes(song: Song, additions: LocatedNote[]): Song {
  return editNoteLists(song, (notes, trackId, sectionId) => {
    const added = additions
      .filter((addition) => addition.trackId === trackId && addition.sectionId === sectionId)
      .map(({ note }) => note);
    return added.length > 0 ? sortNotes([...notes, ...added]) : notes;
  });
}

/**
 * Add notes at places in the song. A note that starts inside a placement on its
 * track goes into that section; any other note becomes a free note.
 *
 * @param notes - Valid notes; `start` counts from the start of the song.
 * @throws SongError "outside-song" if a note does not start inside the song.
 */
export function insertNotes(song: Song, notes: { trackId: string; note: SongNote }[]): Song {
  return withNotes(
    song,
    notes.map(({ trackId, note }) => findHome(song, trackId, note)),
  );
}

/** Return the note, made shorter if it would sound after `end`. */
export function cutNote(note: SongNote, end: number): SongNote {
  return note.start + note.length > end ? { ...note, length: end - note.start } : note;
}

/** Find the list for a note at a place in the song, and fit the note to it. */
function findHome(song: Song, trackId: string, note: SongNote): LocatedNote {
  if (note.start < 0 || note.start >= songTicks(song)) {
    throw new SongError("outside-song", "A note cannot start outside the song.");
  }
  const placement = placementAt(song, trackId, note.start);
  const section = placement && song.sections.find(({ id }) => id === placement.sectionId);
  if (!placement || !section) {
    return { trackId, sectionId: null, note: cutNote(note, songTicks(song)) };
  }
  const start = note.start - placement.bar * barTicks(song);
  const sectionNote = cutNote({ ...note, start }, section.bars * barTicks(song));
  return { trackId, sectionId: section.id, note: sectionNote };
}

/** Give each list of notes to `edit`, which returns the same list for "no change". */
function editNoteLists(
  song: Song,
  edit: (notes: SongNote[], trackId: string, sectionId: string | null) => SongNote[],
): Song {
  const tracks = mapShared(song.tracks, (track) => {
    const notes = edit(track.notes, track.id, null);
    return notes === track.notes ? track : { ...track, notes };
  });
  const sections = mapShared(song.sections, (section) => {
    const parts = mapShared(section.parts, (part) => {
      const notes = edit(part.notes, part.trackId, section.id);
      return notes === part.notes ? part : { ...part, notes };
    });
    return parts === section.parts ? section : { ...section, parts };
  });
  return { ...song, tracks, sections };
}

/** Sort notes in place by start, pitch and id. */
export function sortNotes(notes: SongNote[]): SongNote[] {
  // Ids are compared by character code, so the order is the same in every locale.
  return notes.sort(
    (a, b) => a.start - b.start || a.pitch - b.pitch || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}
