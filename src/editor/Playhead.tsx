// The line that shows which moment of the song is heard now.

import { useLayoutEffect, useRef } from "react";
import type { JSX } from "react";
import type { Player } from "../player/player.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { tickToFraction } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";

/** Properties of `Playhead`. */
export interface PlayheadProps {
  player: Player;
  /** The bars that the parent element shows from its left to its right edge. */
  range: BarRange;
  song: Pick<Song, "beatsPerBar">;
}

/**
 * Show the position of the player. The line moves on each frame of the screen, so it
 * changes its element directly: a React render would be too slow for this.
 */
export function Playhead({ player, range, song }: PlayheadProps): JSX.Element {
  const line = useRef<HTMLDivElement>(null);
  const ticks = barTicks(song);

  useLayoutEffect(() => {
    /** The next planned frame; null while the player is stopped. */
    let frame: number | null = null;

    /** Put the line at the present position, and continue while the player plays. */
    function follow(): void {
      if (line.current) drawLine(line.current, player.position(), range, ticks);
      frame = player.isPlaying() ? requestAnimationFrame(follow) : null;
    }

    /** Forget the planned frame. */
    function cancel(): void {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
    }

    const unsubscribe = player.subscribe(() => {
      cancel();
      follow();
    });
    follow();
    return () => {
      unsubscribe();
      cancel();
    };
  }, [player, range, ticks]);

  // React writes `hidden` only once, because the value here never changes.
  return <div ref={line} className="ss-playhead" data-testid="playhead" aria-hidden hidden />;
}

/** Move the line to a tick, or hide it if there is no tick or if the tick is not visible. */
function drawLine(
  line: HTMLElement,
  tick: number | null,
  range: BarRange,
  ticksPerBar: number,
): void {
  const fraction = tick === null ? null : tickToFraction(tick, range, ticksPerBar);
  const isVisible = fraction !== null && fraction >= 0 && fraction < 1;
  line.hidden = !isVisible;
  // The element is as wide as its parent, so a percentage moves it by a part of the parent.
  // A transform moves only the layer: `left` would start a layout of all notes on each frame.
  if (isVisible) line.style.transform = `translateX(${fraction * 100}%)`;
}
