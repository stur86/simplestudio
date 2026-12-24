// The parts of a song, one below the other, with a switch for each.

import type { JSX } from "react";
import { Playhead } from "../editor/Playhead.tsx";
import { TrackStrip } from "../editor/TrackStrip.tsx";
import type { Player } from "../player/player.ts";
import type { Song } from "../song/model.ts";
import { flattenSong } from "../song/query.ts";
import { findPart, PARTS } from "./parts.ts";
import type { PartId } from "./parts.ts";

/** Properties of `PartList`. */
export interface PartListProps {
  song: Song;
  player: Player;
  /** The parts to show. Default: all. */
  parts?: readonly PartId[];
  /** Absent for a list without switches. */
  onMute?: (id: PartId, muted: boolean) => void;
}

/** Show the parts of a song. A part that the song does not have is empty. */
export function PartList({ song, player, parts, onMute }: PartListProps): JSX.Element {
  // A part can be there without notes: it then only keeps its sound and its scale.
  const noted = new Set(flattenSong(song).map(({ trackId }) => trackId));
  const shown = parts ? parts.map((wanted) => PARTS.find(({ id }) => id === wanted)!) : PARTS;
  const range = { from: 0, to: song.bars };
  return (
    <ul className="ss-book-parts">
      {shown.map(({ id, name }) => {
        const track = findPart(song, id);
        const hasNotes = noted.has(id);
        return (
          <li key={id} className="ss-book-part">
            {track && hasNotes && onMute ? (
              <label className="ss-book-check">
                <input
                  type="checkbox"
                  checked={!track.muted}
                  onChange={() => onMute(id, !track.muted)}
                />
                {name}
              </label>
            ) : (
              <span className={hasNotes ? undefined : "ss-book-part-name"}>{name}</span>
            )}
            <div className="ss-book-part-music">
              {hasNotes ? (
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
