// Pointer drags in a section lane: it connects the pointer and the keys to the drops.

import { useEffect, useRef } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { Song } from "../song/model.ts";
import { fractionToTick } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";
import { createDrop, dropMode, placeDrop } from "./sectionDrag.ts";
import type { SectionDrop } from "./sectionDrag.ts";
import type { SectionLaneProps } from "./SectionLane.tsx";
import { useLatest } from "./useLatest.ts";

/** A smaller movement, in pixels, is a click with an unsteady hand. */
const DRAG_DISTANCE = 4;

/** A place in pixels of the window. */
interface PointerPosition {
  clientX: number;
  clientY: number;
}

/** The keys that choose what a drag does. */
type DragKeys = Parameters<typeof dropMode>[0];

/** A pointer that is down in the lane. */
interface LanePress {
  pointerId: number;
  /** The pressed section; null for an empty place. */
  placementId: string | null;
  start: PointerPosition;
  /** The last known position, for a key that changes without movement. */
  position: PointerPosition;
  /** The bar under `start`; null until the pointer moved far enough for a drag. */
  pressedBar: number | null;
  /** The drop that was reported last. */
  drop: SectionDrop | null;
}

/** What a lane needs to start and stop its drags. */
export interface SectionDrag {
  /**
   * Start a press on a section, or on an empty place with null. False if the press does
   * not count: another button, or another pointer is already down.
   */
  handlePointerDown: (event: ReactPointerEvent, placementId: string | null) => boolean;
  /** Tell if the pointer moved far enough for a drag. */
  isDragging: () => boolean;
  /** End the press or the drag without a change. */
  cancel: () => void;
}

/**
 * Handle the drags that begin in a lane.
 *
 * @param lane - The element whose rectangle gives the bars.
 */
export function useSectionDrag(
  props: SectionLaneProps,
  lane: RefObject<HTMLElement | null>,
): SectionDrag {
  const latest = useLatest(props);
  // The ref holds the truth, because two events can come before the next render.
  const press = useRef<LanePress | null>(null);

  /** Forget the press, and remove its preview if there is one. */
  function cancel(): void {
    const hadDrop = press.current !== null && press.current.drop !== null;
    press.current = null;
    if (hadDrop) latest.current.onDrop(null);
  }

  /** Remember a press of the primary button. */
  function handlePointerDown(event: ReactPointerEvent, placementId: string | null): boolean {
    if (event.button !== 0) return false;
    if (press.current) {
      if (press.current.pointerId !== event.pointerId) return false;
      // The same pointer goes down again, so its release was lost.
      cancel();
    }
    const { pointerId, clientX, clientY } = event;
    const start = { clientX, clientY };
    press.current = { pointerId, placementId, start, position: start, pressedBar: null, drop: null };
    return true;
  }

  /** Report what a release would do now, if it is not the same as before. */
  function updateDrop(current: LanePress, pressedBar: number, keys: DragKeys): void {
    if (!lane.current) return;
    const { song, trackId, range, onDrop } = latest.current;
    const from = { bar: pressedBar, trackId };
    const to = {
      bar: barAt(lane.current, current.position, range),
      trackId: trackAt(current.position) ?? trackId,
    };
    const drop = current.placementId === null
      ? createDrop(song, from, to)
      : shiftDrop(song, current.placementId, to.bar - from.bar, keys);
    // Another change, for example an undo, can remove the section during the drag.
    if (!drop) return cancel();
    if (JSON.stringify(drop) === JSON.stringify(current.drop)) return;
    current.drop = drop;
    onDrop(drop);
  }

  /** Continue the press of this pointer. It becomes a drag at the necessary distance. */
  function handleMove(event: PointerEvent): void {
    const current = press.current;
    if (current?.pointerId !== event.pointerId || !lane.current) return;
    current.position = { clientX: event.clientX, clientY: event.clientY };
    if (current.pressedBar === null) {
      if (distance(current.start, current.position) < DRAG_DISTANCE) return;
      // Not at the press: the selection of a section can move the visible bars, and
      // the section would then jump by that number of bars.
      current.pressedBar = barAt(lane.current, current.start, latest.current.range);
    }
    updateDrop(current, current.pressedBar, event);
  }

  /** Do the drop of this pointer. */
  function handleUp(event: PointerEvent): void {
    const current = press.current;
    if (current?.pointerId !== event.pointerId) return;
    press.current = null;
    if (!current.drop) return;
    const { session, onDrop } = latest.current;
    session.drop(current.drop);
    onDrop(null);
  }

  /** Stop when the browser takes this pointer, for example to scroll. */
  function handleCancel(event: PointerEvent): void {
    if (press.current?.pointerId === event.pointerId) cancel();
  }

  /** Cancel with Escape, and follow the keys that choose the mode. */
  function handleKey(event: KeyboardEvent): void {
    const current = press.current;
    if (!current) return;
    if (event.key === "Escape") cancel();
    else if (current.pressedBar !== null) updateDrop(current, current.pressedBar, event);
  }

  useEffect(() => {
    // On `window`, because the pointer can leave the lane during a drag.
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("keydown", handleKey);
    window.addEventListener("keyup", handleKey);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("keyup", handleKey);
      cancel();
    };
    // The handlers use only refs, so the first ones stay correct.
  }, []);

  return { handlePointerDown, isDragging: () => (press.current?.pressedBar ?? null) !== null, cancel };
}

/** Give the drop of a section that moves by a number of bars; null if it is gone. */
function shiftDrop(
  song: Song,
  placementId: string,
  bars: number,
  keys: DragKeys,
): SectionDrop | null {
  const placement = song.placements.find(({ id }) => id === placementId);
  return placement ? placeDrop(song, placementId, placement.bar + bars, dropMode(keys)) : null;
}

/** Give the distance between two positions in pixels. */
function distance(from: PointerPosition, to: PointerPosition): number {
  return Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY);
}

/** Give the bar under a pointer. It can be outside the visible bars and the song. */
function barAt(lane: Element, { clientX }: PointerPosition, range: BarRange): number {
  const { left, width } = lane.getBoundingClientRect();
  // A lane without a size has no positions; its first bar is the best guess.
  const fraction = width > 0 ? (clientX - left) / width : 0;
  const bar = fractionToTick(fraction, range, 1);
  // Without the error of the division, because 2.999999999 would become bar 2.
  return Math.floor(Math.round(bar * 1e6) / 1e6);
}

/** Give the track whose row is nearest to the height of a pointer; null without rows. */
function trackAt({ clientY }: PointerPosition): string | null {
  let nearest: { trackId: string | null; gap: number } = { trackId: null, gap: Infinity };
  for (const row of document.querySelectorAll("[data-track-row]")) {
    const { top, bottom } = row.getBoundingClientRect();
    // The lower edge belongs to the next row.
    if (clientY >= top && clientY < bottom) return row.getAttribute("data-track-row");
    const gap = clientY < top ? top - clientY : clientY - bottom;
    if (gap < nearest.gap) nearest = { trackId: row.getAttribute("data-track-row"), gap };
  }
  return nearest.trackId;
}
