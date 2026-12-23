// An editable roll of the notes of one track.

import { useCallback, useMemo, useRef } from "react";
import type { JSX, ReactNode } from "react";
import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import type { NoteRef, RollArea } from "./edits.ts";
import { GRIDS, rollPitches } from "./geometry.ts";
import type { BarRange, GridId } from "./geometry.ts";
import { KeyColumn } from "./KeyColumn.tsx";
import { GhostNotes, NoteBlocks } from "./NoteBlocks.tsx";
import { SectionFrames } from "./SectionFrames.tsx";
import { cssVariables, examplePitch, notesOfTrack, spanPercent, trackLook } from "./trackView.ts";
import { useLatest } from "./useLatest.ts";
import { useRollDrag } from "./useRollDrag.ts";
import { useRollKeys } from "./useRollKeys.ts";
import { useRollScroll } from "./useRollScroll.ts";

/** What a press on an empty place does: make a note, or begin an area. */
export type Tool = "draw" | "select";

/** A frame of a section that is not placed yet. */
export interface FramePreview {
  sectionId: string;
  /** First bar, from 0. */
  bar: number;
  /** The placement that is being moved. */
  ignorePlacementId?: string;
}

/** Properties of `PianoRoll`. */
export interface PianoRollProps {
  song: Song;
  trackId: string;
  /** The visible bars. */
  range: BarRange;
  grid: GridId;
  tool: Tool;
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
  onFrameClick?: (placementId: string) => void;
  /** Tracks to show faintly behind the notes. */
  ghostTrackIds?: readonly string[];
  /** Keys of `FlatNote`s that an open operation would replace. */
  markedNoteKeys?: ReadonlySet<string>;
  preview?: FramePreview | null;
  /** Shown inside the note surface. */
  playhead?: ReactNode;
  /** Makes ids for notes and gestures. */
  newId: () => string;
  /** Show only. Default false. */
  readOnly?: boolean;
}

/** Show the notes of one track and let the user edit them. The parent owns the song. */
export function PianoRoll(props: PianoRollProps): JSX.Element {
  const { song, trackId, range, rowHeight, selection, markedNoteKeys, preview } = props;
  const { onPreviewNote, onFrameClick, ghostTrackIds = [], playhead, readOnly = false } = props;

  // These keep their identity while the song does, so that the memoized parts can
  // skip a render that only moves the playhead.
  const notes = useMemo(() => notesOfTrack(song, trackId), [song, trackId]);
  const neededPitches = useMemo(() => rollPitches(notes), [notes]);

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

  const { name, color } = trackLook(song, trackId);
  const rollStyle = cssVariables({
    "--ss-category": color,
    "--ss-row-height": `${rowHeight}px`,
    "--ss-rows": high - low + 1,
  });
  // The style sheet draws the lines and the rows of the grid from these numbers.
  const surfaceStyle = cssVariables({
    "--ss-bars": range.to - range.from,
    "--ss-beats": song.beatsPerBar,
    "--ss-steps": barTicks(song) / GRIDS[props.grid],
    "--ss-top-step": high % 12,
  });

  return (
    <div
      ref={scroller}
      className={readOnly ? "ss-roll is-read-only" : `ss-roll is-${props.tool}`}
      role="group"
      aria-label={`Piano roll: ${name}`}
      tabIndex={0}
      style={rollStyle}
      onKeyDown={handleKeyDown}
    >
      <KeyColumn low={low} high={high} onPress={previewKey} />
      <div
        ref={surface}
        className="ss-roll-surface"
        data-testid="roll-surface"
        style={surfaceStyle}
        onPointerDown={drag.handlePointerDown}
        // The right button deletes notes, so the menu of the browser would be in the way.
        onContextMenu={(event) => event.preventDefault()}
      >
        <SectionFrames
          song={song}
          trackId={trackId}
          range={range}
          preview={preview}
          onFrameClick={onFrameClick}
        />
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
          canResize={!readOnly}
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
