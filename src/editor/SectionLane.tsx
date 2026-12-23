// The thin lane above the notes of a track. The user makes, moves and copies sections in
// it with the mouse.

import { useRef } from "react";
import type { JSX, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Session } from "../session/session.ts";
import type { Placement, Section, Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { SECTION_COLORS } from "./colors.ts";
import type { BarRange } from "./geometry.ts";
import { placementLabel } from "./labels.ts";
import type { SectionDrop } from "./sectionDrag.ts";
import { cssVariables, isInRange, spanPercent, trackLook } from "./trackView.ts";
import { useSectionDrag } from "./useSectionDrag.ts";

/** Properties of `SectionLane`. */
export interface SectionLaneProps {
  session: Session;
  song: Song;
  trackId: string;
  /** The visible bars. */
  range: BarRange;
  /** The selected copy of a section, on this or another track. */
  selectedId: string | null;
  /** The present drag in any lane, so that the dragged section can look different. */
  drop: SectionDrop | null;
  /** Called for each step of a drag in this lane, and with null at its end. */
  onDrop: (drop: SectionDrop | null) => void;
  /** Open the menu for the selected section, at a place in pixels of the window. */
  onMenu: (position: { x: number; y: number }) => void;
}

/** Show the sections of one track and let the user drag them. */
export function SectionLane(props: SectionLaneProps): JSX.Element {
  const { session, song, trackId, range, selectedId, drop, onMenu } = props;
  const lane = useRef<HTMLDivElement>(null);
  const drag = useSectionDrag(props, lane);

  /** Select a copy of a section, together with this track. */
  function select(placementId: string): void {
    session.selectTrack(trackId);
    session.selectPlacement(placementId);
  }

  /** Select a pressed section, and prepare a drag. */
  function handlePointerDown(event: ReactPointerEvent): void {
    const button = (event.target as Element).closest("[data-placement-id]");
    const placementId = button?.getAttribute("data-placement-id") ?? null;
    // First the press: it must know if another pointer already has the lane.
    const isAccepted = drag.handlePointerDown(event, placementId);
    if (isAccepted && placementId !== null) select(placementId);
  }

  /** Select a section and open its menu. */
  function handleContextMenu(
    event: ReactMouseEvent<HTMLButtonElement>,
    placementId: string,
  ): void {
    if (drag.isDragging()) return;
    // A long touch, or Ctrl and a click on a Mac, is also a press. The menu takes it.
    drag.cancel();
    // Read before the selection, because that can move the section.
    const position = menuPosition(event);
    select(placementId);
    onMenu(position);
  }

  /** Show one copy of a section, if it is on this track and in the visible bars. */
  function renderPlacement(placement: Placement): JSX.Element | null {
    const section = song.sections.find(({ id }) => id === placement.sectionId);
    if (!section?.parts.some((part) => part.trackId === trackId)) return null;
    const ticks = barTicks(song);
    if (!isInRange(placement.bar * ticks, section.bars * ticks, range, song)) return null;
    const isMoving = drop?.mode === "move" && drop.placementId === placement.id;
    const copyText = copyNumber(song, placement);
    return (
      <button
        key={placement.id}
        type="button"
        className={isMoving ? "ss-lane-section is-moving" : "ss-lane-section"}
        style={sectionStyle(song, section, placement.bar, range)}
        data-placement-id={placement.id}
        aria-label={placementLabel(song, placement)}
        aria-pressed={placement.id === selectedId}
        onClick={(event) => {
          // Only a click by a key, which has no count. The pointer selects at the press,
          // and its click after a drag must not take the selection from the new copy.
          if (event.detail === 0) select(placement.id);
        }}
        onDoubleClick={() =>
          session.setRange({ from: placement.bar, to: placement.bar + section.bars })
        }
        onContextMenu={(event) => handleContextMenu(event, placement.id)}
      >
        <span className="ss-lane-section-text">
          <span className="ss-lane-section-name">{section.name}</span>
          {copyText && <span className="ss-lane-section-copy">{copyText}</span>}
        </span>
      </button>
    );
  }

  return (
    <div
      ref={lane}
      className="ss-section-lane"
      role="group"
      aria-label={`Sections of ${trackLook(song, trackId).name}`}
      data-testid="section-lane"
      onPointerDown={handlePointerDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {song.placements.map(renderPlacement)}
    </div>
  );
}

/** Tell which copy a placement is, for example "1 of 3"; null for the only one. */
function copyNumber(song: Song, placement: Placement): string | null {
  const copies = song.placements.filter(({ sectionId }) => sectionId === placement.sectionId);
  if (copies.length < 2) return null;
  // The song keeps its placements in bar order, so the index is the number of the copy.
  return `${copies.findIndex(({ id }) => id === placement.id) + 1} of ${copies.length}`;
}

/** Give the place for a menu: the pointer, or the corner of the section for a key. */
function menuPosition(event: ReactMouseEvent<HTMLButtonElement>): { x: number; y: number } {
  const { clientX, clientY, currentTarget } = event;
  // Browsers mark an event without a pointer in different ways: an id of -1, or 0,0.
  const { pointerId } = event.nativeEvent as Partial<PointerEvent>;
  const hasPointer = pointerId !== -1 && (clientX !== 0 || clientY !== 0);
  if (hasPointer) return { x: clientX, y: clientY };
  const { left, bottom } = currentTarget.getBoundingClientRect();
  return { x: left, y: bottom };
}

/** Give the position and the colour of a section. */
function sectionStyle(song: Song, section: Section, bar: number, range: BarRange) {
  const ticks = barTicks(song);
  const { left, width } = spanPercent(bar * ticks, section.bars * ticks, range, song);
  // A section can begin before the visible bars. Its text must stay in view.
  const hiddenPercent = (Math.max(0, -left) / width) * 100;
  return cssVariables({
    "--ss-x": `${left}%`,
    "--ss-w": `${width}%`,
    "--ss-button-x": `${hiddenPercent}%`,
    "--ss-section": SECTION_COLORS[section.color] ?? "currentColor",
  });
}
