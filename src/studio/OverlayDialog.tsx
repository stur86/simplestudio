// The table that tells which tracks show behind the notes of which others.

import type { JSX } from "react";
import { trackColor } from "../editor/colors.ts";
import { trackName } from "../editor/labels.ts";
import { cssVariables } from "../editor/trackView.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import type { Song, Track } from "../song/model.ts";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `OverlayDialog`. */
export interface OverlayDialogProps {
  session: Session;
  onClose: () => void;
}

/** One cell of the table: a track that the user edits, and a track that can show behind it. */
interface Pair {
  viewer: Track;
  shown: Track;
}

/** Let the user choose the overlays of all note tracks. Each choice changes the song at once. */
export function OverlayDialog({ session, onClose }: OverlayDialogProps): JSX.Element {
  const { song } = useSession(session);
  // The rows of a drum track are not pitches, so it cannot be together with notes.
  const shownTracks = song.tracks.filter(({ rows }) => !rows);
  const viewers = shownTracks.filter(({ chords }) => !chords);
  const hasPair = viewers.length > 0 && shownTracks.length > 1;

  /** Turn some cells on or off, in one undo step. */
  function setPairs(pairs: readonly Pair[], isOn: boolean): void {
    const commands = viewers.flatMap((viewer) => {
      const changedIds = pairs.filter((pair) => pair.viewer === viewer).map(({ shown }) => shown.id);
      if (changedIds.length === 0) return [];
      const otherIds = (viewer.overlays ?? []).filter((id) => !changedIds.includes(id));
      const overlayIds = isOn ? [...otherIds, ...changedIds] : otherIds;
      return [{ type: "setOverlays", trackId: viewer.id, overlayIds } as const];
    });
    session.send(commands);
  }

  return (
    <Dialog title="Overlays" onClose={onClose}>
      {hasPair ? (
        <>
          <p className="ss-overlays-text">
            While you edit the track of a row, the marked tracks show behind its notes. Click the name
            of a track to mark its full row or column, or to clear it.
          </p>
          <div className="ss-overlays-scroll">
            <table className="ss-overlays">
              <thead>
                <tr>
                  <td className="ss-overlays-corner" />
                  <th scope="colgroup" colSpan={shownTracks.length} className="ss-overlays-axis">
                    <span>Shown behind →</span>
                  </th>
                </tr>
                <tr>
                  <th scope="col" className="ss-overlays-corner ss-overlays-axis is-rows">
                    Edited track ↓
                  </th>
                  {shownTracks.map((shown) => (
                    <th key={shown.id} scope="col" className="ss-overlays-name">
                      <NameSwitch
                        song={song}
                        track={shown}
                        label={`Show ${numberedName(song, shown)} behind all tracks`}
                        pairs={viewers.filter((viewer) => viewer !== shown).map((viewer) => ({ viewer, shown }))}
                        onSet={setPairs}
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {viewers.map((viewer) => (
                  <tr key={viewer.id}>
                    <th scope="row" className="ss-overlays-corner ss-overlays-name">
                      <NameSwitch
                        song={song}
                        track={viewer}
                        label={`Show all tracks behind ${numberedName(song, viewer)}`}
                        pairs={shownTracks.filter((shown) => shown !== viewer).map((shown) => ({ viewer, shown }))}
                        onSet={setPairs}
                      />
                    </th>
                    {shownTracks.map((shown) =>
                      shown === viewer ? (
                        <td key={shown.id} className="ss-overlays-cell is-same" />
                      ) : (
                        <td key={shown.id} className="ss-overlays-cell">
                          <input
                            type="checkbox"
                            className="ss-overlays-mark"
                            style={cssVariables({ "--ss-category": trackColor(song, shown) })}
                            aria-label={`Show ${numberedName(song, shown)} behind ${numberedName(song, viewer)}`}
                            checked={isMarked({ viewer, shown })}
                            onChange={(event) => setPairs([{ viewer, shown }], event.currentTarget.checked)}
                          />
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="ss-overlays-text">
          Add a note track and one more note or chord track. Then one can show behind the other.
        </p>
      )}
    </Dialog>
  );
}

/** Properties of `NameSwitch`. */
interface NameSwitchProps {
  song: Song;
  track: Track;
  /** Tells what the switch does, with the name of the track. */
  label: string;
  /** The cells of the row or column. */
  pairs: readonly Pair[];
  onSet: (pairs: readonly Pair[], isOn: boolean) => void;
}

/** Show the name of a track. A click marks all cells of its row or column, or clears them. */
function NameSwitch({ song, track, label, pairs, onSet }: NameSwitchProps): JSX.Element {
  const name = numberedName(song, track);
  const style = cssVariables({ "--ss-category": trackColor(song, track) });
  // The only note track cannot show behind another one, so its column has no cells.
  if (pairs.length === 0) {
    return <span className="ss-overlays-switch" title={name} style={style}>{name}</span>;
  }
  const count = pairs.filter(isMarked).length;
  const isAll = count === pairs.length;
  return (
    <button
      type="button"
      className="ss-overlays-switch"
      title={name}
      style={style}
      aria-label={label}
      aria-pressed={count > 0 && !isAll ? "mixed" : isAll}
      onClick={() => onSet(pairs, !isAll)}
    >
      {name}
    </button>
  );
}

/** Tell if a track shows behind another one. */
function isMarked({ viewer, shown }: Pair): boolean {
  return viewer.overlays?.includes(shown.id) ?? false;
}

/** Name a track with its number, because two tracks can have the same name. */
function numberedName(song: Song, track: Track): string {
  return `${song.tracks.indexOf(track) + 1}. ${trackName(song, track)}`;
}
