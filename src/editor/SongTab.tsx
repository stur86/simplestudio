// The song: the map, the ruler and all tracks, connected to a session.

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { JSX, MouseEvent as ReactMouseEvent, RefObject } from "react";
import type { Player } from "../player/player.ts";
import type { ActionHost, InstrumentTarget } from "../session/actions.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import { SONG_LIMITS } from "../song/model.ts";
import { Menu } from "../ui/Menu.tsx";
import type { MenuItem } from "../ui/Menu.tsx";
import type { ChordDrop } from "./chordDrop.ts";
import { ChordFinder } from "./ChordFinder.tsx";
import type { FoundNote } from "./ChordFinder.tsx";
import { cssVariables } from "./trackView.ts";
import { Playhead } from "./Playhead.tsx";
import type { SectionDrop } from "./sectionDrag.ts";
import { SongMap } from "./SongMap.tsx";
import { TimeRuler } from "./TimeRuler.tsx";
import { ChordDropMark, TrackRow } from "./TrackRow.tsx";
import type { OpenMenu } from "./TrackRow.tsx";
import { useFollowPlayback } from "./useFollowPlayback.ts";
import { useChordDrag } from "./useChordDrag.ts";
import type { ChordGrip } from "./useChordDrag.ts";
import { useLatest } from "./useLatest.ts";
import { moveMark, useTrackDrag } from "./useTrackDrag.ts";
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
  /** Gets the function that begins a drag of a chord, for a list of chords outside this tab. */
  chordGripRef?: RefObject<ChordGrip | null>;
  /** Tells when a drag of a chord begins and ends. */
  onChordDrag?: (isDragging: boolean) => void;
}

/** Let the user write a song. It needs no other parts around it. */
export function SongTab(props: SongTabProps): JSX.Element {
  const { session, player, host, trackMenu, sectionMenu, onHint, chordGripRef, onChordDrag } = props;
  const { song, state } = useSession(session);
  const { range, trackId: selectedTrackId } = state;
  const openTrackId = state.isTrackOpen ? selectedTrackId : null;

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
  const rowsRef = useOpenRowInView(openTrackId);
  const { move, grip } = useTrackDrag(session, rowsRef);
  const trackIds = song.tracks.map(({ id }) => id);

  const [found, setFound] = useState<FoundNote | null>(null);
  const newTrackRef = useRef<HTMLDivElement>(null);
  const { drag, grip: gripChord } = useChordDrag(session, rowsRef, newTrackRef, () => setFound(null));
  useOutsideChords(gripChord, drag !== null, chordGripRef, onChordDrag);
  const chordDrop = drag?.drop ?? null;
  const isFull = song.tracks.length >= SONG_LIMITS.tracks.max;
  // The track can go away, for example with an undo.
  const shownNote = found && state.tool === "chords" && trackIds.includes(found.trackId) ? found : null;
  // `onHint` can be new on each render, and the memoized rows must not see that.
  const latestOnHint = useLatest(onHint);
  const showHint = useCallback((hint: string | null) => latestOnHint.current(hint), [latestOnHint]);

  return (
    <div ref={tabRef} className="ss-song-tab">
      {song.tracks.length === 0 ? (
        <p className="ss-song-tab-empty">Add a track to start.</p>
      ) : (
        <>
          <div className="ss-song-tab-map">
            <SongMap
              song={song}
              range={range}
              onRange={session.setRange}
              renderPlayhead={(shown) => <Playhead player={player} range={shown} song={song} />}
            />
          </div>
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
                isSelected={id === selectedTrackId}
                // Only for the open track, so that a new state does not render the others.
                rollState={id === openTrackId ? state : null}
                placementId={state.placementId}
                drop={drop?.trackIds.includes(id) ? drop : null}
                showDropLabel={id === labelTrackId}
                chordDrop={chordDrop && dropTrackId(chordDrop) === id ? chordDrop : null}
                chordDropName={chordDrop && dropTrackId(chordDrop) === id ? (drag?.name ?? "") : ""}
                onFind={setFound}
                onHint={showHint}
                moveMark={moveMark(trackIds, move, id)}
                onGrip={grip}
                onDrop={setDrop}
                onMenu={setMenu}
                onNewInstrument={makeInstrument}
              />
            ))}
          </div>
        </>
      )}
      {drag && !isFull && !song.tracks.some(({ chords }) => chords) ? (
        <div ref={newTrackRef} className="ss-new-chord-track">
          <span className="ss-new-chord-track-name">New chord track</span>
          <div className="ss-new-chord-track-bars">
            {chordDrop?.kind === "track" && (
              <ChordDropMark drop={chordDrop} name={drag.name} song={song} range={range} />
            )}
          </div>
        </div>
      ) : (
        <AddTrackButton disabled={isFull} onAdd={(position) => host.addTrack(position)} />
      )}
      {shownNote && (
        <ChordFinder
          // Each click opens a new list, at its own place.
          key={`${shownNote.position.x} ${shownNote.position.y}`}
          song={song}
          note={shownNote}
          isDragging={drag !== null}
          onHear={(pitches) => pitches.forEach(session.previewNote)}
          onGrip={gripChord}
          onClose={() => setFound(null)}
        />
      )}
      {drag && (
        <div
          className={chordDrop ? "ss-chord-drag" : "ss-chord-drag is-refused"}
          aria-hidden
          style={cssVariables({ "--ss-x": `${drag.x}px`, "--ss-y": `${drag.y}px` })}
        >
          {drag.name}
        </div>
      )}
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

/** Give the track that a chord would go to; null for a new one. */
function dropTrackId(drop: ChordDrop): string | null {
  return drop.kind === "track" ? null : drop.trackId;
}

/** Scroll the tracks so that a track that opens is visible. Returns the ref for the list. */
function useOpenRowInView(trackId: string | null): RefObject<HTMLDivElement | null> {
  const rowsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rows = rowsRef.current;
    const row = rows?.querySelector(".ss-track-row.is-open");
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

/** Let a list of chords outside the tab begin a drag, and tell it about each drag. */
function useOutsideChords(
  grip: ChordGrip,
  isDragging: boolean,
  gripRef: SongTabProps["chordGripRef"],
  onDrag: SongTabProps["onChordDrag"],
): void {
  useLayoutEffect(() => {
    if (!gripRef) return;
    gripRef.current = grip;
    return () => {
      gripRef.current = null;
    };
  }, [grip, gripRef]);
  const latestOnDrag = useLatest(onDrag);
  useLayoutEffect(() => {
    if (!isDragging) return;
    latestOnDrag.current?.(true);
    return () => latestOnDrag.current?.(false);
  }, [isDragging, latestOnDrag]);
}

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
