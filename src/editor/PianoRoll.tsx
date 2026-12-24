// An editable roll of the notes of one track.

import { useCallback, useMemo, useRef } from "react";
import type { JSX, ReactNode } from "react";
import { findScaleType } from "../music/scales.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song, TrackScale } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import type { NoteRef, RollArea } from "./edits.ts";
import { GRIDS, rollPitches } from "./geometry.ts";
import type { BarRange, GridId } from "./geometry.ts";
import { DrumColumn, KeyColumn } from "./KeyColumn.tsx";
import { pitchName } from "./labels.ts";
import { GhostNotes, NoteBlocks } from "./NoteBlocks.tsx";
import { SectionFrames } from "./SectionFrames.tsx";
import { cssVariables, drumRows, examplePitch, notesOfTrack, spanPercent, trackLook } from "./trackView.ts";
import { useLatest } from "./useLatest.ts";
import { useRollDrag } from "./useRollDrag.ts";
import { useRollKeys } from "./useRollKeys.ts";
import { useRollScroll } from "./useRollScroll.ts";

/** What a press on an empty place does: make a note, or begin an area. */
export type Tool = "draw" | "select";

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
  /** Called to let the user hear a pitch. */
  onPreviewNote?: (pitch: number) => void;
  /** Tracks to show faintly behind the notes. */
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
  const { onPreviewNote, ghostTrackIds = [], playhead, readOnly = false } = props;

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
  const scroller = useRollScroll({
    trackId,
    notes,
    emptyMiddle: examplePitch(song, trackId),
    topPitch: high,
    rowHeight,
  });

  const latestOnPreviewNote = useLatest(onPreviewNote);
  const previewKey = useCallback(
    (pitch: number) => latestOnPreviewNote.current?.(pitch),
    [latestOnPreviewNote],
  );

  const classes = ["ss-roll", readOnly ? "is-read-only" : `is-${props.tool}`];
  if (track?.rows) classes.push("is-drums");
  const { name, color } = trackLook(song, trackId);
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
      aria-label={`Piano roll: ${name}`}
      tabIndex={0}
      style={rollStyle}
      onKeyDown={handleKeyDown}
    >
      {track?.rows ? (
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
        style={surfaceStyle}
        onPointerDown={drag.handlePointerDown}
        // The right button deletes notes, so the menu of the browser would be in the way.
        onContextMenu={(event) => event.preventDefault()}
      >
        <SectionFrames song={song} trackId={trackId} range={range} />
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
          canResize={!readOnly && !track?.rows}
        />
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

/** With more visible bars than this, the beats have no lines. */
const MAX_BARS_WITH_BEATS = 48;

/** Give the lines in a bar. Lines that are too near to each other only make the roll grey. */
function gridLines({ song, range, grid }: PianoRollProps) {
  const visibleBars = range.to - range.from;
  const beats = visibleBars > MAX_BARS_WITH_BEATS ? 1 : song.beatsPerBar;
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
