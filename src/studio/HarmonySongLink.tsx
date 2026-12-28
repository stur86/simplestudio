// The part of the harmony navigator that gives the selected scale to tracks of the song.

import { useState } from "react";
import type { JSX } from "react";
import { numberedName } from "../editor/labels.ts";
import { scaleName } from "../music/scales.ts";
import type { KeyScale } from "../music/scales.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";

/** The value for all note tracks in the list of tracks. Track ids are never empty. */
const ALL_TRACKS = "";

/** Let the user give the scale to one note track or to all, and tell how to use a chord. */
export function HarmonySongLink({ session, scale }: { session: Session; scale: KeyScale | null }): JSX.Element {
  const { song, state } = useSession(session);
  // Null until the user chooses. The list then follows the selected track.
  const [chosenId, setChosenId] = useState<string | null>(null);
  const noteTracks = song.tracks.filter((track) => !track.rows && !track.chords);
  const isNoteTrack = (id: string | null) => noteTracks.some((track) => track.id === id);
  const wantedId = chosenId ?? state.trackId;
  const targetId = wantedId !== null && isNoteTrack(wantedId) ? wantedId : ALL_TRACKS;
  // On another tab, the user would not see what changes.
  const isSongVisible = state.tab === "song";

  /** Give the scale to the tracks, in one undo step. */
  function apply(): void {
    if (!scale) return;
    const { root, type } = scale;
    const targets = noteTracks.filter(({ id }) => targetId === ALL_TRACKS || id === targetId);
    const changed = targets.filter((track) => track.scale?.root !== root || track.scale.type !== type);
    const commands = changed.map(({ id }) => ({ type: "setScale", trackId: id, scale: { root, type } }) as const);
    // Without a change there must be no undo step.
    if (commands.length > 0 && !session.send(commands)) return;
    const [first] = targets;
    const target = targetId === ALL_TRACKS || !first ? "all note tracks" : numberedName(song, first);
    session.tell(`${scaleName(scale)} is now the scale of ${target}`);
  }

  return (
    <div className="ss-harmony-song">
      <select
        className="ss-select-input"
        aria-label="Track for the scale"
        value={targetId}
        disabled={noteTracks.length === 0}
        onChange={(event) => setChosenId(event.currentTarget.value)}
      >
        <option value={ALL_TRACKS}>All note tracks</option>
        {noteTracks.map((track) => (
          <option key={track.id} value={track.id}>
            {numberedName(song, track)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="ss-button"
        title="The roll of the track then marks the notes of the scale. Notes do not change."
        disabled={!scale || !isSongVisible || noteTracks.length === 0}
        onClick={apply}
      >
        Set scale
      </button>
      <span className="ss-harmony-hint">
        {isSongVisible
          ? "Drag a chord to a track to use it."
          : "Open the Song tab to set a scale or to drag a chord to a track."}
      </span>
    </div>
  );
}
