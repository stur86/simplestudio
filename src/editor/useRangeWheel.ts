// The wheel over the music: it zooms and moves the visible bars.

import { useEffect } from "react";
import type { RefObject } from "react";
import type { Session } from "../session/session.ts";
import { zoomAt } from "./geometry.ts";

/** The parts of the tab that show music. The wheel does its usual task on all others. */
const MUSIC = ".ss-song-tab-ruler, .ss-track-row-music, .ss-melody-music";

/** Here each direction of the wheel moves the view, because nothing can scroll. */
const MAP = ".ss-song-map";

/** One turn of the wheel moves the view by this part of its length. */
const MOVE_FRACTION = 1 / 4;

/**
 * Movement in pixels for one step. One notch of a mouse wheel is more than this, but a
 * touchpad sends many small events.
 */
const STEP_PIXELS = 50;

/** Pixels for one line, for browsers that count a wheel in lines (three for each notch). */
const LINE_PIXELS = 20;

/** After this time without an event, in milliseconds, a new gesture begins. */
const GESTURE_PAUSE = 300;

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
    const isStep = createStepCounter();

    /** Decide what a turn of the wheel does. */
    function handleWheel(event: WheelEvent): void {
      const target = event.target as Element;
      const isMap = target.closest(MAP) !== null;
      if (!isMap && !target.closest(MUSIC)) return;
      const isZoom = event.ctrlKey || event.metaKey;
      const movement = isZoom ? event.deltaY : sidewaysMovement(event, isMap);
      // Also a zoom without a direction must not reach the browser.
      if (!isZoom && movement === 0) return;
      event.preventDefault();
      if (!isStep(event, isZoom, movement)) return;
      if (isZoom) zoom(session, movement, isMap ? 0.5 : fractionAt(ruler.current, event.clientX));
      else move(session, movement);
    }

    // Not with `onWheel`: the listener of React is passive, so it cannot stop the browser.
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => element.removeEventListener("wheel", handleWheel);
  }, [session, tab, ruler]);
}

/**
 * Make a function that adds up wheel events, and tells when they are enough for a step.
 * One event is never more than one step.
 */
function createStepCounter(): (event: WheelEvent, isZoom: boolean, movement: number) => boolean {
  let total = 0;
  let last = { isZoom: false, time: 0 };

  return (event, isZoom, movement) => {
    const isNewGesture = isZoom !== last.isZoom || event.timeStamp - last.time > GESTURE_PAUSE;
    if (isNewGesture || Math.sign(movement) !== Math.sign(total)) total = 0;
    last = { isZoom, time: event.timeStamp };

    total += event.deltaMode === WheelEvent.DOM_DELTA_LINE ? movement * LINE_PIXELS : movement;
    if (Math.abs(total) < STEP_PIXELS) return false;
    total = 0;
    return true;
  };
}

/**
 * Give the sideways part of a turn; 0 if the user scrolls up or down.
 *
 * @param usesAll - Also use a turn up or down.
 */
function sidewaysMovement({ deltaX, deltaY, shiftKey }: WheelEvent, usesAll: boolean): number {
  // With Shift, some browsers report a normal wheel as a sideways one, and others do not.
  if (shiftKey || usesAll) return deltaX || deltaY;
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
