// A small picture of one track, without edits.

import { useMemo } from "react";
import type { JSX, ReactNode } from "react";
import type { Song } from "../song/model.ts";
import type { BarRange } from "./geometry.ts";
import { NoteBlocks } from "./NoteBlocks.tsx";
import type { FramePreview } from "./PianoRoll.tsx";
import { SectionFrames } from "./SectionFrames.tsx";
import { cssVariables, notesOfTrack, trackLook } from "./trackView.ts";
import type { PitchWindow } from "./trackView.ts";

/** A strip shows at least an octave, so that a track with one pitch has thin notes. */
const MIN_ROWS = 12;

/** Properties of `TrackStrip`. */
export interface TrackStripProps {
  song: Song;
  trackId: string;
  /** The visible bars. */
  range: BarRange;
  onFrameClick?: (placementId: string) => void;
  preview?: FramePreview | null;
  /** Keys of `FlatNote`s that an open operation would replace. */
  markedNoteKeys?: ReadonlySet<string>;
  playhead?: ReactNode;
}

/** Show the notes and section frames of one track, fitted to its pitches. */
export function TrackStrip(props: TrackStripProps): JSX.Element {
  const { song, trackId, range, onFrameClick, preview, markedNoteKeys, playhead } = props;
  // It keeps its identity while the song does, so that a moving playhead does not
  // render the notes again.
  const notes = useMemo(() => notesOfTrack(song, trackId), [song, trackId]);
  const { low, high } = useMemo(() => fittedPitches(notes), [notes]);
  // The style sheet sets the height of the strip, so the rows are parts of it.
  const rowHeight = 100 / (high - low + 1);

  const { name, color } = trackLook(song, trackId);
  const style = cssVariables({
    "--ss-category": color,
    "--ss-row-height": `${rowHeight}%`,
    "--ss-bars": range.to - range.from,
    "--ss-beats": song.beatsPerBar,
  });

  return (
    <div className="ss-track-strip" role="group" aria-label={`Track strip: ${name}`} style={style}>
      <SectionFrames
        song={song}
        trackId={trackId}
        range={range}
        preview={preview}
        onFrameClick={onFrameClick}
      />
      <NoteBlocks
        song={song}
        notes={notes}
        range={range}
        topPitch={high}
        rowHeight={rowHeight}
        rowUnit="%"
        markedNoteKeys={markedNoteKeys}
        isDecorative
      />
      {playhead}
    </div>
  );
}

/** Give the rows from the lowest to the highest note, with more around them if they are few. */
function fittedPitches(notes: readonly { pitch: number }[]): PitchWindow {
  if (notes.length === 0) return { low: 0, high: MIN_ROWS - 1 };
  const pitches = notes.map(({ pitch }) => pitch);
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);
  const missingRows = Math.max(0, MIN_ROWS - (high - low + 1));
  const rowsBelow = Math.floor(missingRows / 2);
  return { low: low - rowsBelow, high: high + missingRows - rowsBelow };
}
