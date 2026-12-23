// The whole song as a strip, and the choice of the bars that the views show.

import { memo, useEffect, useRef, useState } from "react";
import type { CSSProperties, JSX, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react";
import type { Section, Song, Track } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { SECTION_COLORS, trackColor } from "./colors.ts";
import { clampRange, pageRange, tickToFraction, zoomIn, zoomOut } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";

/** Properties of `SongMap`. */
export interface SongMapProps {
  song: Song;
  /** The visible bars. The parent owns this. */
  range: BarRange;
  onRange: (range: BarRange) => void;
  playhead?: ReactNode;
}

/** Give CSS variables the type that React wants for `style`. */
function cssVariables(variables: Record<`--ss-${string}`, string | number>): CSSProperties {
  return variables as CSSProperties;
}

/** Give the CSS variables that put a span of ticks in its place in the whole song. */
function spanVariables(song: Song, start: number, length: number) {
  const wholeSong = { from: 0, to: song.bars };
  const left = tickToFraction(start, wholeSong, barTicks(song));
  const right = tickToFraction(start + length, wholeSong, barTicks(song));
  return { "--ss-x": `${left * 100}%`, "--ss-w": `${(right - left) * 100}%` };
}

/** Give the CSS variables that put a range of bars in its place in the whole song. */
function rangeVariables(song: Song, { from, to }: BarRange) {
  return spanVariables(song, from * barTicks(song), (to - from) * barTicks(song));
}

/** Tell if two ranges show the same bars. */
function isSameRange(a: BarRange, b: BarRange): boolean {
  return a.from === b.from && a.to === b.to;
}

/** Name the bars of a range, counted from 1. */
function rangeText({ from, to }: BarRange): string {
  return to - from === 1 ? `Bar ${from + 1}` : `Bars ${from + 1} to ${to}`;
}

/** Make a function that gives the height of a pitch in a lane: 0 is lowest, 1 highest. */
function pitchScale(notes: readonly FlatNote[]): (pitch: number) => number {
  let low = Infinity;
  let high = -Infinity;
  for (const { pitch } of notes) {
    low = Math.min(low, pitch);
    high = Math.max(high, pitch);
  }
  // With only one pitch there is no scale, so the notes go in the middle.
  return (pitch) => (high === low ? 0.5 : (pitch - low) / (high - low));
}

/** Show the copies of one section on one track as blocks. */
function SectionBlocks({ song, section }: { song: Song; section: Section }): JSX.Element {
  const copies = song.placements.filter(({ sectionId }) => sectionId === section.id);
  return (
    <>
      {copies.map(({ id, bar }) => (
        <div
          key={id}
          className="ss-song-map-section"
          style={cssVariables({
            ...rangeVariables(song, { from: bar, to: bar + section.bars }),
            "--ss-section": SECTION_COLORS[section.color] ?? "currentColor",
          })}
        />
      ))}
    </>
  );
}

/** Show the sections and notes of one track. */
function TrackLane({ song, track }: { song: Song; track: Track }): JSX.Element {
  const sections = song.sections.filter(({ parts }) =>
    parts.some(({ trackId }) => trackId === track.id),
  );
  const notes = flattenSong(song).filter(({ trackId }) => trackId === track.id);
  const heightOf = pitchScale(notes);

  return (
    <div className="ss-song-map-lane" style={cssVariables({ "--ss-category": trackColor(song, track) })}>
      {sections.map((section) => (
        <SectionBlocks key={section.id} song={song} section={section} />
      ))}
      {notes.map(({ key, pitch, start, length }) => (
        <div
          key={key}
          className="ss-song-map-note"
          style={cssVariables({
            ...spanVariables(song, start, length),
            "--ss-pitch": heightOf(pitch),
          })}
        />
      ))}
    </div>
  );
}

/**
 * Show one lane for each track. Memoized, because a song can have thousands of
 * notes, and the playhead and drags render the map again many times.
 */
const TrackLanes = memo(function TrackLanes({ song }: { song: Song }): JSX.Element {
  return (
    // The notes have no text; the buttons are the way in for assistive technology.
    <div className="ss-song-map-lanes" aria-hidden="true">
      {song.tracks.map((track) => (
        <TrackLane key={track.id} song={song} track={track} />
      ))}
    </div>
  );
});

/** Give the bar at a horizontal position on the screen, limited to the song. */
function barAt(strip: Element, clientX: number, bars: number): number {
  const { left, width } = strip.getBoundingClientRect();
  // A strip without a layout has no width to divide by.
  const fraction = width > 0 ? (clientX - left) / width : 0;
  return Math.min(bars - 1, Math.max(0, Math.floor(fraction * bars)));
}

/** A drag in progress. The bars are the ones under the pointer. */
interface BarDrag {
  pointerId: number;
  startBar: number;
  currentBar: number;
}

/** Give the bars that a drag chooses. It can go in both directions. */
function draggedRange({ startBar, currentBar }: BarDrag): BarRange {
  return { from: Math.min(startBar, currentBar), to: Math.max(startBar, currentBar) + 1 };
}

/** Let the user drag over the strip to choose bars. Reports them once, on release. */
function useBarDrag(
  stripRef: RefObject<HTMLDivElement | null>,
  bars: number,
  onRange: (range: BarRange) => void,
) {
  // The ref is for the listeners, which can run before the next render. The state
  // is for the screen.
  const dragRef = useRef<BarDrag | null>(null);
  const [drag, setDrag] = useState<BarDrag | null>(null);

  // The window listeners stay for the life of the component, but must use the
  // properties of the last render.
  const latest = useRef({ bars, onRange });
  useEffect(() => {
    latest.current = { bars, onRange };
  }, [bars, onRange]);

  /** Keep the drag for the listeners and show it. */
  function updateDrag(next: BarDrag | null): void {
    dragRef.current = next;
    setDrag(next);
  }

  useEffect(() => {
    /** Give the drag of this pointer, moved to where the pointer is now. */
    function movedDrag(event: PointerEvent): BarDrag | null {
      const current = dragRef.current;
      if (!current || !stripRef.current || current.pointerId !== event.pointerId) return null;
      const currentBar = barAt(stripRef.current, event.clientX, latest.current.bars);
      return { ...current, currentBar };
    }

    function handleMove(event: PointerEvent): void {
      const moved = movedDrag(event);
      if (moved) updateDrag(moved);
    }

    function handleUp(event: PointerEvent): void {
      const moved = movedDrag(event);
      if (!moved) return;
      updateDrag(null);
      // The song can become shorter during the drag.
      latest.current.onRange(clampRange(draggedRange(moved), latest.current.bars));
    }

    function handleCancel(event: PointerEvent): void {
      if (dragRef.current?.pointerId === event.pointerId) updateDrag(null);
    }

    // On `window`, because the pointer can leave the strip during a drag.
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };
    // The listeners use only refs, so the functions of the first render stay correct.
  }, []);

  /** Start a drag, if no other pointer drags already. */
  function handleDown(event: ReactPointerEvent): void {
    if (event.button !== 0 || !stripRef.current) return;
    if (dragRef.current && dragRef.current.pointerId !== event.pointerId) return;
    const bar = barAt(stripRef.current, event.clientX, bars);
    updateDrag({ pointerId: event.pointerId, startBar: bar, currentBar: bar });
  }

  return { dragged: drag && draggedRange(drag), handleDown };
}

/** Show the buttons that change the visible bars, and the text that names them. */
function RangeControls({ song, range, onRange }: Omit<SongMapProps, "playhead">): JSX.Element {
  const targets: [label: string, target: BarRange][] = [
    ["Whole song", { from: 0, to: song.bars }],
    ["Zoom out", zoomOut(range, song.bars)],
    ["Zoom in", zoomIn(range, song.bars)],
    ["Earlier", pageRange(range, song.bars, -1)],
    ["Later", pageRange(range, song.bars, 1)],
  ];

  return (
    <div className="ss-song-map-controls">
      {targets.map(([label, target]) => (
        <button
          key={label}
          type="button"
          className="ss-button"
          disabled={isSameRange(target, range)}
          onClick={() => onRange(target)}
        >
          {label}
        </button>
      ))}
      <span className="ss-song-map-range">{rangeText(range)}</span>
    </div>
  );
}

/** Show the whole song. The user drags over it, or uses buttons, to choose bars. */
export function SongMap(props: SongMapProps): JSX.Element {
  const { song, range, onRange, playhead } = props;
  const stripRef = useRef<HTMLDivElement>(null);
  const { dragged, handleDown } = useBarDrag(stripRef, song.bars, onRange);

  return (
    <div className="ss-song-map">
      <RangeControls song={song} range={range} onRange={onRange} />
      <div
        ref={stripRef}
        className="ss-song-map-strip"
        data-testid="song-map"
        onPointerDown={handleDown}
      >
        <TrackLanes song={song} />
        <div
          className={dragged ? "ss-song-map-marker is-dragging" : "ss-song-map-marker"}
          style={cssVariables(rangeVariables(song, dragged ?? range))}
        />
        {playhead}
      </div>
    </div>
  );
}
