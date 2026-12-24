// The drum grid of the book: the roll of the studio, with the beats counted above it.

import type { JSX } from "react";
import type { PianoRollProps } from "../editor/PianoRoll.tsx";
import { PianoRoll } from "../editor/PianoRoll.tsx";
import { Playhead } from "../editor/Playhead.tsx";
import { cssVariables } from "../editor/trackView.ts";
import type { Player } from "../player/player.ts";

/** Height of one drum in pixels. */
const ROW_HEIGHT = 30;

/** Properties of `DrumRoll`: those of the roll, and the player for the moving line. */
export interface DrumRollProps
  extends Omit<PianoRollProps, "rowHeight" | "playhead" | "chord" | "ghostTrackIds"> {
  player: Player;
}

/** Show some bars of a drum track. */
export function DrumRoll({ player, ...roll }: DrumRollProps): JSX.Element {
  const { song, range } = roll;
  const bars = Array.from({ length: range.to - range.from }, (_, index) => range.from + index);
  const beats = Array.from({ length: song.beatsPerBar }, (_, index) => index + 1);
  return (
    <div className="ss-book-roll">
      <div
        className="ss-book-beats"
        style={cssVariables({ "--ss-count": bars.length * beats.length })}
      >
        {bars.flatMap((bar) =>
          beats.map((beat) => (
            <span key={`${bar}/${beat}`} className={beat === 1 ? "ss-book-beat is-first" : "ss-book-beat"}>
              {beat === 1 && <span className="ss-book-bar">Bar {bar + 1}</span>}
              {beat}
            </span>
          )),
        )}
      </div>
      <PianoRoll
        {...roll}
        rowHeight={ROW_HEIGHT}
        playhead={<Playhead player={player} range={range} song={song} />}
      />
    </div>
  );
}
