// The bars that the views of the editor show.

import { useCallback, useState } from "react";
import { clampRange } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";

/** The bars that a new editor shows. */
const FIRST_RANGE: BarRange = { from: 0, to: 4 };

/** The visible bars, and the ways to change them. The functions keep their identity. */
export interface VisibleRange {
  /** Always inside the song. */
  range: BarRange;
  setRange: (range: BarRange) => void;
  /** Move the view, only as far as necessary, until these bars are in it. */
  reveal: (bars: BarRange) => void;
}

/**
 * Keep the visible bars.
 *
 * @param songBars - Length of the song in bars.
 */
export function useVisibleRange(songBars: number): VisibleRange {
  const [range, setRange] = useState(() => clampRange(FIRST_RANGE, songBars));

  const reveal = useCallback(
    (bars: BarRange) => {
      setRange((current) => rangeWith(current, limitToSong(bars, songBars)));
    },
    [songBars],
  );

  // The song can become shorter at any time, for example by an undo.
  const inSong = clampRange(range, songBars);
  if (inSong.from === range.from && inSong.to === range.to) return { range, setRange, reveal };
  setRange(inSong);
  return { range: inSong, setRange, reveal };
}

/** Cut off the bars that are not in the song. The result can be empty. */
function limitToSong({ from, to }: BarRange, songBars: number): BarRange {
  return { from: Math.max(0, from), to: Math.min(songBars, to) };
}

/** Move a range until it contains some bars. It becomes longer only if they do not fit. */
function rangeWith(range: BarRange, bars: BarRange): BarRange {
  const isEmpty = bars.from >= bars.to;
  if (isEmpty || (range.from <= bars.from && bars.to <= range.to)) return range;
  const length = Math.max(range.to - range.from, bars.to - bars.from);
  const from = bars.from < range.from ? bars.from : bars.to - length;
  return { from, to: from + length };
}
