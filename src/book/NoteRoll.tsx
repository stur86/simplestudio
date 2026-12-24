// The grid of the book for a melody or a bass line: the roll of the studio, with the notes of
// each bar's chord marked behind the notes of the reader.

import { useMemo } from "react";
import type { JSX } from "react";
import type { BarRange } from "../editor/geometry.ts";
import { rollPitches } from "../editor/geometry.ts";
import type { PianoRollProps } from "../editor/PianoRoll.tsx";
import { PianoRoll } from "../editor/PianoRoll.tsx";
import { Playhead } from "../editor/Playhead.tsx";
import { cssVariables, notesOfTrack } from "../editor/trackView.ts";
import type { PitchWindow } from "../editor/trackView.ts";
import type { Player } from "../player/player.ts";
import type { Song } from "../song/model.ts";
import { BeatHeader } from "./BeatHeader.tsx";
import { readChords } from "./harmony.ts";

/** Height of one pitch in pixels. */
const ROW_HEIGHT = 17;

/** Properties of `NoteRoll`: those of the roll, and the player for the moving line. */
export interface NoteRollProps extends Omit<PianoRollProps, "rowHeight" | "playhead" | "chord"> {
  player: Player;
}

/** Show some bars of a part with pitches. */
export function NoteRoll({ player, ...roll }: NoteRollProps): JSX.Element {
  const { song, trackId, range } = roll;
  const pitches = useMemo(() => rollPitches(notesOfTrack(song, trackId)), [song, trackId]);
  return (
    <div className="ss-book-roll is-tall">
      <BeatHeader song={song} range={range} />
      <PianoRoll
        {...roll}
        rowHeight={ROW_HEIGHT}
        playhead={
          <>
            <ChordMarks song={song} range={range} pitches={pitches} />
            <Playhead player={player} range={range} song={song} />
          </>
        }
      />
    </div>
  );
}

/** Mark the notes of the chords in each octave. */
function ChordMarks(props: { song: Song; range: BarRange; pitches: PitchWindow }): JSX.Element {
  const { song, range, pitches } = props;
  const chords = useMemo(() => readChords(song), [song]);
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
                    "--ss-y": `${row * ROW_HEIGHT}px`,
                    "--ss-h": `${ROW_HEIGHT}px`,
                  })}
                />,
              ]
            : [],
        ),
      )}
    </div>
  );
}
