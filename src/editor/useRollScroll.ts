// The vertical scroll position of a roll.

import { useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

/** C4: the middle of the view for a track without notes. */
const DEFAULT_MIDDLE = 60;

/** What the scroll position depends on. */
interface RollScrollOptions {
  trackId: string;
  /** The notes of the track. */
  notes: readonly { pitch: number }[];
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
  const { trackId, notes, topPitch, rowHeight } = options;
  const scroller = useRef<HTMLDivElement>(null);
  const shown = useRef<{ trackId: string; topPitch: number } | null>(null);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const previous = shown.current;
    if (previous?.trackId === trackId) {
      element.scrollTop += (topPitch - previous.topPitch) * rowHeight;
    } else {
      const middleRow = topPitch - middlePitch(notes) + 0.5;
      element.scrollTop = middleRow * rowHeight - element.clientHeight / 2;
    }
    shown.current = { trackId, topPitch };
    // Edits and a new row height must not move the view, so they are not in this list.
  }, [trackId, topPitch]);

  return scroller;
}

/** Give the pitch halfway between the lowest and the highest note. */
function middlePitch(notes: readonly { pitch: number }[]): number {
  if (notes.length === 0) return DEFAULT_MIDDLE;
  const pitches = notes.map(({ pitch }) => pitch);
  return (Math.min(...pitches) + Math.max(...pitches)) / 2;
}
