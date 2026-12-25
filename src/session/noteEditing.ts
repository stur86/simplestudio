// Copy, cut, paste and delete, as the menus and the keys do them for the selection.

import type { NoteRef } from "../editor/edits.ts";
import { copyNotes, pasteNotes } from "../editor/noteClipboard.ts";
import type { ClipNote } from "../editor/noteClipboard.ts";
import { selectTrack as refsOfTrack } from "../editor/rollSelection.ts";
import type { Song, Track } from "../song/model.ts";
import { highestPitch } from "../song/query.ts";
import type { Session } from "./session.ts";
import { refsAfterPaste } from "./songFacts.ts";
import type { StateKeeper } from "./stateKeeper.ts";

/** What the edits need from their session. */
export interface NoteEditingOptions {
  getSong: () => Song;
  keeper: StateKeeper;
  send: Session["send"];
  selectNotes: (refs: readonly NoteRef[]) => void;
  newId: () => string;
}

/** The functions of a session that edit the selection. */
export type NoteEditing = Pick<Session, "copy" | "cut" | "paste" | "deleteSelection" | "selectAll">;

/** Make the edits for one session. They hold the copied notes. */
export function createNoteEditing(options: NoteEditingOptions): NoteEditing {
  const { getSong, keeper, send, selectNotes, newId } = options;
  const { getState, update, asOneChange } = keeper;
  let clip: ClipNote[] = [];
  /** The copied notes are hits: their pitches are rows. */
  let isDrumClip = false;

  /** Find the selected track. */
  function selectedTrack(): Track | undefined {
    return getSong().tracks.find(({ id }) => id === getState().trackId);
  }

  /** Copy the selected notes. Without notes, the earlier copy stays. */
  function copy(): void {
    const copied = copyNotes(getSong(), getState().notes);
    if (copied.length === 0) return;
    clip = copied;
    isDrumClip = selectedTrack()?.rows !== undefined;
    update({ canPaste: true });
  }

  /** Remove the selected notes from the song, if there are some. */
  function removeSelectedNotes(): void {
    const noteIds = getState().notes.map(({ noteId }) => noteId);
    if (noteIds.length > 0) send({ type: "removeNotes", noteIds });
  }

  /** Copy the selected notes, then remove them. */
  function cut(): void {
    asOneChange(() => {
      copy();
      removeSelectedNotes();
    });
  }

  /** Put the copied notes on the selected track and select them. */
  function paste(): void {
    const track = selectedTrack();
    if (!track || clip.length === 0) return;
    if (track.chords) {
      const text = "A chord track cannot have notes. Turn it into a note track first.";
      update({ message: { text, isError: true } });
      return;
    }
    if (isDrumClip !== (track.rows !== undefined)) {
      const text = "Notes cannot go from a drum track to another type of track, or back.";
      update({ message: { text, isError: true } });
      return;
    }
    // Another drum track can have fewer rows.
    const fitting = clip.filter(({ pitch }) => pitch <= highestPitch(track));
    const { commands } = pasteNotes(getSong(), fitting, track.id, getState().startTick, newId);
    if (commands.length === 0) return;
    asOneChange(() => {
      if (send(commands)) selectNotes(refsAfterPaste(getSong(), commands));
    });
  }

  /** Delete the selected notes, or else the selected copy of a section. */
  function deleteSelection(): void {
    const { notes, placementId } = getState();
    if (notes.length > 0) removeSelectedNotes();
    else if (placementId !== null) send({ type: "removePlacement", placementId });
  }

  /** Select all notes of the selected track. */
  function selectAll(): void {
    const track = selectedTrack();
    // The notes of a chord track are calculated, so there is nothing to select.
    if (track && !track.chords) selectNotes(refsOfTrack(getSong(), track.id));
  }

  return { copy, cut, paste, deleteSelection, selectAll };
}
