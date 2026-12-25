// The grid of the book for a melody or a bass line: the roll of the studio, with the chords of
// the song above it, and the notes of each chord marked behind the notes of the reader.

import { useMemo } from "react";
import type { JSX } from "react";
import { ChordMarks } from "../editor/ChordMarks.tsx";
import { rollPitches } from "../editor/geometry.ts";
import type { PianoRollProps } from "../editor/PianoRoll.tsx";
import { PianoRoll } from "../editor/PianoRoll.tsx";
import { Playhead } from "../editor/Playhead.tsx";
import { notesOfTrack } from "../editor/trackView.ts";
import type { Player } from "../player/player.ts";
import { BeatHeader } from "./BeatHeader.tsx";
import { ChordRoll } from "./ChordRoll.tsx";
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
  const chords = useMemo(() => readChords(song), [song]);
  const hasChords = chords.some((chord) => chord !== null);
  return (
    <div className="ss-book-roll is-tall">
      {hasChords && <ChordRoll song={song} player={player} range={range} />}
      <BeatHeader song={song} range={range} />
      <PianoRoll
        {...roll}
        rowHeight={ROW_HEIGHT}
        playhead={
          <>
            <ChordMarks chords={chords} range={range} pitches={pitches} rowHeight={ROW_HEIGHT} />
            <Playhead player={player} range={range} song={song} />
          </>
        }
      />
    </div>
  );
}
