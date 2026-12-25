// The table that tells which tracks show behind the notes of which others.

import type { JSX } from "react";
import { trackName } from "../editor/labels.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import type { Song, Track } from "../song/model.ts";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `OverlayDialog`. */
export interface OverlayDialogProps {
  session: Session;
  onClose: () => void;
}

/** Let the user choose the overlays of all note tracks. Each choice changes the song at once. */
export function OverlayDialog({ session, onClose }: OverlayDialogProps): JSX.Element {
  const { song } = useSession(session);
  // The rows of a drum track are not pitches, so it cannot be together with notes.
  const shown = song.tracks.filter(({ rows }) => !rows);
  const viewers = shown.filter(({ chords }) => !chords);
  const hasPair = viewers.length > 0 && shown.length > 1;

  /** Show or hide a track behind another one. */
  function toggle({ id: trackId, overlays = [] }: Track, overlayId: string): void {
    const overlayIds = overlays.includes(overlayId)
      ? overlays.filter((id) => id !== overlayId)
      : [...overlays, overlayId];
    session.send({ type: "setOverlays", trackId, overlayIds });
  }

  return (
    <Dialog title="Overlays" onClose={onClose}>
      {hasPair ? (
        <>
          <p className="ss-overlays-text">
            Each row is a track that you edit. Check the tracks that you want to see behind its notes.
          </p>
          <div className="ss-overlays-scroll">
            <table className="ss-overlays">
              <thead>
                <tr>
                  <td />
                  {shown.map((track) => (
                    <th key={track.id} scope="col" className="ss-overlays-name">
                      {numberedName(song, track)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {viewers.map((viewer) => (
                  <tr key={viewer.id}>
                    <th scope="row" className="ss-overlays-name">
                      {numberedName(song, viewer)}
                    </th>
                    {shown.map((track) => (
                      <td key={track.id} className="ss-overlays-cell">
                        {track !== viewer && (
                          <input
                            type="checkbox"
                            aria-label={`Show ${numberedName(song, track)} behind ${numberedName(song, viewer)}`}
                            checked={viewer.overlays?.includes(track.id) ?? false}
                            onChange={() => toggle(viewer, track.id)}
                          />
                        )}
                      </td>
                    ))}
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

/** Name a track with its number, because two tracks can have the same name. */
function numberedName(song: Song, track: Track): string {
  return `${song.tracks.indexOf(track) + 1}. ${trackName(song, track)}`;
}
