// The vertical scroll position of a roll.

import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

/** What the scroll position depends on. */
interface RollScrollOptions {
  trackId: string;
  /** The notes of the track. */
  notes: readonly { pitch: number }[];
  /** The middle of the view for a track without notes. */
  emptyMiddle: number;
  /** Pitch of the top row. */
  topPitch: number;
  /** Pixels. */
  rowHeight: number;
}

/**
 * Scroll to the notes at first and for each new track. After that only the user
 * scrolls, but the visible rows stay in place when rows are added at the top.
 *
 * @returns The ref for the scroll container.
 */
export function useRollScroll(options: RollScrollOptions): RefObject<HTMLDivElement | null> {
  const { trackId, notes, emptyMiddle, topPitch, rowHeight } = options;
  const scroller = useRef<HTMLDivElement>(null);
  const shown = useRef<{ trackId: string; topPitch: number; rowHeight: number } | null>(null);
  /** The last position that the user saw. */
  const lastTop = useRef(0);

  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // When the rows become smaller, the browser can move the position before the
    // effect below reads it. This event comes later, so the old value is still here.
    const remember = () => {
      lastTop.current = element.scrollTop;
    };
    element.addEventListener("scroll", remember);
    return () => element.removeEventListener("scroll", remember);
  }, []);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const previous = shown.current;
    if (previous?.trackId === trackId) {
      // The pitch in the middle stays there, also when the rows get another height.
      const half = element.clientHeight / 2;
      const middleRow = (lastTop.current + half) / previous.rowHeight + topPitch - previous.topPitch;
      element.scrollTop = middleRow * rowHeight - half;
    } else {
      const middleRow = topPitch - (middlePitch(notes) ?? emptyMiddle) + 0.5;
      element.scrollTop = middleRow * rowHeight - element.clientHeight / 2;
    }
    shown.current = { trackId, topPitch, rowHeight };
    lastTop.current = element.scrollTop;
    // Edits must not move the view, so the notes are not in this list.
  }, [trackId, topPitch, rowHeight]);

  return scroller;
}

/** Give the pitch halfway between the lowest and the highest note; null without notes. */
function middlePitch(notes: readonly { pitch: number }[]): number | null {
  if (notes.length === 0) return null;
  const pitches = notes.map(({ pitch }) => pitch);
  return (Math.min(...pitches) + Math.max(...pitches)) / 2;
}
