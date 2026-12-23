// The numbers of the visible bars, above the tracks.

import type { JSX } from "react";
import type { BarRange } from "./geometry.ts";
import { cssVariables } from "./trackView.ts";

/** With more bars than this, the numbers would touch. */
const MAX_NUMBERS = 16;

/** Properties of `BarRuler`. */
export interface BarRulerProps {
  /** The visible bars. */
  range: BarRange;
}

/** Show the bar numbers. In a wide range only each second or fourth bar has one. */
export function BarRuler({ range }: BarRulerProps): JSX.Element {
  const { from, to } = range;
  const step = numberStep(to - from);
  // Multiples of the step, so that the numbers do not jump when the range moves.
  const first = Math.ceil(from / step) * step;
  const bars = Array.from({ length: Math.ceil((to - first) / step) }, (_, i) => first + i * step);

  return (
    <div className="ss-bar-ruler" aria-hidden>
      {bars.map((bar) => (
        <span
          key={bar}
          className="ss-bar-ruler-number"
          style={cssVariables({ "--ss-x": `${((bar - from) / (to - from)) * 100}%` })}
        >
          {bar + 1}
        </span>
      ))}
    </div>
  );
}

/** Give the distance between two numbers in bars: 1, 2, 4 ... */
function numberStep(bars: number): number {
  let step = 1;
  while (bars / step > MAX_NUMBERS) step *= 2;
  return step;
}
