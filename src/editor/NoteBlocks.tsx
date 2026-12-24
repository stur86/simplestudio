// The notes of one track as blocks, for the roll and for the strip.
//
// The blocks have no handlers: the roll finds the pressed note from `data-note-key`.
// Thus all properties of a block are plain values, and `memo` can skip each block
// that did not change.

import { memo, useMemo } from "react";
import type { JSX } from "react";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import type { NoteRef } from "./edits.ts";
import type { BarRange } from "./geometry.ts";
import { pitchName } from "./labels.ts";
import { cssVariables, isInRange, notesOfTrack, spanPercent, trackLook } from "./trackView.ts";

/** Properties of `NoteBlocks`. */
export interface NoteBlocksProps {
  song: Song;
  /** The notes of one track. Notes outside the range are not shown. */
  notes: readonly FlatNote[];
  range: BarRange;
  /** Pitch of the top row. */
  topPitch: number;
  /** Height of one row, in `rowUnit`. */
  rowHeight: number;
  rowUnit: "px" | "%";
  /** All copies of these notes show as selected. */
  selection?: readonly NoteRef[];
  /** Keys of the notes that would be replaced. */
  markedNoteKeys?: ReadonlySet<string>;
  /** Show a part at the right end that changes the length. */
  canResize?: boolean;
  /** Hide the notes from assistive technology. */
  isDecorative?: boolean;
  /** Give the notes no key, so that a press does not find them. */
  isGhost?: boolean;
}

/** Show the notes that are in the range. */
export const NoteBlocks = memo(function NoteBlocks(props: NoteBlocksProps): JSX.Element {
  const { song, notes, range, topPitch, rowHeight, rowUnit, selection, markedNoteKeys } = props;
  const { canResize = false, isDecorative = false, isGhost = false } = props;
  const selectedIds = useMemo(() => new Set(selection?.map(({ noteId }) => noteId)), [selection]);

  return (
    <>
      {notes
        .filter(({ start, length }) => isInRange(start, length, range, song))
        .map((note) => {
          const { left, width } = spanPercent(note.start, note.length, range, song);
          return (
            <NoteBlock
              key={note.key}
              noteKey={isGhost ? null : note.key}
              x={`${left}%`}
              width={`${width}%`}
              y={`${(topPitch - note.pitch) * rowHeight}${rowUnit}`}
              label={isDecorative ? null : noteLabel(note, song)}
              isSelected={selectedIds.has(note.noteId)}
              isMarked={markedNoteKeys?.has(note.key) ?? false}
              canResize={canResize}
            />
          );
        })}
    </>
  );
});

/** Properties of `NoteBlock`: only plain values, so that `memo` can compare them. */
interface NoteBlockProps {
  /** Null for a ghost note. */
  noteKey: string | null;
  x: string;
  width: string;
  y: string;
  /** Null hides the note from assistive technology. */
  label: string | null;
  isSelected: boolean;
  isMarked: boolean;
  canResize: boolean;
}

/** Show one note. */
const NoteBlock = memo(function NoteBlock(props: NoteBlockProps): JSX.Element {
  const { noteKey, x, width, y, label, isSelected, isMarked, canResize } = props;
  const classes = ["ss-note"];
  if (noteKey === null) classes.push("is-ghost");
  if (isSelected) classes.push("is-selected");
  if (isMarked) classes.push("is-marked");
  const accessibility =
    label === null ? { "aria-hidden": true } : { role: "img", "aria-label": label };

  return (
    <div
      {...accessibility}
      className={classes.join(" ")}
      data-note-key={noteKey ?? undefined}
      data-selected={isSelected ? "true" : undefined}
      style={cssVariables({ "--ss-x": x, "--ss-w": width, "--ss-y": y })}
    >
      {canResize && <span className="ss-note-resize" data-resize="" />}
    </div>
  );
});

/** Properties of `GhostNotes`. */
export interface GhostNotesProps {
  song: Song;
  trackId: string;
  range: BarRange;
  topPitch: number;
  /** Pixels. */
  rowHeight: number;
}

/**
 * Show the notes of another track as a background. They have no key, so a press on
 * one is a press on the surface.
 */
export const GhostNotes = memo(function GhostNotes(props: GhostNotesProps): JSX.Element {
  const { song, trackId, range, topPitch, rowHeight } = props;
  const { color } = trackLook(song, trackId);
  const notes = useMemo(() => notesOfTrack(song, trackId), [song, trackId]);

  return (
    <div className="ss-ghost-notes" aria-hidden style={cssVariables({ "--ss-category": color })}>
      <NoteBlocks
        song={song}
        notes={notes}
        range={range}
        topPitch={topPitch}
        rowHeight={rowHeight}
        rowUnit="px"
        isDecorative
        isGhost
      />
    </div>
  );
});

/** Name a note for assistive technology, for example "C4, bar 2". */
function noteLabel(note: FlatNote, song: Song): string {
  const track = song.tracks.find(({ id }) => id === note.trackId);
  return `${pitchName(song, track, note.pitch)}, bar ${Math.floor(note.start / barTicks(song)) + 1}`;
}
