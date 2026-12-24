// The chords of a song on a small piano roll: their names, and the keys that they use. It is
// only to look at. The reader sees which notes two chords have in common, and which chord is
// below each bar of a melody or a bass line.

import { useMemo } from "react";
import type { JSX } from "react";
import { useEngine } from "../applets/EngineContext.tsx";
import type { BarRange } from "../editor/geometry.ts";
import { KeyColumn } from "../editor/KeyColumn.tsx";
import { NoteBlocks } from "../editor/NoteBlocks.tsx";
import { Playhead } from "../editor/Playhead.tsx";
import { cssVariables, notesOfTrack, trackLook } from "../editor/trackView.ts";
import type { PitchWindow } from "../editor/trackView.ts";
import type { Player } from "../player/player.ts";
import { playPreview } from "../session/notePreview.ts";
import type { Song } from "../song/model.ts";
import { chordName, LOWEST_VOICE, readChords } from "./harmony.ts";
import type { BarChord } from "./harmony.ts";
import { findPart } from "./parts.ts";

/** Height of one pitch in pixels. */
const ROW_HEIGHT = 11;

/** Properties of `ChordRoll`. */
export interface ChordRollProps {
  song: Song;
  player: Player;
  /** The visible bars. */
  range: BarRange;
}

/** Show the chords of some bars. The parent is an element with the class `ss-book-roll`. */
export function ChordRoll({ song, player, range }: ChordRollProps): JSX.Element {
  const engine = useEngine();
  const chords = useMemo(() => readChords(song), [song]);
  const notes = useMemo(() => notesOfTrack(song, "chords"), [song]);
  const pitches = useMemo(() => chordPitches(notes), [notes]);
  const { low, high } = pitches;
  const bars = Array.from({ length: range.to - range.from }, (_, index) => range.from + index);

  /** Let the reader hear a key, unless the song plays: one more note would confuse. */
  function hearKey(pitch: number): void {
    const track = findPart(song, "chords");
    if (track && !player.isPlaying()) playPreview(engine, song, track, pitch);
  }

  return (
    <div
      className="ss-book-chord-roll"
      role="group"
      aria-label="Notes of the chords"
      style={cssVariables({
        "--ss-category": trackLook(song, "chords").color || "var(--accent)",
        "--ss-row-height": `${ROW_HEIGHT}px`,
        "--ss-rows": high - low + 1,
        "--ss-bars": bars.length,
        "--ss-beats": song.beatsPerBar,
        "--ss-steps": song.beatsPerBar,
        "--ss-top-step": high % 12,
      })}
    >
      <div className="ss-book-chord-names">
        {bars.map((bar) => (
          <span key={bar} className="ss-book-chord-name">
            {barName(chords[bar] ?? null)}
          </span>
        ))}
      </div>
      <KeyColumn low={low} high={high} onPress={hearKey} />
      <div className="ss-roll-surface">
        <ChordMarks chords={chords} range={range} pitches={pitches} rowHeight={ROW_HEIGHT} />
        <NoteBlocks song={song} notes={notes} range={range} topPitch={high} rowHeight={ROW_HEIGHT} rowUnit="px" />
        <Playhead player={player} range={range} song={song} />
      </div>
    </div>
  );
}

/** Name what the chord part plays in a bar. */
function barName(bar: BarChord | null): string {
  if (!bar) return "–";
  return bar.chord ? chordName(bar.chord) : "Other";
}

/** Give the octave in which the book places its chords, and more if the reader's notes need it. */
function chordPitches(notes: readonly { pitch: number }[]): PitchWindow {
  const pitches = notes.map(({ pitch }) => pitch);
  return { low: Math.min(LOWEST_VOICE, ...pitches), high: Math.max(LOWEST_VOICE + 11, ...pitches) };
}

/** Properties of `ChordMarks`. */
export interface ChordMarksProps {
  /** What `readChords` gives. */
  chords: readonly (BarChord | null)[];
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
    <div className="ss-book-chord-marks" aria-hidden>
      {chords.slice(range.from, range.to).flatMap((chord, bar) =>
        rows.flatMap((pitch, row) =>
          chord?.steps.has(pitch % 12)
            ? [
                <span
                  key={`${bar}/${pitch}`}
                  className="ss-book-chord-mark"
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
