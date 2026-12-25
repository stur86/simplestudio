// Pointer edits of a roll: it connects the pointer events to the drags.

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { barTicks, flattenSong, placementAt } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { selectArea } from "./edits.ts";
import type { RollArea } from "./edits.ts";
import type { PianoRollProps } from "./PianoRoll.tsx";
import { areaBetween, createChangeDrag, createDrawDrag, createPaintDrag, pitchAfter } from "./rollDrags.ts";
import type { AreaDrag, EditDrag } from "./rollDrags.ts";
import { clampPoint, pointAt } from "./rollPoint.ts";
import type { RollPoint, RollView } from "./rollPoint.ts";
import { currentRefs, selectPressed, toggleNote } from "./rollSelection.ts";
import { drumRows, notesOfTrack } from "./trackView.ts";
import type { PitchWindow } from "./trackView.ts";
import { useLatest } from "./useLatest.ts";

const RIGHT_BUTTON = 2;

/** The drag state that the roll must show, and its press handler. */
export interface RollDrag {
  /** The rows to show. */
  pitches: PitchWindow;
  /** The area that the user selects now. */
  area: RollArea | null;
  /** Tell if a drag is active now. */
  isDragging: () => boolean;
  /** For presses on the surface and on the notes in it. */
  handlePointerDown: (event: ReactPointerEvent) => void;
}

/**
 * Handle all pointer edits of a roll.
 *
 * @param surface - The element whose rectangle gives the positions.
 * @param pitches - The rows that the notes need.
 */
export function useRollDrag(
  props: PianoRollProps,
  surface: RefObject<HTMLElement | null>,
  pitches: PitchWindow,
): RollDrag {
  const latest = useLatest(props);
  // The ref holds the truth, because two events can come before the next render.
  const drag = useRef<EditDrag | AreaDrag | null>(null);
  // The rows stay as they are during a drag. If they followed the moved notes, they
  // would shift under the pointer, and that shift would move the notes again.
  const [shown, setShown] = useState<{ pitches: PitchWindow; area: RollArea | null } | null>(null);

  /** Make a drag active. */
  function begin(next: EditDrag | AreaDrag): void {
    drag.current = next;
    setShown({ pitches: next.pitches, area: null });
  }

  /** Forget the drag. */
  function end(): void {
    drag.current = null;
    setShown(null);
  }

  /** Describe what the roll shows now, with the rows of the drag. */
  function currentView(rows: PitchWindow): RollView {
    const { range, song } = latest.current;
    return { range, barTicks: barTicks(song), pitches: rows };
  }

  /** Report the change for a pointer position, if it is not the one reported last. */
  function sendStep(current: EditDrag, point: RollPoint): void {
    const commands = current.commandsAt(point);
    const text = JSON.stringify(commands);
    const isUnchanged = current.lastSent === null && commands.length === 0;
    if (!isUnchanged && text !== current.lastSent) {
      current.lastSent = text;
      latest.current.onEdit(commands, current.gesture);
    }
    const pitch = pitchAfter(commands, current.note);
    if (pitch !== current.heardPitch) {
      current.heardPitch = pitch;
      latest.current.onPreviewNote?.(pitch);
    }
  }

  /** Start a note, a chord or a row of hits at a point of the surface, and add it at once. */
  function beginDraw(pointerId: number, point: RollPoint): void {
    const { song, trackId, lineName, onSelect, onPreviewNote } = latest.current;
    const createDrag = drumRows(song, trackId) && lineName === undefined ? createPaintDrag : createDrawDrag;
    const { drag: next, start, added } = createDrag(latest.current, { pointerId, pitches }, point);
    begin(next);
    // A click has no move, so the first step must come from the press.
    sendStep(next, { tick: start, pitch: next.note.pitch });
    const placementId = placementAt(song, trackId, start)?.id ?? null;
    onSelect(added.map(({ id }) => ({ noteId: id, placementId })));
    for (const { pitch } of added) onPreviewNote?.(pitch);
  }

  /** Select the pressed note if necessary, and start to move or resize the selection. */
  function beginChange(
    pointerId: number,
    point: RollPoint,
    note: FlatNote,
    isResize: boolean,
  ): void {
    const { song, selection, onSelect, onPreviewNote } = latest.current;
    const selected = selectPressed(song, selection, note);
    const refs = currentRefs(song, selected);
    const press = { point, note, refs, isResize };
    begin(createChangeDrag(latest.current, { pointerId, pitches }, press));
    if (selected !== selection) onSelect([...selected]);
    onPreviewNote?.(note.pitch);
  }

  /** Find the note that an element of the surface belongs to. */
  function noteOf(target: Element): FlatNote | undefined {
    const noteKey = target.closest("[data-note-key]")?.getAttribute("data-note-key");
    return flattenSong(latest.current.song).find(({ key }) => key === noteKey);
  }

  /** Delete one note, whether it is selected or not. The other selected notes stay. */
  function deleteNote({ noteId }: FlatNote): void {
    const { selection, onSelect, onEdit, newId } = latest.current;
    onEdit([{ type: "removeNotes", noteIds: [noteId] }], newId());
    const others = selection.filter((ref) => ref.noteId !== noteId);
    if (others.length < selection.length) onSelect(others);
  }

  /** Decide what a press on the surface or on a note does. */
  function handlePointerDown(event: ReactPointerEvent): void {
    const target = event.target as Element;
    const { selection, tool, readOnly, onSelect, onPreviewNote } = latest.current;
    // The buttons of the frames are in the surface, but they are not a part of it.
    if (readOnly || !surface.current || target.closest("button")) return;
    if (event.button === RIGHT_BUTTON && !drag.current) {
      const clicked = noteOf(target);
      if (clicked) deleteNote(clicked);
    }
    if (event.button !== 0) return;
    if (drag.current) {
      if (drag.current.pointerId !== event.pointerId) return;
      // The same pointer goes down again, so its release was lost.
      end();
    }

    const { pointerId } = event;
    const view = currentView(pitches);
    const point = pointAt(surface.current, event, view);
    const note = noteOf(target);
    if (note && event.shiftKey) {
      onSelect(toggleNote(selection, note));
      onPreviewNote?.(note.pitch);
    } else if (note) {
      beginChange(pointerId, point, note, target.closest("[data-resize]") !== null);
    } else if (tool === "draw" && !event.shiftKey) {
      beginDraw(pointerId, clampPoint(point, view));
    } else {
      begin({ kind: "area", pointerId, pitches, from: clampPoint(point, view), area: null });
    }
  }

  /** Continue the drag of this pointer. */
  function handleMove(event: PointerEvent): void {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId || !surface.current) return;
    // The roll can become read-only during a drag.
    if (latest.current.readOnly) return end();
    const view = currentView(current.pitches);
    const point = pointAt(surface.current, event, view);
    if (current.kind === "edit") return sendStep(current, point);
    current.area = areaBetween(current.from, clampPoint(point, view));
    setShown({ pitches: current.pitches, area: current.area });
  }

  /**
   * End the drag of this pointer. The position of the event is not used: a cancel has
   * none, and a release comes after a move to the same place.
   */
  function handleEnd(event: PointerEvent): void {
    const current = drag.current;
    if (current?.pointerId !== event.pointerId) return;
    end();
    if (current.kind === "edit") return;
    const { song, trackId, onSelect } = latest.current;
    onSelect(current.area ? selectArea(notesOfTrack(song, trackId), current.area) : []);
  }

  /** Cancel the drag with Escape. */
  function handleKeyDown(event: KeyboardEvent): void {
    const current = drag.current;
    if (event.key !== "Escape" || !current) return;
    end();
    // After a return to the start, the parent already has the empty change.
    if (current.kind === "edit" && current.lastSent !== "[]") {
      latest.current.onEdit([], current.gesture);
    }
  }

  useEffect(() => {
    // On `window`, because the pointer can leave the roll during a drag.
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      window.removeEventListener("keydown", handleKeyDown);
    };
    // The handlers use only refs and a state setter, so the first ones stay correct.
  }, []);

  return {
    pitches: shown?.pitches ?? pitches,
    area: shown?.area ?? null,
    isDragging: () => drag.current !== null,
    handlePointerDown,
  };
}
