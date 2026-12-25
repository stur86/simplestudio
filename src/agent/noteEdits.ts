// Changes of notes, for an agent.

import { trackName } from "../editor/labels.ts";
import { getChord } from "../music/chords.ts";
import type { NewNote, NoteChange } from "../song/commands.ts";
import type { Song, Track } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { countOf } from "./edit.ts";
import type { Edit } from "./edit.ts";
import { findNotes, findTrack, noteRefId } from "./ids.ts";
import { songPitch } from "./pitches.ts";
import { barRange, placeAt, tickAt, ticksOf } from "./positions.ts";
import { ToolError } from "./toolError.ts";
import type { ToolArgs } from "./tools.ts";

/** Loudness of a new note, as for a note that the user draws. */
const DEFAULT_VELOCITY = 0.8;

/** Add notes and chords to a track. */
export function addNotes(song: Song, args: ToolArgs<"add_notes">, newId: () => string): Edit {
  const track = findTrack(song, args.track);
  checkHasNotes(track);
  const notes = args.notes.flatMap((wanted): NewNote[] => {
    const { bar, beat = 1, length = 1, velocity = DEFAULT_VELOCITY, chord } = wanted;
    const pitch = songPitch(track, wanted);
    if (pitch === undefined) {
      throw new ToolError(`Each note needs a ${track.rows ? "`row`" : "`pitch`"}.`);
    }
    if (track.rows && chord) throw new ToolError("A drum track has no chords.");
    const start = tickAt(song, bar, beat);
    const steps = chord ? getChord(chord).steps : [0];
    return steps.map((step) => ({
      id: newId(),
      pitch: pitch + step,
      start,
      length: ticksOf(length),
      velocity,
    }));
  });
  return {
    commands: [{ type: "addNotes", trackId: track.id, notes }],
    answer: (changed) => ({ ids: idsAfter(changed, notes) }),
    text: `added ${countOf(notes.length, "note")} to ${trackName(song, track)}`,
  };
}

/** Change notes. */
export function changeNotes(song: Song, args: ToolArgs<"change_notes">): Edit {
  const notes = findNotes(song, args.notes.map(({ id }) => id));
  const tracks = new Map(song.tracks.map((track) => [track.id, track]));
  const changes = notes.map((note, index) =>
    noteChange(song, checkHasNotes(tracks.get(note.trackId)!), note, args.notes[index]!),
  );
  return {
    commands: [{ type: "updateNotes", changes }],
    // A note that moves into a section or out of it gets another id for the agent.
    answer: (changed) => ({
      ids: idsAfter(changed, changes.map(({ noteId: id, start }) => ({ id, start }))),
    }),
    text: `changed ${countOf(notes.length, "note")}`,
  };
}

/** Remove notes by their ids, or those of a track in some bars. */
export function removeNotes(song: Song, args: ToolArgs<"remove_notes">): Edit {
  const { ids, track, from_bar, to_bar } = args;
  if ((ids === undefined) === (track === undefined)) {
    throw new ToolError("Give the ids of notes, or a track, and not both.");
  }
  if (ids && (from_bar !== undefined || to_bar !== undefined)) {
    throw new ToolError("Bars are only for a track, not for the ids of notes.");
  }
  const notes = ids ? findNotes(song, ids) : notesInBars(song, checkHasNotes(findTrack(song, track!)), args);
  // Two copies of a section have the same note.
  const noteIds = [...new Set(notes.map(({ noteId }) => noteId))];
  return {
    commands: [{ type: "removeNotes", noteIds }],
    answer: () => ({ removed: noteIds.length }),
    text: `removed ${countOf(noteIds.length, "note")}`,
  };
}

/** Make sure that a track has its own notes, and give it back. */
function checkHasNotes(track: Track): Track {
  if (track.chords) {
    throw new ToolError(
      "The notes of a chord track come from its chords. Use change_chords, or turn_into_note_track first.",
    );
  }
  return track;
}

/** List the notes of a track that start in some bars, in order. */
export function notesInBars(
  song: Song,
  track: Track,
  bars: { from_bar?: number; to_bar?: number },
): FlatNote[] {
  const { from, to } = barRange(song, bars);
  const ticks = barTicks(song);
  return flattenSong(song).filter(
    ({ trackId, start }) => trackId === track.id && start >= from * ticks && start < to * ticks,
  );
}

/** Make the change of one note. The place always has a value, to find the note after it. */
function noteChange(
  song: Song,
  track: Track,
  note: FlatNote,
  wanted: ToolArgs<"change_notes">["notes"][number],
): NoteChange & { start: number } {
  const { bar, beat, length, velocity } = wanted;
  const old = placeAt(song, note.start);
  const isMoved = bar !== undefined || beat !== undefined;
  return {
    noteId: note.noteId,
    placementId: note.placementId,
    pitch: songPitch(track, wanted),
    start: isMoved ? tickAt(song, bar ?? old.bar, beat ?? old.beat) : note.start,
    length: length === undefined ? undefined : ticksOf(length),
    velocity,
  };
}

/** Give the ids that an agent must use for notes, when their starts are known. */
function idsAfter(song: Song, notes: readonly { id: string; start: number }[]): string[] {
  const idByPlace = new Map(
    flattenSong(song).map((note) => [`${note.noteId} ${note.start}`, noteRefId(note)]),
  );
  return notes.flatMap(({ id, start }) => idByPlace.get(`${id} ${start}`) ?? []);
}
