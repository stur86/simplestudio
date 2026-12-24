// The drum grid of the book: the roll of the studio, with the beats counted above it.

import type { JSX } from "react";
import type { PianoRollProps } from "../editor/PianoRoll.tsx";
import { PianoRoll } from "../editor/PianoRoll.tsx";
import { Playhead } from "../editor/Playhead.tsx";
import type { Player } from "../player/player.ts";
import { BeatHeader } from "./BeatHeader.tsx";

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
  return (
    <div className="ss-book-roll">
      <BeatHeader song={song} range={range} />
      <PianoRoll
        {...roll}
        rowHeight={ROW_HEIGHT}
        playhead={<Playhead player={player} range={range} song={song} />}
      />
    </div>
  );
}
