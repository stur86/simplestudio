// A small picture of one track, without edits.

import { useMemo } from "react";
import type { JSX, ReactNode } from "react";
import type { Song } from "../song/model.ts";
import type { BarRange } from "./geometry.ts";
import { NoteBlocks } from "./NoteBlocks.tsx";
import { SectionFrames } from "./SectionFrames.tsx";
import { cssVariables, drumRows, notesOfTrack, trackLook } from "./trackView.ts";
import type { PitchWindow } from "./trackView.ts";

/** A strip shows at least an octave, so that a track with one pitch has thin notes. */
const MIN_ROWS = 12;

const HIGHEST_PITCH = 127;

/** Properties of `TrackStrip`. */
export interface TrackStripProps {
  song: Song;
  trackId: string;
  /** The visible bars. */
  range: BarRange;
  /** Keys of `FlatNote`s that an open operation would replace. */
  markedNoteKeys?: ReadonlySet<string>;
  playhead?: ReactNode;
}

/** Show the notes and section frames of one track, fitted to its pitches. */
export function TrackStrip(props: TrackStripProps): JSX.Element {
  const { song, trackId, range, markedNoteKeys, playhead } = props;
  // It keeps its identity while the song does, so that a moving playhead does not
  // render the notes again.
  const notes = useMemo(() => notesOfTrack(song, trackId), [song, trackId]);
  const { low, high } = useMemo(
    () => drumRows(song, trackId) ?? fittedPitches(notes),
    [song, trackId, notes],
  );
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
      <SectionFrames song={song} trackId={trackId} range={range} />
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
export function fittedPitches(notes: readonly { pitch: number }[]): PitchWindow {
  if (notes.length === 0) return { low: 0, high: MIN_ROWS - 1 };
  const pitches = notes.map(({ pitch }) => pitch);
  const low = Math.min(...pitches);
  const high = Math.max(...pitches);
  const rows = Math.max(MIN_ROWS, high - low + 1);
  const rowsBelow = Math.floor((rows - (high - low + 1)) / 2);
  // All rows must be MIDI notes, because the keys of a chord track have names and sounds.
  const first = Math.min(Math.max(0, low - rowsBelow), HIGHEST_PITCH - rows + 1);
  return { low: first, high: first + rows - 1 };
}
