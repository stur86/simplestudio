// The beats, counted above the grids of the book.

import type { JSX } from "react";
import type { BarRange } from "../editor/geometry.ts";
import { cssVariables } from "../editor/trackView.ts";
import type { Song } from "../song/model.ts";

/** Show the number of each bar, and count its beats. */
export function BeatHeader(props: { song: Song; range: BarRange }): JSX.Element {
  const { song, range } = props;
  const bars = Array.from({ length: range.to - range.from }, (_, index) => range.from + index);
  const beats = Array.from({ length: song.beatsPerBar }, (_, index) => index + 1);
  return (
    <div
      className="ss-book-beats"
      style={cssVariables({ "--ss-count": bars.length * beats.length })}
    >
      {bars.flatMap((bar) =>
        beats.map((beat) => (
          <span key={`${bar}/${beat}`} className={beat === 1 ? "ss-book-beat is-first" : "ss-book-beat"}>
            {beat === 1 && <span className="ss-book-bar">Bar {bar + 1}</span>}
            {beat}
          </span>
        )),
      )}
    </div>
  );
}
