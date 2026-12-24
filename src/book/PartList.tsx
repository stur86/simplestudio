// The parts of a song, one below the other, with a switch for each.

import type { JSX } from "react";
import { Playhead } from "../editor/Playhead.tsx";
import { TrackStrip } from "../editor/TrackStrip.tsx";
import type { Player } from "../player/player.ts";
import type { Song } from "../song/model.ts";
import { findPart, PARTS } from "./parts.ts";
import type { PartId } from "./parts.ts";

/** Properties of `PartList`. */
export interface PartListProps {
  song: Song;
  player: Player;
  onMute: (id: PartId, muted: boolean) => void;
}

/** Show all parts of the book. A part that the song does not have is empty. */
export function PartList({ song, player, onMute }: PartListProps): JSX.Element {
  const range = { from: 0, to: song.bars };
  return (
    <ul className="ss-book-parts">
      {PARTS.map(({ id, name }) => {
        const track = findPart(song, id);
        return (
          <li key={id} className="ss-book-part">
            {track ? (
              <label className="ss-book-check">
                <input
                  type="checkbox"
                  checked={!track.muted}
                  onChange={() => onMute(id, !track.muted)}
                />
                {name}
              </label>
            ) : (
              <span className="ss-book-part-name">{name}</span>
            )}
            <div className="ss-book-part-music">
              {track ? (
                <TrackStrip
                  song={song}
                  trackId={id}
                  range={range}
                  playhead={<Playhead player={player} range={range} song={song} />}
                />
              ) : (
                <span className="ss-book-part-empty">Nothing yet</span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
