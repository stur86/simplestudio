// The song: the map, the ruler and all tracks, connected to a session.

import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { JSX, MouseEvent as ReactMouseEvent, RefObject } from "react";
import type { Player } from "../player/player.ts";
import type { ActionHost, InstrumentTarget } from "../session/actions.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { Menu } from "../ui/Menu.tsx";
import type { MenuItem } from "../ui/Menu.tsx";
import type { BarRange } from "./geometry.ts";
import { Playhead } from "./Playhead.tsx";
import type { SectionDrop } from "./sectionDrag.ts";
import { SongMap } from "./SongMap.tsx";
import { TimeRuler } from "./TimeRuler.tsx";
import { TrackRow } from "./TrackRow.tsx";
import type { OpenMenu } from "./TrackRow.tsx";
import { useFollowPlayback } from "./useFollowPlayback.ts";
import { useLatest } from "./useLatest.ts";
import { useRangeWheel } from "./useRangeWheel.ts";

/** What the keys do while the user drags a section. */
const DRAG_HINT = "Ctrl: independent copy. Shift: linked copy. Escape: cancel.";

/** Properties of `SongTab`. */
export interface SongTabProps {
  session: Session;
  /** Plays the song of the session. */
  player: Player;
  host: ActionHost;
  /** The items for a right click on a track, for the present state. */
  trackMenu: readonly MenuItem[];
  /** The items for a right click on a section, for the present state. */
  sectionMenu: readonly MenuItem[];
  /** Tell the user what keys do during a drag; null after it. */
  onHint: (hint: string | null) => void;
}

/** Let the user write a song. It needs no other parts around it. */
export function SongTab(props: SongTabProps): JSX.Element {
  const { session, player, host, trackMenu, sectionMenu, onHint } = props;
  const { song, state } = useSession(session);
  const { range, trackId: selectedTrackId } = state;
  // The map draws all notes of the song, so during a drag it can come a moment later.
  const mapSong = useDeferredValue(song);

  const tabRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  useRangeWheel(session, tabRef, rulerRef);
  useFollowPlayback(session, player);

  const [drop, setDrop] = useState<SectionDrop | null>(null);
  useDragHint(drop, onHint);
  // The tracks of a drop are all at the same bars, so the first one is the first visible one.
  const labelTrackId = song.tracks.find(({ id }) => drop?.trackIds.includes(id))?.id;

  const [menu, setMenu] = useState<OpenMenu | null>(null);

  // The parent can give a new host on each render. The memoized rows must not see that.
  const latestHost = useLatest(host);
  const makeInstrument = useCallback(
    (target: InstrumentTarget) => latestHost.current.newInstrument(target),
    [latestHost],
  );
  const rowsRef = useOpenRowInView(selectedTrackId);

  return (
    <div ref={tabRef} className="ss-song-tab">
      {song.tracks.length === 0 ? (
        <p className="ss-song-tab-empty">Add a track to start.</p>
      ) : (
        <>
          <MapOfSong song={mapSong} player={player} range={range} onRange={session.setRange} />
          <div ref={rulerRef} className="ss-song-tab-ruler">
            <TimeRuler
              song={song}
              range={range}
              startTick={state.startTick}
              loop={state.loop}
              onStart={session.setStart}
              onLoop={session.setLoop}
              playhead={<Playhead player={player} range={range} song={song} />}
            />
          </div>
          <div ref={rowsRef} className="ss-song-tab-rows">
            {song.tracks.map(({ id }) => (
              <TrackRow
                key={id}
                session={session}
                player={player}
                song={song}
                trackId={id}
                range={range}
                // Only for the selected track, so that a new state does not render the others.
                rollState={id === selectedTrackId ? state : null}
                placementId={state.placementId}
                drop={drop?.trackIds.includes(id) ? drop : null}
                showDropLabel={id === labelTrackId}
                onDrop={setDrop}
                onMenu={setMenu}
                onNewInstrument={makeInstrument}
              />
            ))}
          </div>
        </>
      )}
      <AddTrackButton
        disabled={song.tracks.length >= SONG_LIMITS.tracks.max}
        onAdd={(position) => host.addTrack(position)}
      />
      {menu && (
        <Menu
          items={menu.kind === "track" ? trackMenu : sectionMenu}
          label={menu.kind === "track" ? "Track" : "Section"}
          position={menu.position}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}

/** Scroll the tracks so that a track that opens is visible. Returns the ref for the list. */
function useOpenRowInView(trackId: string | null): RefObject<HTMLDivElement | null> {
  const rowsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rows = rowsRef.current;
    const row = rows?.querySelector(".ss-track-row.is-selected");
    if (trackId === null || !rows || !row) return;
    const view = rows.getBoundingClientRect();
    const { top, bottom } = row.getBoundingClientRect();
    // The top is more important than the bottom when the row is too high.
    if (bottom > view.bottom) rows.scrollTop += Math.min(bottom - view.bottom, top - view.top);
    else if (top < view.top) rows.scrollTop += top - view.top;
  }, [trackId]);
  return rowsRef;
}

/** Show the hint about the keys for as long as the user drags a section that exists. */
function useDragHint(drop: SectionDrop | null, onHint: SongTabProps["onHint"]): void {
  const latestOnHint = useLatest(onHint);
  const isPlacing = drop !== null && drop.mode !== "create";
  useEffect(() => {
    if (!isPlacing) return;
    latestOnHint.current(DRAG_HINT);
    return () => latestOnHint.current(null);
  }, [isPlacing, latestOnHint]);
}

/** Properties of `MapOfSong`. */
interface MapOfSongProps {
  song: Song;
  player: Player;
  /** The visible bars. */
  range: BarRange;
  onRange: (range: BarRange) => void;
}

/** Show the song map with its playhead. Memoized, so that it can wait for the deferred song. */
const MapOfSong = memo(function MapOfSong(props: MapOfSongProps): JSX.Element {
  const { song, player, range, onRange } = props;
  const wholeSong = useMemo(() => ({ from: 0, to: song.bars }), [song.bars]);
  return (
    <div className="ss-song-tab-map">
      <SongMap
        song={song}
        range={range}
        onRange={onRange}
        playhead={<Playhead player={player} range={wholeSong} song={song} />}
      />
    </div>
  );
});

/** Properties of `AddTrackButton`. */
interface AddTrackButtonProps {
  disabled: boolean;
  /** Called with the lower left corner of the button, in pixels of the window. */
  onAdd: (position: { x: number; y: number }) => void;
}

/** Show the button that opens the choice of a new track below itself. */
function AddTrackButton({ disabled, onAdd }: AddTrackButtonProps): JSX.Element {
  /** Report the place for the menu. */
  function handleClick(event: ReactMouseEvent<HTMLButtonElement>): void {
    const { left, bottom } = event.currentTarget.getBoundingClientRect();
    onAdd({ x: left, y: bottom });
  }

  return (
    <button
      type="button"
      className="ss-button ss-song-tab-add"
      disabled={disabled}
      onClick={handleClick}
    >
      Add track
    </button>
  );
}
