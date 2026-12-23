// Keyboard edits of a roll: remove, move and select notes.

import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { flattenSong } from "../song/query.ts";
import { moveNotes } from "./edits.ts";
import { GRIDS } from "./geometry.ts";
import type { PianoRollProps } from "./PianoRoll.tsx";
import { pitchAfter } from "./rollDrags.ts";
import { currentRefs, selectTrack } from "./rollSelection.ts";

const SEMITONES_PER_OCTAVE = 12;

/** Give the movement of an arrow key in grid steps and semitones, or null for another key. */
function arrowMovement(key: string, isShift: boolean): { steps: number; pitch: number } | null {
  const semitones = isShift ? SEMITONES_PER_OCTAVE : 1;
  switch (key) {
    case "ArrowLeft":
      return { steps: -1, pitch: 0 };
    case "ArrowRight":
      return { steps: 1, pitch: 0 };
    case "ArrowUp":
      return { steps: 0, pitch: semitones };
    case "ArrowDown":
      return { steps: 0, pitch: -semitones };
    default:
      return null;
  }
}

/**
 * Make the key handler of a roll.
 *
 * @param isDragging - While it gives true, the keys do nothing: a drag calculates from
 * the song at its press, so another edit in between would be lost.
 */
export function useRollKeys(
  props: PianoRollProps,
  isDragging: () => boolean,
): (event: ReactKeyboardEvent) => void {
  const { song, trackId, selection, onSelect, onEdit, onPreviewNote, newId } = props;

  /** Remove the selected notes, and clear the selection. */
  function removeSelection(): void {
    const noteIds = currentRefs(song, selection).map(({ noteId }) => noteId);
    if (noteIds.length > 0) onEdit([{ type: "removeNotes", noteIds }], newId());
    onSelect([]);
  }

  /** Move the selected notes, and let the user hear the first one at a new pitch. */
  function moveSelection({ steps, pitch }: { steps: number; pitch: number }): void {
    const refs = currentRefs(song, selection);
    const commands = moveNotes(song, refs, { ticks: steps * GRIDS[props.grid], pitch });
    if (commands.length === 0) return;
    onEdit(commands, newId());

    const first = flattenSong(song).find(({ noteId }) => noteId === refs[0]?.noteId);
    if (!first) return;
    const newPitch = pitchAfter(commands, { id: first.noteId, pitch: first.pitch });
    if (newPitch !== first.pitch) onPreviewNote?.(newPitch);
  }

  return (event) => {
    if (props.readOnly || isDragging() || event.altKey) return;

    if (event.ctrlKey || event.metaKey) {
      if (event.key.toLowerCase() !== "a") return;
      event.preventDefault();
      onSelect(selectTrack(song, trackId));
      return;
    }

    // Without a selection the arrows keep their usual task: they scroll the roll.
    if (selection.length === 0) return;
    const movement = arrowMovement(event.key, event.shiftKey);
    if (movement) {
      event.preventDefault();
      moveSelection(movement);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removeSelection();
    }
  };
}
