// The form that puts a copy of a section at a bar, or moves one there.

import { useEffect, useState } from "react";
import type { JSX } from "react";
import type { SongCommand } from "../song/commands.ts";
import type { Placement, Section, Song } from "../song/model.ts";
import { checkPlacement, nextFreeBar } from "../song/query.ts";
import type { PlacementCheck } from "../song/query.ts";
import { BarField, parseBarNumber } from "./BarField.tsx";
import type { FramePreview } from "./PianoRoll.tsx";
import { useLatest } from "./useLatest.ts";

/** What the form does: add a copy, or move the selected one. */
export type PlaceMode = "copy" | "move";

/** Texts for the reasons why a section cannot be at a bar. */
const PROBLEM_TEXTS: Record<NonNullable<PlacementCheck["problem"]>, string> = {
  overlap: "There is already a section here",
  "outside-song": "This does not fit in the song",
};

/** Names of the confirm button. `replace` is for when notes are covered. */
const CONFIRM_TEXTS: Record<PlaceMode, { place: string; replace: string }> = {
  copy: { place: "Place", replace: "Replace and place" },
  move: { place: "Move here", replace: "Replace and move" },
};

/** Properties of `PlaceSectionForm`. */
export interface PlaceSectionFormProps {
  song: Song;
  section: Section;
  /** The selected placement: the one to copy or to move. */
  placement: Placement;
  mode: PlaceMode;
  /** True if the section cannot change. The form then cannot confirm. */
  isLocked: boolean;
  onCommand: (command: SongCommand) => void;
  onPreview: (preview: FramePreview | null) => void;
  onSelectPlacement: (placementId: string | null) => void;
  onClose: () => void;
  newId: () => string;
}

/** Let the user select a bar, and show what the section would meet there. */
export function PlaceSectionForm(props: PlaceSectionFormProps): JSX.Element {
  const { song, section, placement, mode, isLocked } = props;
  const { onCommand, onPreview, onSelectPlacement, onClose, newId } = props;
  const [barText, setBarText] = useState(() =>
    String(proposeBar(song, section, placement, mode) + 1),
  );
  const bar = parseBarNumber(barText) - 1;
  const movingId = mode === "move" ? placement.id : undefined;
  const { problem, covered } = checkPlacement(song, section.id, bar, movingId);
  usePlacePreview(section.id, bar, movingId, onPreview);

  /** Send the command, and select a new copy. A moved one is already selected. */
  function confirm(): void {
    const replace = covered.length > 0 ? { replace: true } : {};
    if (mode === "move") {
      onCommand({ type: "movePlacement", placementId: placement.id, bar, ...replace });
    } else {
      const placementId = newId();
      onCommand({ type: "placeSection", placementId, sectionId: section.id, bar, ...replace });
      onSelectPlacement(placementId);
    }
    onClose();
  }

  const texts = CONFIRM_TEXTS[mode];
  return (
    <div
      className="ss-section-panel-form"
      role="group"
      aria-label={mode === "move" ? "Move this copy" : "New copy"}
    >
      <BarField label="At bar" text={barText} bars={song.bars} onChange={setBarText} />
      {problem && <p className="ss-section-panel-reason">{PROBLEM_TEXTS[problem]}</p>}
      {covered.length > 0 && (
        <p className="ss-section-panel-warning">{replaceWarning(covered.length)}</p>
      )}
      <div className="ss-section-panel-actions">
        <button
          type="button"
          className="ss-button"
          disabled={isLocked || problem !== null}
          onClick={confirm}
        >
          {covered.length > 0 ? texts.replace : texts.place}
        </button>
        <button type="button" className="ss-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** Tell how many notes the section would remove. */
function replaceWarning(noteCount: number): string {
  return noteCount === 1 ? "This replaces 1 note" : `This replaces ${noteCount} notes`;
}

/** Give the bar that the form shows first. */
function proposeBar(song: Song, section: Section, placement: Placement, mode: PlaceMode): number {
  if (mode === "move") return placement.bar;
  const freeBar =
    nextFreeBar(song, section.id, placement.bar + section.bars) ?? nextFreeBar(song, section.id, 0);
  // In a full song, the present bar lets the form tell why there is no place.
  return freeBar ?? placement.bar;
}

/** Report the frame at each bar number, and null when the form goes away for any reason. */
function usePlacePreview(
  sectionId: string,
  bar: number,
  movingId: string | undefined,
  onPreview: (preview: FramePreview | null) => void,
): void {
  // The parent can give a new function on each render. That is not a new preview.
  const latestOnPreview = useLatest(onPreview);

  useEffect(() => {
    // An incomplete number has no frame.
    if (Number.isNaN(bar)) latestOnPreview.current(null);
    else if (movingId === undefined) latestOnPreview.current({ sectionId, bar });
    else latestOnPreview.current({ sectionId, bar, ignorePlacementId: movingId });
  }, [sectionId, bar, movingId, latestOnPreview]);

  // A separate effect, so that the frame does not go away between two bar numbers.
  useEffect(() => () => latestOnPreview.current(null), [latestOnPreview]);
}
