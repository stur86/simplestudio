// An editable roll of the notes of one track.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { JSX, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from "react";
import { findScaleType } from "../music/scales.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song, TrackScale } from "../song/model.ts";
import { barTicks, instrumentOf } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import type { NoteRef, RollArea } from "./edits.ts";
import { GRIDS, rollPitches } from "./geometry.ts";
import type { BarRange, GridId } from "./geometry.ts";
import { instrumentColor } from "./colors.ts";
import { TrackChordMarks } from "./ChordMarks.tsx";
import { DrumColumn, KeyColumn } from "./KeyColumn.tsx";
import { pitchName } from "./labels.ts";
import { GhostNotes, NoteBlocks } from "./NoteBlocks.tsx";
import { clampPoint, pointAt } from "./rollPoint.ts";
import { SectionFrames } from "./SectionFrames.tsx";
import { cssVariables, drumRows, examplePitch, isInRange, notesOfTrack, spanPercent, trackLook } from "./trackView.ts";
import type { PitchWindow } from "./trackView.ts";
import { useLatest } from "./useLatest.ts";
import { useRollDrag } from "./useRollDrag.ts";
import { useRollKeys } from "./useRollKeys.ts";
import { useRollScroll } from "./useRollScroll.ts";

/** What a press does: make a note, begin an area, or ask for the chords of a pitch. */
export type Tool = "draw" | "select" | "chords";

/** A pitch at a bar of a roll. */
export interface PitchPlace {
  pitch: number;
  bar: number;
}

/** The answers to the Chords tool. */
export interface PitchFinder {
  /** The pointer is on another place; null if it left the roll. */
  onHover: (place: PitchPlace | null) => void;
  /** The user clicked a place. `position` is in pixels of the window. */
  onPress: (place: PitchPlace, position: { x: number; y: number }) => void;
}

/** Properties of `PianoRoll`. */
export interface PianoRollProps {
  song: Song;
  trackId: string;
  /** The visible bars. */
  range: BarRange;
  grid: GridId;
  tool: Tool;
  /** The id of the `Chord` that the Draw tool adds. Default: a single note. Drum tracks ignore it. */
  chord?: string;
  /** Height of one pitch in pixels. */
  rowHeight: number;
  /** The selected notes. The parent owns this. */
  selection: readonly NoteRef[];
  onSelect: (refs: NoteRef[]) => void;
  /**
   * Called for each step of an edit, with the whole change since the gesture began.
   * An empty list means that the gesture has no effect now.
   */
  onEdit: (commands: SongCommand[], gesture: string) => void;
  /** For the Chords tool. Without it, and on drum tracks, that tool selects notes. */
  finder?: PitchFinder;
  /** Shown as notes that are not in the song yet. */
  previewNotes?: readonly FlatNote[];
  /** Called to let the user hear a pitch. */
  onPreviewNote?: (pitch: number) => void;
  /**
   * Shows the one row of a drum track as a line with this name. Its notes then have lengths, as
   * those of a melody.
   */
  lineName?: string;
  /** Tracks to show faintly behind the notes. The chords of a chord track also get marks. */
  ghostTrackIds?: readonly string[];
  /** Keys of `FlatNote`s that an open operation would replace. */
  markedNoteKeys?: ReadonlySet<string>;
  /** Shown inside the note surface. */
  playhead?: ReactNode;
  /** Makes ids for notes and gestures. */
  newId: () => string;
  /** Show only. Default false. */
  readOnly?: boolean;
}

/** Show the notes of one track and let the user edit them. The parent owns the song. */
export function PianoRoll(props: PianoRollProps): JSX.Element {
  const { song, trackId, range, rowHeight, selection, markedNoteKeys } = props;
  const { onPreviewNote, lineName, ghostTrackIds = [], playhead, previewNotes, readOnly = false } = props;

  // These keep their identity while the song does, so that the memoized parts can
  // skip a render that only moves the playhead.
  const notes = useMemo(() => notesOfTrack(song, trackId), [song, trackId]);
  const track = song.tracks.find(({ id }) => id === trackId);
  const neededPitches = useMemo(
    () => drumRows(song, trackId) ?? rollPitches(notes),
    [song, trackId, notes],
  );

  const surface = useRef<HTMLDivElement>(null);
  const drag = useRollDrag(props, surface, neededPitches);
  const handleKeyDown = useRollKeys(props, drag.isDragging);
  const { low, high } = drag.pitches;
  // The visible bars of a long song can be far from the middle of all its pitches.
  const visibleNotes = notes.filter(({ start, length }) => isInRange(start, length, range, song));
  const scroller = useRollScroll({
    trackId,
    notes: visibleNotes.length > 0 ? visibleNotes : notes,
    emptyMiddle: examplePitch(song, trackId),
    topPitch: high,
    rowHeight,
  });

  const latestOnPreviewNote = useLatest(onPreviewNote);
  const previewKey = useCallback(
    (pitch: number) => latestOnPreviewNote.current?.(pitch),
    [latestOnPreviewNote],
  );

  const finder = readOnly || track?.rows ? undefined : props.finder;
  const isFinding = props.tool === "chords" && finder !== undefined;
  const { hovered, ...findHandlers } = useFinder(props, isFinding, surface, drag.pitches);

  const toolClass = isFinding ? "is-chords" : props.tool === "draw" ? "is-draw" : "is-select";
  const classes = ["ss-roll", readOnly ? "is-read-only" : toolClass];
  if (track?.rows) classes.push("is-drums");
  if (lineName !== undefined) classes.push("is-line");
  const { name, color: ownColor } = trackLook(song, trackId);
  // A line is not a drum: it has the colour of its instrument.
  const [firstRow] = track?.rows ?? [];
  const color = lineName !== undefined && firstRow ? instrumentColor(instrumentOf(song, firstRow)) : ownColor;
  const rollStyle = cssVariables({
    "--ss-category": color,
    "--ss-row-height": `${rowHeight}px`,
    "--ss-rows": high - low + 1,
  });
  // The style sheet draws the lines and the rows of the grid from these numbers.
  const surfaceStyle = cssVariables({
    "--ss-bars": range.to - range.from,
    ...gridLines(props),
    "--ss-top-step": high % 12,
    ...(track?.scale && { "--ss-octave": scaleRows(track.scale) }),
  });

  return (
    <div
      ref={scroller}
      className={classes.join(" ")}
      role="group"
      aria-label={lineName ?? `Piano roll: ${name}`}
      tabIndex={0}
      style={rollStyle}
      onKeyDown={handleKeyDown}
    >
      {lineName !== undefined ? (
        <div className="ss-roll-keys ss-roll-line-name">{lineName}</div>
      ) : track?.rows ? (
        <DrumColumn
          names={track.rows.map((_, row) => pitchName(song, track, row))}
          onPress={previewKey}
        />
      ) : (
        <KeyColumn low={low} high={high} onPress={previewKey} />
      )}
      <div
        ref={surface}
        className="ss-roll-surface"
        data-testid="roll-surface"
        // A drag from another part of the page finds the pitches here.
        data-low-pitch={track?.rows ? undefined : low}
        data-high-pitch={track?.rows ? undefined : high}
        style={surfaceStyle}
        onPointerDown={drag.handlePointerDown}
        {...(isFinding && findHandlers)}
        // The right button deletes notes, so the menu of the browser would be in the way.
        onContextMenu={(event) => event.preventDefault()}
      >
        <SectionFrames song={song} trackId={trackId} range={range} />
        {song.tracks
          .filter(({ id, chords }) => chords && ghostTrackIds.includes(id))
          .map(({ id }) => (
            <TrackChordMarks
              key={id}
              song={song}
              trackId={id}
              range={range}
              pitches={drag.pitches}
              rowHeight={rowHeight}
            />
          ))}
        {ghostTrackIds
          .filter((id) => id !== trackId)
          .map((id) => (
            <GhostNotes
              key={id}
              song={song}
              trackId={id}
              range={range}
              topPitch={high}
              rowHeight={rowHeight}
            />
          ))}
        <NoteBlocks
          song={song}
          notes={notes}
          range={range}
          topPitch={high}
          rowHeight={rowHeight}
          rowUnit="px"
          selection={selection}
          markedNoteKeys={markedNoteKeys}
          // A hit has no length that can be heard.
          canResize={!readOnly && (!track?.rows || lineName !== undefined)}
        />
        {hovered && (
          <div
            className="ss-found-row"
            aria-hidden
            style={cssVariables({ "--ss-y": `${(high - hovered.pitch) * rowHeight}px` })}
          />
        )}
        {previewNotes && (
          <div className="ss-preview-notes" aria-hidden data-testid="preview-notes">
            <NoteBlocks
              song={song}
              notes={previewNotes}
              range={range}
              topPitch={high}
              rowHeight={rowHeight}
              rowUnit="px"
              isDecorative
              isGhost
            />
          </div>
        )}
        {drag.area && (
          <div
            className="ss-selection-area"
            aria-hidden
            style={areaStyle(drag.area, props, high)}
          />
        )}
        {playhead}
      </div>
    </div>
  );
}

/** Follow the pointer for the Chords tool, and report its places. */
function useFinder(
  { finder, range, song }: PianoRollProps,
  isFinding: boolean,
  surface: RefObject<HTMLElement | null>,
  pitches: PitchWindow,
) {
  const [place, setPlace] = useState<PitchPlace | null>(null);
  const hovered = isFinding ? place : null;
  const latestFinder = useLatest(finder);

  /** Find the place under the pointer. Null on the buttons of the frames. */
  function placeOf(event: ReactPointerEvent): PitchPlace | null {
    if (!surface.current || (event.target as Element).closest("button")) return null;
    const ticks = barTicks(song);
    const view = { range, barTicks: ticks, pitches };
    const { tick, pitch } = clampPoint(pointAt(surface.current, event, view), view);
    // The right edge belongs to the last bar.
    return { pitch, bar: Math.min(range.to - 1, Math.floor(tick / ticks)) };
  }

  const { pitch, bar } = hovered ?? {};
  useEffect(() => {
    if (pitch === undefined || bar === undefined) return;
    latestFinder.current?.onHover({ pitch, bar });
    return () => latestFinder.current?.onHover(null);
  }, [pitch, bar, latestFinder]);

  return {
    hovered,
    onPointerMove: (event: ReactPointerEvent) => {
      // With a button down, the user drags something over the roll.
      const next = event.buttons === 0 ? placeOf(event) : null;
      if (next?.pitch !== place?.pitch || next?.bar !== place?.bar) setPlace(next);
    },
    onPointerLeave: () => setPlace(null),
    onPointerDown: (event: ReactPointerEvent) => {
      const pressed = event.button === 0 ? placeOf(event) : null;
      if (pressed) finder?.onPress(pressed, { x: event.clientX, y: event.clientY });
    },
  };
}

/** Give the CSS picture of one octave, from B down to C, with the notes of a scale marked. */
function scaleRows({ root, type }: TrackScale): string {
  const steps = findScaleType(type)?.steps ?? [];
  const stops = Array.from({ length: 12 }, (_, row) => {
    const step = (11 - row - root + 12) % 12;
    const name = step === 0 ? "root" : steps.includes(step) ? "in" : "out";
    return `var(--scale-${name}) ${(row * 100) / 12}% ${((row + 1) * 100) / 12}%`;
  });
  return `linear-gradient(to bottom, ${stops.join(", ")})`;
}

/** With more visible bars than this, the grid steps have no lines. */
const MAX_BARS_WITH_STEPS = 16;

/** Give the lines in a bar. Lines that are too near to each other only make the roll grey. */
function gridLines({ song, range, grid }: PianoRollProps) {
  const visibleBars = range.to - range.from;
  const beats = song.beatsPerBar;
  const steps = visibleBars > MAX_BARS_WITH_STEPS ? beats : barTicks(song) / GRIDS[grid];
  return { "--ss-beats": beats, "--ss-steps": steps };
}

/** Give the position and the size of the selection area. */
function areaStyle(area: RollArea, props: PianoRollProps, topPitch: number) {
  const { song, range, rowHeight } = props;
  const { fromTick, toTick, lowPitch, highPitch } = area;
  const { left, width } = spanPercent(fromTick, toTick - fromTick, range, song);
  return cssVariables({
    "--ss-x": `${left}%`,
    "--ss-w": `${width}%`,
    "--ss-y": `${(topPitch - highPitch) * rowHeight}px`,
    "--ss-h": `${(highPitch - lowPitch + 1) * rowHeight}px`,
  });
}
