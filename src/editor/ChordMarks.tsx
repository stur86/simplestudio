// The notes of the chord of each bar, in all octaves, as a background of a roll. A melody is
// often in another octave than its chords, so the notes of the chords alone do not help it.

import { memo, useMemo } from "react";
import type { JSX } from "react";
import { chordName, getChord } from "../music/chords.ts";
import type { Song } from "../song/model.ts";
import { chordsOfTrack } from "../song/query.ts";
import type { FlatChord } from "../song/query.ts";
import type { BarRange } from "./geometry.ts";
import { cssVariables } from "./trackView.ts";
import type { PitchWindow } from "./trackView.ts";

/** Properties of `ChordMarks`. */
export interface ChordMarksProps {
  /** For each bar of the song, the notes of its chord as 0..11 above C; null for no chord. */
  chords: readonly ({ readonly steps: ReadonlySet<number> } | null)[];
  range: BarRange;
  pitches: PitchWindow;
  /** Pixels. */
  rowHeight: number;
}

/** Mark the notes of the chord of each bar, in all visible octaves, behind the notes of a roll. */
export function ChordMarks({ chords, range, pitches, rowHeight }: ChordMarksProps): JSX.Element {
  const width = 100 / (range.to - range.from);
  const rows = Array.from({ length: pitches.high - pitches.low + 1 }, (_, row) => pitches.high - row);
  return (
    <div className="ss-chord-marks" aria-hidden>
      {chords.slice(range.from, range.to).flatMap((chord, bar) =>
        rows.flatMap((pitch, row) =>
          chord?.steps.has(pitch % 12)
            ? [
                <span
                  key={`${bar}/${pitch}`}
                  className="ss-chord-mark"
                  style={cssVariables({
                    "--ss-x": `${bar * width}%`,
                    "--ss-w": `${width}%`,
                    "--ss-y": `${row * rowHeight}px`,
                    "--ss-h": `${rowHeight}px`,
                  })}
                />,
              ]
            : [],
        ),
      )}
    </div>
  );
}

/** Properties of `TrackChordMarks`. */
export interface TrackChordMarksProps extends Omit<ChordMarksProps, "chords"> {
  song: Song;
  /** A chord track. */
  trackId: string;
}

/** Mark the chords of a chord track. */
export const TrackChordMarks = memo(function TrackChordMarks(props: TrackChordMarksProps): JSX.Element {
  const { song, trackId, ...view } = props;
  const chords = useMemo(() => {
    const byBar = new Map(chordsOfTrack(song, trackId).map((chord) => [chord.bar, chord]));
    return Array.from({ length: song.bars }, (_, bar) => {
      const chord = byBar.get(bar);
      if (!chord) return null;
      return { steps: new Set(getChord(chord.type).steps.map((step) => (chord.pitch + step) % 12)) };
    });
  }, [song, trackId]);
  return <ChordMarks chords={chords} {...view} />;
});

/** Name a chord of a chord track, for example "Am". */
export function nameOfChord({ pitch, type }: Pick<FlatChord, "pitch" | "type">): string {
  return chordName({ root: pitch % 12, chord: getChord(type) });
}

/** Properties of `ChordNames`. */
export interface ChordNamesProps {
  song: Song;
  /** A chord track. */
  trackId: string;
  range: BarRange;
  /** The bars with a chord that an open operation would replace. */
  markedBars?: readonly number[];
}

/** Show the names of the chords of a chord track, each at its bar. */
export function ChordNames({ song, trackId, range, markedBars }: ChordNamesProps): JSX.Element {
  const chords = chordsOfTrack(song, trackId).filter(({ bar }) => bar >= range.from && bar < range.to);
  return (
    <div className="ss-chord-names" style={cssVariables({ "--ss-bars": range.to - range.from })}>
      {chords.map((chord) => (
        <span
          key={chord.bar}
          className={markedBars?.includes(chord.bar) ? "ss-chord-name is-marked" : "ss-chord-name"}
          style={cssVariables({ "--ss-column": chord.bar - range.from + 1 })}
        >
          {nameOfChord(chord)}
        </span>
      ))}
    </div>
  );
}
