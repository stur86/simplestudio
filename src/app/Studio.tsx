// The studio view: the song editor without limits, and the instrument of one track.

import { useState, useSyncExternalStore, type JSX } from "react";
import { InstrumentApplet, type InstrumentChange } from "../applets/InstrumentApplet.tsx";
import { createBurstKeys } from "../editor/burstKeys.ts";
import { SongEditor } from "../editor/SongEditor.tsx";
import type { Instrument } from "../instruments/model.ts";
import type { Player } from "../player/player.ts";
import { instrumentOf } from "../song/query.ts";
import type { SongStore } from "../song/store.ts";
import { SongFileBar } from "./SongFileBar.tsx";

/** Edit, play, save and load one song. */
export function Studio({ store, player }: { store: SongStore; player: Player }): JSX.Element {
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(null);
  const [burstKeyFor] = useState(() => createBurstKeys());
  // The editor also uses the first track if none is selected.
  const track = song.tracks.find(({ id }) => id === selectedTrackId) ?? song.tracks[0];

  /** Put a changed instrument in the song. One movement of a slider is one undo step. */
  function changeInstrument(next: Instrument, change: InstrumentChange): void {
    const gesture =
      change.type === "controls"
        ? burstKeyFor(`${next.id} ${Object.keys(change.controls).join()}`)
        : undefined;
    store.dispatch({ type: "updateInstrument", instrument: next }, { gesture });
  }

  return (
    <div className="ss-studio">
      <SongFileBar store={store} player={player} />
      <SongEditor
        store={store}
        player={player}
        selectedTrackId={selectedTrackId}
        onSelectTrack={setSelectedTrackId}
      />
      {track && (
        <InstrumentApplet
          key={track.id}
          instrument={instrumentOf(song, track)}
          onChange={(next, change) => changeInstrument(next, change)}
        />
      )}
    </div>
  );
}
