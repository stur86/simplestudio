// The wheel over the music: it zooms and moves the visible bars.

import { useEffect } from "react";
import type { RefObject } from "react";
import type { Session } from "../session/session.ts";
import { zoomAt } from "./geometry.ts";

/** The parts of the tab that show music. The wheel does its usual task on all others. */
const MUSIC = ".ss-song-tab-ruler, .ss-track-row-music";

/** One turn of the wheel moves the view by this part of its length. */
const MOVE_FRACTION = 1 / 4;

/**
 * Zoom with Ctrl or Cmd and the wheel, and move with Shift or a sideways wheel.
 *
 * @param tab - The element that contains all the music.
 * @param ruler - The parent of the ruler. The ruler is exactly as wide as the visible bars.
 */
export function useRangeWheel(
  session: Session,
  tab: RefObject<HTMLElement | null>,
  ruler: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    const element = tab.current;
    if (!element) return;

    /** Decide what a turn of the wheel does. */
    function handleWheel(event: WheelEvent): void {
      if (!(event.target as Element).closest(MUSIC)) return;
      const isZoom = event.ctrlKey || event.metaKey;
      const movement = isZoom ? event.deltaY : sidewaysMovement(event);
      // Also a zoom without a direction must not reach the browser.
      if (!isZoom && movement === 0) return;
      event.preventDefault();
      if (movement === 0) return;
      if (isZoom) zoom(session, movement, fractionAt(ruler.current, event.clientX));
      else move(session, movement);
    }

    // Not with `onWheel`: the listener of React is passive, so it cannot stop the browser.
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [session, tab, ruler]);
}

/** Give the sideways part of a turn; 0 if the user scrolls up or down. */
function sidewaysMovement({ deltaX, deltaY, shiftKey }: WheelEvent): number {
  // With Shift, some browsers report a normal wheel as a sideways one, and others do not.
  if (shiftKey) return deltaX || deltaY;
  // A touchpad is never exactly sideways, so the larger part decides.
  return Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : 0;
}

/** Zoom in for a turn up and out for a turn down, around a place in the view. */
function zoom(session: Session, movement: number, fraction: number): void {
  const direction = movement < 0 ? "in" : "out";
  session.setRange(zoomAt(session.getState().range, session.getSong().bars, fraction, direction));
}

/** Move the visible bars earlier or later. The session keeps them in the song. */
function move(session: Session, movement: number): void {
  const { from, to } = session.getState().range;
  const step = Math.max(1, Math.round((to - from) * MOVE_FRACTION));
  const shift = Math.sign(movement) * step;
  session.setRange({ from: from + shift, to: to + shift });
}

/** Give the place of the pointer in the visible bars, from 0 (left) to 1 (right). */
function fractionAt(ruler: HTMLElement | null, clientX: number): number {
  // The ruler itself, because the style sheet can give its parent more space.
  const rect = ruler?.firstElementChild?.getBoundingClientRect();
  // Without a layout there is no width to divide by.
  if (!rect || rect.width === 0) return 0;
  // The keys of a roll are at the left of the bars.
  return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
}
