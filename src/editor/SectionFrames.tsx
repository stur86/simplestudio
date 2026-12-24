// The tinted bars that show where sections are, behind the notes of one track.

import { memo } from "react";
import type { JSX } from "react";
import type { Placement, Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { SECTION_COLORS } from "./colors.ts";
import type { BarRange } from "./geometry.ts";
import { cssVariables, isInRange, spanPercent } from "./trackView.ts";

/** Properties of `SectionFrames`. */
export interface SectionFramesProps {
  song: Song;
  trackId: string;
  /** The visible bars. */
  range: BarRange;
}

/** Show the copies of sections on a track. The lane above the track has their names. */
export const SectionFrames = memo(function SectionFrames(props: SectionFramesProps): JSX.Element {
  const { song, trackId, range } = props;

  /** Show one copy, if it is on this track and in the visible bars. */
  function renderPlacement({ id, sectionId, bar }: Placement): JSX.Element | null {
    const section = song.sections.find((candidate) => candidate.id === sectionId);
    if (!section?.parts.some((part) => part.trackId === trackId)) return null;
    const start = bar * barTicks(song);
    const length = section.bars * barTicks(song);
    if (!isInRange(start, length, range, song)) return null;

    const { left, width } = spanPercent(start, length, range, song);
    const style = cssVariables({
      "--ss-x": `${left}%`,
      "--ss-w": `${width}%`,
      "--ss-section": SECTION_COLORS[section.color] ?? "currentColor",
    });
    return <div key={id} className="ss-section-frame" aria-hidden style={style} />;
  }

  return <>{song.placements.map(renderPlacement)}</>;
});
