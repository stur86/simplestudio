// The complete song editor, which a page can embed.

import { memo, useCallback, useDeferredValue, useMemo, useState, useSyncExternalStore } from "react";
import type { JSX } from "react";
import { createInstrument } from "../instruments/instrument.ts";
import type { Player } from "../player/player.ts";
import { uniqueName } from "../song/instrumentNames.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import type { SongStore } from "../song/store.ts";
import { EditorToolbar } from "./EditorToolbar.tsx";
import type { Choice } from "./EditorToolbar.tsx";
import type { BarRange, GridId } from "./geometry.ts";
import type { Tool } from "./PianoRoll.tsx";
import { Playhead } from "./Playhead.tsx";
import { randomId } from "./randomId.ts";
import { SectionPanel } from "./SectionPanel.tsx";
import { SongMap } from "./SongMap.tsx";
import { SharedView, StackedView } from "./TrackViews.tsx";
import { Transport } from "./Transport.tsx";
import { useEditorKeys } from "./useEditorKeys.ts";
import { barsOfPlacement, useFramePreview } from "./useFramePreview.ts";
import { useLatest } from "./useLatest.ts";
import { useNoteSelection } from "./useNoteSelection.ts";
import { useNotePreview, usePlayback } from "./usePlayback.ts";
import { useSongCommands } from "./useSongCommands.ts";
import { useVisibleRange } from "./useVisibleRange.ts";

/** How the editor shows the tracks: one below the other, or all in one roll. */
export type EditorView = "stacked" | "shared";

/** A group of controls that a page can leave out. */
export type EditorFeature = "settings" | "tracks" | "mix" | "sections";

/** Properties of `SongEditor`. */
export interface SongEditorProps {
  /** Holds the song. The page owns it. */
  store: SongStore;
  /** Plays the song of the same store. The page owns it. */
  player: Player;
  /** The parent owns the selection, so it can show the instrument of the track. */
  selectedTrackId: string | null;
  onSelectTrack: (trackId: string | null) => void;
  /** Views to offer; the first is shown first. Default: both. */
  views?: readonly EditorView[];
  /** Tools to offer; the first is active first. Default: both. */
  tools?: readonly Tool[];
  /** Default: all. */
  features?: readonly EditorFeature[];
  /** Tracks whose notes and instrument cannot change. */
  lockedTrackIds?: readonly string[];
  /** Makes ids for notes, tracks, sections and gestures. Default: random. */
  newId?: () => string;
}

// Constants, because a new list on each render would render all tracks again.
const ALL_VIEWS: readonly EditorView[] = ["stacked", "shared"];
const ALL_TOOLS: readonly Tool[] = ["draw", "select"];
const ALL_FEATURES: readonly EditorFeature[] = ["settings", "tracks", "mix", "sections"];
const NO_TRACKS: readonly string[] = [];

/** The instrument of a new track. */
const NEW_TRACK_PRESET = "electric-piano";

/** Let the user write and play a song. It needs an `EngineProvider` above it. */
export function SongEditor(props: SongEditorProps): JSX.Element {
  const { store, player, selectedTrackId, features = ALL_FEATURES } = props;
  const { lockedTrackIds = NO_TRACKS } = props;
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  const activeTrackId = findActiveTrackId(song, selectedTrackId);

  const view = useChoice(props.views ?? ALL_VIEWS, "stacked");
  const tool = useChoice(props.tools ?? ALL_TOOLS, "draw");
  const [grid, setGrid] = useState<GridId>("1/8");
  const [placementId, setPlacementId] = useState<string | null>(null);
  const { range, setRange, reveal } = useVisibleRange(song.bars);
  const [selection, selectNotes] = useNoteSelection(song, activeTrackId);
  const { preview, markedNoteKeys, showPreview } = useFramePreview(store, song, reveal);

  const { send, error } = useSongCommands(store);
  const playback = usePlayback(player, song, range);
  const previewNote = useNotePreview(store, player, activeTrackId);
  const handleKeyDown = useEditorKeys({
    undo: store.undo,
    redo: store.redo,
    togglePlay: playback.togglePlay,
  });

  // The page can give new functions on each render. The memoized parts must not see that.
  const latest = useLatest({ onSelectTrack: props.onSelectTrack, newId: props.newId ?? randomId });
  const newId = useCallback(() => latest.current.newId(), [latest]);
  const selectTrack = useCallback(
    (trackId: string) => latest.current.onSelectTrack(trackId),
    [latest],
  );
  const selectFrame = useCallback(
    (clickedId: string, trackId: string) => {
      setPlacementId(clickedId);
      selectTrack(trackId);
      const bars = barsOfPlacement(store.getSong(), clickedId);
      if (bars) reveal(bars);
    },
    [store, selectTrack, reveal],
  );

  /** Add a track at the end and select it. */
  function addTrack(): void {
    const trackId = newId();
    const instrument = createInstrument(newId(), NEW_TRACK_PRESET);
    const name = uniqueName(instrument.name, song.instruments.map((other) => other.name));
    send([
      { type: "addInstrument", instrument: { ...instrument, name } },
      { type: "addTrack", trackId, instrumentId: instrument.id },
    ]);
    selectTrack(trackId);
  }

  /** Remove the selected notes. The selection then becomes empty by itself. */
  function deleteNotes(): void {
    send({ type: "removeNotes", noteIds: selection.map(({ noteId }) => noteId) });
  }

  const TrackView = view.value === "stacked" ? StackedView : SharedView;
  return (
    <section className="ss-song-editor" aria-label="Song editor" onKeyDown={handleKeyDown}>
      <Transport
        song={song}
        player={player}
        loop={playback.isLooping}
        onLoop={playback.setIsLooping}
        startTick={playback.startTick}
        onCommand={send}
        showSettings={features.includes("settings")}
      />
      {/* The map draws all notes of the song, so during a drag it can come a moment later. */}
      <MapOfSong song={useDeferredValue(song)} player={player} range={range} onRange={setRange} />
      <EditorToolbar
        store={store}
        view={view}
        tool={tool}
        grid={grid}
        onGrid={setGrid}
        onDeleteNotes={selection.length > 0 ? deleteNotes : null}
        isLocked={activeTrackId !== null && lockedTrackIds.includes(activeTrackId)}
      />
      {error !== null && (
        <p className="ss-message is-error ss-song-editor-error" role="alert">
          {error}
        </p>
      )}
      {activeTrackId === null ? (
        <p className="ss-song-editor-empty">Add a track to start</p>
      ) : (
        <TrackView
          song={song}
          player={player}
          activeTrackId={activeTrackId}
          lockedTrackIds={lockedTrackIds}
          range={range}
          grid={grid}
          tool={tool.value}
          selection={selection}
          preview={preview}
          markedNoteKeys={markedNoteKeys}
          showMix={features.includes("mix")}
          showOrder={features.includes("tracks")}
          onSelectTrack={selectTrack}
          onSelectNotes={selectNotes}
          onCommand={send}
          onEdit={send}
          onPreviewNote={previewNote}
          onFrameClick={selectFrame}
          newId={newId}
        />
      )}
      {features.includes("tracks") && (
        <button
          type="button"
          className="ss-button ss-song-editor-add-track"
          disabled={song.tracks.length >= SONG_LIMITS.tracks.max}
          onClick={addTrack}
        >
          Add track
        </button>
      )}
      {features.includes("sections") && (
        <SectionPanel
          song={song}
          range={range}
          selectedTrackId={activeTrackId}
          placementId={placementId}
          lockedTrackIds={lockedTrackIds}
          onCommand={send}
          onPreview={showPreview}
          onSelectPlacement={setPlacementId}
          newId={newId}
        />
      )}
    </section>
  );
}

/** Properties of `MapOfSong`. */
interface MapOfSongProps {
  song: Song;
  player: Player;
  range: BarRange;
  onRange: (range: BarRange) => void;
}

/** Show the song map with its playhead. Memoized, so that it can wait for the deferred song. */
const MapOfSong = memo(function MapOfSong(props: MapOfSongProps): JSX.Element {
  const { song, player, range, onRange } = props;
  const wholeSong = useMemo(() => ({ from: 0, to: song.bars }), [song.bars]);
  return (
    <SongMap
      song={song}
      range={range}
      onRange={onRange}
      playhead={<Playhead player={player} range={wholeSong} song={song} />}
    />
  );
});

/** Keep a choice of the user. The first option is the first choice. */
function useChoice<Option extends string>(
  options: readonly Option[],
  fallback: Option,
): Choice<Option> {
  const [chosen, setChosen] = useState<Option | null>(null);
  // The page can take an option away after the user chose it.
  const isOffered = chosen !== null && options.includes(chosen);
  return { options, value: isOffered ? chosen : (options[0] ?? fallback), onChange: setChosen };
}

/** Give the track to edit: the selected one, or the first one if there is no such track. */
function findActiveTrackId(song: Song, selectedTrackId: string | null): string | null {
  const selected = song.tracks.find(({ id }) => id === selectedTrackId);
  return (selected ?? song.tracks[0])?.id ?? null;
}
