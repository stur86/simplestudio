// The pointer on the song map. It works like a scroll bar: the marked bars move with the
// pointer, and a press outside them goes there. A drag outside them chooses new bars.

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { clampRange } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";
import { useLatest } from "./useLatest.ts";

/** A pointer that moves less than this makes a click, because a hand is never still. */
const DRAG_PIXELS = 4;

/** The marked bars can be very narrow, so a press this near to them also takes them. */
const GRAB_PIXELS = 4;

/** What the drag changes. */
interface MapDragOptions {
  /** The bars that the map shows. The visible bars are always in them. */
  shown: BarRange;
  /** The visible bars. */
  range: BarRange;
  onRange: (range: BarRange) => void;
}

/** A primary button that is down on the map. */
interface MapPress {
  mode: "move" | "select";
  pointerId: number;
  /** Place of the press in the window, in pixels. */
  clientX: number;
  /** Place of the press in the song, in bars with a fraction. */
  position: number;
  /** The visible bars at the press. */
  startRange: BarRange;
  /** The last bars that a move reported. */
  sentRange: BarRange;
  /** The bars that a selection marks now; null until the pointer moves far enough. */
  selected: BarRange | null;
}

/**
 * Let the user move the marked bars, or choose others. A move reports each new range, a
 * selection only one, on release.
 *
 * @returns The bars that a selection marks now, and the handler for the strip.
 */
export function useMapDrag(strip: RefObject<HTMLElement | null>, options: MapDragOptions) {
  const latest = useLatest(options);
  // The ref is for the listeners, because two events can come before the next render.
  // The state is for the screen.
  const pressRef = useRef<MapPress | null>(null);
  const [selected, setSelected] = useState<BarRange | null>(null);

  /** Keep the press for the listeners and show what it selects. */
  function updatePress(next: MapPress | null): void {
    pressRef.current = next;
    setSelected(next?.selected ?? null);
  }

  /** Give the press of this pointer; null if another one moves. */
  function pressOf({ pointerId }: PointerEvent): MapPress | null {
    return pressRef.current?.pointerId === pointerId ? pressRef.current : null;
  }

  /** Start to move the marked bars, or to select. */
  function handlePointerDown(event: ReactPointerEvent): void {
    if (event.button !== 0 || !strip.current) return;
    if (pressRef.current && pressRef.current.pointerId !== event.pointerId) return;
    const { shown, range } = options;
    const { pointerId, clientX } = event;
    const position = positionAt(strip.current, clientX, shown);
    const tolerance = GRAB_PIXELS * barsPerPixel(strip.current, shown);
    // If all bars of the map are visible, there is nothing to move, so the user can select everywhere.
    const isOnRange =
      range.to - range.from < shown.to - shown.from &&
      position >= range.from - tolerance &&
      position < range.to + tolerance;
    const mode = isOnRange ? "move" : "select";
    updatePress({ mode, pointerId, clientX, position, startRange: range, sentRange: range, selected: null });
  }

  /** Move the marked bars, or the end of the selection. */
  function handleMove(event: PointerEvent): void {
    const press = pressOf(event);
    if (!press || !strip.current) return;
    const { shown, onRange } = latest.current;
    const position = positionAt(strip.current, event.clientX, shown);

    if (press.mode === "move") {
      const shift = Math.round(position - press.position);
      const { from, to } = press.startRange;
      const next = rangeInside({ from: from + shift, to: to + shift }, shown);
      if (next.from === press.sentRange.from) return;
      updatePress({ ...press, sentRange: next });
      onRange(next);
      return;
    }
    // A selection stays one when the pointer comes back to its start.
    if (!press.selected && Math.abs(event.clientX - press.clientX) < DRAG_PIXELS) return;
    updatePress({ ...press, selected: barsBetween(press.position, position, shown) });
  }

  /** Report a selection, or go to the place of a click. */
  function handleUp(event: PointerEvent): void {
    handleMove(event);
    const press = pressOf(event);
    if (!press) return;
    updatePress(null);
    if (press.mode === "move") return;
    const { shown, range, onRange } = latest.current;
    onRange(press.selected ?? rangeInside(rangeAround(press.position, range), shown));
  }

  /** Forget the press when the browser takes the pointer away. */
  function handleCancel(event: PointerEvent): void {
    if (pressOf(event)) updatePress(null);
  }

  useEffect(() => {
    // On `window`, because the pointer can leave the strip during a drag.
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };
    // The handlers use only refs and a state setter, so the first ones stay correct.
  }, []);

  return { selected, handlePointerDown };
}

/** Give the number of bars in one pixel; 0 without a layout. */
function barsPerPixel(strip: Element, { from, to }: BarRange): number {
  const { width } = strip.getBoundingClientRect();
  return width > 0 ? (to - from) / width : 0;
}

/** Give the place in the song at a horizontal place in the window, in bars with a fraction. */
function positionAt(strip: Element, clientX: number, shown: BarRange): number {
  const { left } = strip.getBoundingClientRect();
  return shown.from + (clientX - left) * barsPerPixel(strip, shown);
}

/** Give all bars from one place to another, both included. The order is not important. */
function barsBetween(a: number, b: number, shown: BarRange): BarRange {
  const limit = (position: number) => Math.min(shown.to - 1, Math.max(shown.from, Math.floor(position)));
  return { from: limit(Math.min(a, b)), to: limit(Math.max(a, b)) + 1 };
}

/** Move a range into the bars of the map, so that the map does not move under the pointer. */
function rangeInside({ from, to }: BarRange, shown: BarRange): BarRange {
  const inside = clampRange({ from: from - shown.from, to: to - shown.from }, shown.to - shown.from);
  return { from: shown.from + inside.from, to: shown.from + inside.to };
}

/** Move a range so that a place is in its middle. */
function rangeAround(position: number, { from, to }: BarRange): BarRange {
  const length = to - from;
  const start = Math.round(position - length / 2);
  return { from: start, to: start + length };
}
