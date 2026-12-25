// The drag that moves a track to another place in the list.

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import type { Session } from "../session/session.ts";

/** A pointer that moves less than this makes a click, because a hand is never still. */
export const DRAG_PIXELS = 4;

/** This near to the edge of the list, a drag scrolls it. */
const SCROLL_EDGE = 24;

/** A drag of a track. `toIndex` is where a release would put it. */
export interface TrackMove {
  trackId: string;
  toIndex: number;
}

/** What a row shows during a drag: it moves, or the track would go to its upper or lower edge. */
export type MoveMark = "moved" | "before" | "after" | null;

/** Give the mark of a row, from the ids of all tracks in order. */
export function moveMark(ids: readonly string[], move: TrackMove | null, trackId: string): MoveMark {
  if (!move) return null;
  if (move.trackId === trackId) return "moved";
  if (ids.indexOf(move.trackId) === move.toIndex) return null;
  const others = ids.filter((id) => id !== move.trackId);
  if (others[move.toIndex] === trackId) return "before";
  return move.toIndex === others.length && others.at(-1) === trackId ? "after" : null;
}

/**
 * Let the user drag tracks. The song changes only at the release, in one undo step. Escape
 * cancels the drag.
 *
 * @param list - The element with the rows, each with the id of its track in `data-track-row`.
 * @returns The present drag, and the function that starts one. That function always stays the same.
 */
export function useTrackDrag(
  session: Session,
  list: RefObject<HTMLElement | null>,
): { move: TrackMove | null; grip: (event: ReactPointerEvent, trackId: string) => void } {
  // The ref holds the truth, because two events can come before the next render.
  const press = useRef<{ pointerId: number; trackId: string; y: number; move: TrackMove | null } | null>(null);
  const [move, setMove] = useState<TrackMove | null>(null);

  const grip = useCallback((event: ReactPointerEvent, trackId: string) => {
    if (event.button !== 0 || press.current) return;
    // Without this, the drag also selects text.
    event.preventDefault();
    press.current = { pointerId: event.pointerId, trackId, y: event.clientY, move: null };
  }, []);

  useEffect(() => {
    /** Forget the drag. */
    function end(): void {
      press.current = null;
      setMove(null);
    }

    /** Show where a release would put the track. */
    function handleMove(event: PointerEvent): void {
      const current = press.current;
      if (current?.pointerId !== event.pointerId || !list.current) return;
      if (!current.move && Math.abs(event.clientY - current.y) < DRAG_PIXELS) return;
      const { trackId } = current;
      scrollAtEdge(list.current, event.clientY);
      const toIndex = indexAt(list.current, trackId, event.clientY);
      if (current.move?.toIndex === toIndex) return;
      current.move = { trackId, toIndex };
      setMove(current.move);
    }

    /** Move the track in the song. */
    function handleUp(event: PointerEvent): void {
      const current = press.current;
      if (current?.pointerId !== event.pointerId) return;
      end();
      const index = session.getSong().tracks.findIndex(({ id }) => id === current.trackId);
      if (!current.move || index < 0 || index === current.move.toIndex) return;
      session.send({ type: "moveTrack", ...current.move });
    }

    /** Stop when the browser takes this pointer, for example to scroll. */
    function handleCancel(event: PointerEvent): void {
      if (press.current?.pointerId === event.pointerId) end();
    }

    /** Cancel with Escape. */
    function handleKey(event: KeyboardEvent): void {
      if (event.key === "Escape" && press.current) end();
    }

    // On `window`, because the pointer leaves the row during a drag.
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("keydown", handleKey);
    };
  }, [session, list]);

  return { move, grip };
}

/** Scroll a list if a pointer that drags is near to its upper or lower edge. */
export function scrollAtEdge(list: HTMLElement, y: number): void {
  const { top, bottom } = list.getBoundingClientRect();
  if (y < top + SCROLL_EDGE) list.scrollTop -= SCROLL_EDGE;
  if (y > bottom - SCROLL_EDGE) list.scrollTop += SCROLL_EDGE;
}

/** Give the new index of a track: the number of other rows with their middle above the pointer. */
function indexAt(list: Element, trackId: string, y: number): number {
  const rows = [...list.querySelectorAll("[data-track-row]")];
  return rows.filter((row) => {
    const { top, bottom } = row.getBoundingClientRect();
    return row.getAttribute("data-track-row") !== trackId && (top + bottom) / 2 < y;
  }).length;
}
