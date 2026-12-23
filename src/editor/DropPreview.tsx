// The frame that shows what a drag of a section would do.

import type { JSX } from "react";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import type { BarRange } from "./geometry.ts";
import type { DropMode, SectionDrop } from "./sectionDrag.ts";
import { cssVariables, isInRange, spanPercent } from "./trackView.ts";

/** What a drag of an existing section does. */
const PLACE_LABELS: Record<Exclude<DropMode, "create">, string> = {
  move: "Move",
  link: "Linked copy",
  independent: "Independent copy",
};

/** Properties of `DropPreview`. */
export interface DropPreviewProps {
  drop: SectionDrop;
  song: Song;
  /** The track that has the frame over it. */
  trackId: string;
  range: BarRange;
  showLabel: boolean;
}

/** Say what a drop would do, for example "Linked copy: no space here". */
export function dropLabel(drop: SectionDrop): string {
  const action = drop.mode === "create"
    ? `New section, ${drop.bars === 1 ? "1 bar" : `${drop.bars} bars`}`
    : PLACE_LABELS[drop.mode];
  return drop.problem ? `${action}: no space here` : action;
}

/** Show the frame on one track; nothing if the drag does not touch the visible bars of it. */
export function DropPreview(props: DropPreviewProps): JSX.Element | null {
  const { drop, song, trackId, range, showLabel } = props;
  const ticks = barTicks(song);
  const start = drop.bar * ticks;
  const length = drop.bars * ticks;
  if (!drop.trackIds.includes(trackId) || !isInRange(start, length, range, song)) return null;

  const { left, width } = spanPercent(start, length, range, song);
  return (
    <div
      className={drop.problem ? "ss-drop-preview is-refused" : "ss-drop-preview"}
      style={cssVariables({ "--ss-x": `${left}%`, "--ss-w": `${width}%` })}
      aria-hidden
    >
      {showLabel && <span className="ss-drop-preview-label">{dropLabel(drop)}</span>}
    </div>
  );
}
