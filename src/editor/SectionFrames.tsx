// The frames that show where sections are on one track.

import { memo } from "react";
import type { JSX } from "react";
import type { Placement, Section, Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { SECTION_COLORS } from "./colors.ts";
import type { BarRange } from "./geometry.ts";
import { placementLabel } from "./labels.ts";
import type { FramePreview } from "./PianoRoll.tsx";
import { cssVariables, isInRange, spanPercent } from "./trackView.ts";

/** Properties of `SectionFrames`. */
export interface SectionFramesProps {
  song: Song;
  trackId: string;
  range: BarRange;
  preview?: FramePreview | null;
  onFrameClick?: (placementId: string) => void;
}

/** Show the placements on a track, and the frame that is not placed yet. */
export const SectionFrames = memo(function SectionFrames(props: SectionFramesProps): JSX.Element {
  const { song, trackId, range, preview, onFrameClick } = props;

  /** Find a section if it has a visible frame on this track at a bar. */
  function visibleSection(sectionId: string, bar: number): Section | null {
    const section = song.sections.find(({ id }) => id === sectionId);
    if (!section?.parts.some((part) => part.trackId === trackId)) return null;
    const ticks = barTicks(song);
    return isInRange(bar * ticks, section.bars * ticks, range, song) ? section : null;
  }

  /** Show one placement, with the button that selects it. */
  function renderPlacement(placement: Placement): JSX.Element | null {
    const section = visibleSection(placement.sectionId, placement.bar);
    if (!section) return null;
    const isMoving = placement.id === preview?.ignorePlacementId;
    return (
      <div
        key={placement.id}
        className={isMoving ? "ss-section-frame is-moving" : "ss-section-frame"}
        style={frameStyle(song, section, placement.bar, range)}
      >
        <button
          type="button"
          className="ss-section-button"
          aria-label={placementLabel(song, placement)}
          onClick={() => onFrameClick?.(placement.id)}
        >
          {section.name}
        </button>
      </div>
    );
  }

  const previewSection = preview ? visibleSection(preview.sectionId, preview.bar) : null;
  return (
    <>
      {song.placements.map(renderPlacement)}
      {preview && previewSection && (
        <div
          className="ss-section-frame is-preview"
          aria-hidden
          style={frameStyle(song, previewSection, preview.bar, range)}
        />
      )}
    </>
  );
});

/** Give the position and the colour of a frame. */
function frameStyle(song: Song, section: Section, bar: number, range: BarRange) {
  const ticks = barTicks(song);
  const { left, width } = spanPercent(bar * ticks, section.bars * ticks, range, song);
  // A frame can begin before the visible bars. Its button must stay in view.
  const hiddenPercent = (Math.max(0, -left) / width) * 100;
  return cssVariables({
    "--ss-x": `${left}%`,
    "--ss-w": `${width}%`,
    "--ss-button-x": `${hiddenPercent}%`,
    "--ss-section": SECTION_COLORS[section.color] ?? "currentColor",
  });
}
