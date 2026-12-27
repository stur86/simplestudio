// What the user sees of one open song: the tab, the tool, the visible bars, the
// selection. Menus, shortcuts, buttons and the mouse all use the same session, so they
// cannot differ. It knows nothing about React or about the page.

import { createBurstKeys } from "../editor/burstKeys.ts";
import type { NoteRef } from "../editor/edits.ts";
import { clampRange, revealRange } from "../editor/geometry.ts";
import type { BarRange, GridId } from "../editor/geometry.ts";
import type { Tool } from "../editor/PianoRoll.tsx";
import { randomId } from "../editor/randomId.ts";
import { dropCommands } from "../editor/sectionDrag.ts";
import type { SectionDrop } from "../editor/sectionDrag.ts";
import type { Engine } from "../engine/engine.ts";
import type { Player } from "../player/player.ts";
import type { SongCommand } from "../song/commands.ts";
import { SongError } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import type { SongStore } from "../song/store.ts";
import { fitLoop, fitNotes } from "./fitState.ts";
import { createBarEditing } from "./barEditing.ts";
import { createNoteEditing } from "./noteEditing.ts";
import { playPreview } from "./notePreview.ts";
import { barsOfPlacement, burstControl, copyDropAfter } from "./songFacts.ts";
import { createStateKeeper } from "./stateKeeper.ts";

/** The parts of the program that the user can open. */
export type Tab = "song" | "instruments" | "map";

/** All that the user sees, except the song itself. It never changes: each change makes a new one. */
export interface SessionState {
  readonly tab: Tab;
  readonly tool: Tool;
  readonly grid: GridId;
  /** The id of the `Chord` that the Draw tool adds. */
  readonly chord: string;
  /** The visible bars. Always inside the song. */
  readonly range: BarRange;
  /** The view goes on with the playback. */
  readonly follow: boolean;
  /** The selected track shows its roll. If false, all tracks are closed. */
  readonly isTrackOpen: boolean;
  /** The selected track; null only if the song has none. */
  readonly trackId: string | null;
  /** The instrument on the Instruments tab; null only if the song has none. */
  readonly instrumentId: string | null;
  /** The selected notes, all on the selected track. */
  readonly notes: readonly NoteRef[];
  /** The selected copy of a section. */
  readonly placementId: string | null;
  /** Where the playback starts, in ticks. */
  readonly startTick: number;
  /** The bars that repeat; null if none do. */
  readonly loop: BarRange | null;
  /** The bars that the user selected on the Song Map tab. Always inside the song. */
  readonly selectedBars: BarRange | null;
  /** There are copied bars, from this song. */
  readonly canPasteBars: boolean;
  /** The name of the open song in the library of saved songs; null if it has none. */
  readonly savedName: string | null;
  /** There are copied notes. */
  readonly canPaste: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly isPlaying: boolean;
  /** The last result to tell the user. */
  readonly message: { readonly text: string; readonly isError: boolean } | null;
}

/** One open song and its view. All functions work without `this`. */
export interface Session {
  getSong(): Song;
  /** Gives the same object until something in it changes. */
  getState(): SessionState;
  /** Call a function after each change of the song or the state. Returns a function that stops this. */
  subscribe(listener: () => void): () => void;

  /**
   * Change the song in one undo step, or as a step of a drag with a gesture key.
   *
   * @returns False if the song refuses the change. The message then tells why.
   */
  send(commands: SongCommand | SongCommand[], gesture?: string): boolean;

  setTab(tab: Tab): void;
  setTool(tool: Tool): void;
  setGrid(grid: GridId): void;
  /** Choose the chord to draw, by its id. This also selects the Draw tool. */
  setChord(chord: string): void;
  setFollow(on: boolean): void;
  setRange(range: BarRange): void;
  /** Move the visible range only as far as necessary to show these bars. */
  reveal(bars: BarRange): void;

  /** Select a track. It then shows its roll, unless all tracks are closed. */
  selectTrack(trackId: string): void;
  /** Select a track and show its roll. */
  openTrack(trackId: string): void;
  /** Close the roll, so that all tracks are small. The track stays selected, but not its notes. */
  closeTrack(): void;
  selectInstrument(instrumentId: string): void;
  selectNotes(refs: readonly NoteRef[]): void;
  /** Select a copy of a section and show its bars. */
  selectPlacement(placementId: string | null): void;

  /** Set where the playback starts, in ticks. */
  setStart(tick: number): void;
  setLoop(loop: BarRange | null): void;
  /** Turn the loop off, or on with the last loop; the first time with the visible bars. */
  toggleLoop(): void;
  togglePlay(): void;

  copy(): void;
  cut(): void;
  /** Put the copied notes on the selected track, at the start marker. */
  paste(): void;
  /** Delete the selected notes; if there are none, the selected copy of a section. */
  deleteSelection(): void;
  /** Select all notes of the selected track. */
  selectAll(): void;

  /** Select bars of the whole song; null for none. */
  selectBars(bars: BarRange | null): void;
  copyBars(): void;
  cutBars(): void;
  /**
   * Put the copied bars over the song from the first selected bar on. With "after", put them
   * between the selected bars and the next one; without a selection, at the end of the song.
   */
  pasteBars(place: "over" | "after"): void;
  deleteBars(): void;
  /** Add one empty bar beside the selected ones, and select it. */
  insertBar(side: "before" | "after"): void;
  /** Move the selected bars past the bar or the section beside them. */
  moveBars(direction: -1 | 1): void;

  /** Do a drag of a section. */
  drop(drop: SectionDrop): void;
  /** Place a copy of the selected section at the next free place after it. */
  copyAfter(mode: "link" | "independent"): void;

  undo(): void;
  redo(): void;
  /** Show a text to the user until the next change; null shows none. */
  tell(text: string | null): void;
  /**
   * Open another song and start with a new view.
   *
   * @param savedName - Its name in the library. Without one, the next save asks for a name, so
   *   that it cannot write over the song that was open before.
   */
  replaceSong(song: Song, savedName?: string): void;
  /** Set the name of the open song in the library; null for none. */
  setSavedName(name: string | null): void;
  /** Play one short note with the instrument of the selected track. */
  previewNote(pitch: number): void;
  /** Make an id for a new part of the song. */
  newId(): string;
  /** Stop the playback and end the subscriptions. The store, player and engine stay. */
  dispose(): void;
}

/** What a session needs. The caller owns all of it. */
export interface SessionOptions {
  store: SongStore;
  /** Plays the song of the same store. */
  player: Player;
  engine: Engine;
  /** Default: random ids. */
  newId?: () => string;
}

/** Why a section cannot be where the user drops it. */
const PROBLEM_TEXTS: Record<NonNullable<SectionDrop["problem"]>, string> = {
  overlap: "There is already a section here.",
  "outside-song": "This does not fit in the song.",
};

/** Write a number of things, for example "2 notes"; null for none. */
function countText(count: number, kind: string): string | null {
  if (count === 0) return null;
  return count === 1 ? `1 ${kind}` : `${count} ${kind}s`;
}

/** Make a session for the song in a store. */
export function createSession(options: SessionOptions): Session {
  const { store, player, engine, newId = randomId } = options;
  const { getSong } = store;
  const keeper = createStateKeeper(store, player);
  const { getState, update, asOneChange } = keeper;
  const burstKeyFor = createBurstKeys();

  /** Show an error to the user. */
  function showError(text: string): void {
    update({ message: { text, isError: true } });
  }

  /** Do a change that the song can refuse. False if it did; the user then sees why. */
  function attempt(change: () => void): boolean {
    return asOneChange(() => {
      try {
        change();
      } catch (reason) {
        // Any other error is a mistake in the program, not in what the user wants.
        if (!(reason instanceof SongError)) throw reason;
        showError(reason.message);
        return false;
      }
      update({ message: null });
      return true;
    });
  }

  /** Give the gesture key for quick changes of one control; undefined for the rest. */
  function burstGesture(commands: SongCommand | SongCommand[]): string | undefined {
    const control = burstControl(commands);
    return control === null ? undefined : burstKeyFor(control);
  }

  /** Send commands to the store as one step. */
  function send(commands: SongCommand | SongCommand[], gesture?: string): boolean {
    return attempt(() => {
      store.dispatch(commands, { gesture: gesture ?? burstGesture(commands) });
    });
  }

  /** Show some bars, with the smallest move of the visible range. */
  function reveal(bars: BarRange): void {
    update({ range: revealRange(getState().range, bars, getSong().bars) });
  }

  /** Select a track. The selected notes are on the old one, so they go. */
  function selectTrack(trackId: string): void {
    const isKnown = getSong().tracks.some(({ id }) => id === trackId);
    if (isKnown && trackId !== getState().trackId) update({ trackId, notes: [] });
  }

  /** Select a track and show its roll. */
  function openTrack(trackId: string): void {
    asOneChange(() => {
      selectTrack(trackId);
      if (getState().trackId === trackId) update({ isTrackOpen: true });
    });
  }

  /** Select the instrument for the Instruments tab. */
  function selectInstrument(instrumentId: string): void {
    const isKnown = getSong().instruments.some(({ id }) => id === instrumentId);
    if (isKnown) update({ instrumentId });
  }

  /** Select notes in place of all that was selected. */
  function selectNotes(refs: readonly NoteRef[]): void {
    const { trackId, placementId } = getState();
    // Refs that are not correct can leave no notes. The placement then stays.
    const notes = fitNotes(refs, trackId, getSong());
    update({ notes, placementId: notes.length > 0 ? null : placementId });
  }

  /** Select a copy of a section in place of notes, and show it. */
  function selectPlacement(placementId: string | null): void {
    if (placementId === null) {
      update({ placementId, notes: [] });
      return;
    }
    const bars = barsOfPlacement(getSong(), placementId);
    if (!bars) return;
    asOneChange(() => {
      update({ placementId, notes: [] });
      reveal(bars);
    });
  }

  /** Turn the loop off, or on with the best bars that are known. */
  function toggleLoop(): void {
    const { loop, range } = getState();
    // The song can be too short now for the last loop.
    update({ loop: loop ? null : (fitLoop(keeper.lastLoop(), getSong()) ?? range) });
  }

  /** Start the playback at the start marker, or stop it. */
  function togglePlay(): void {
    if (player.isPlaying()) player.stop();
    else player.play(getState().startTick);
  }

  /** Do a drag of a section, select the result and tell what it replaced. */
  function drop(dropped: SectionDrop): void {
    if (dropped.problem) {
      showError(PROBLEM_TEXTS[dropped.problem]);
      return;
    }
    asOneChange(() => {
      let placementId: string | null = null;
      const isDone = attempt(() => {
        const result = dropCommands(getSong(), dropped, newId);
        store.dispatch(result.commands);
        placementId = result.placementId;
      });
      if (!isDone) return;
      selectPlacement(placementId);
      const replaced = [
        countText(dropped.covered.length, "note"),
        countText(dropped.coveredChords.length, "chord"),
      ].filter((part) => part !== null);
      if (replaced.length === 0) return;
      update({ message: { text: `Replaced ${replaced.join(" and ")}`, isError: false } });
    });
  }

  /** Copy the selected section to the next free place. */
  function copyAfter(mode: "link" | "independent"): void {
    const { placementId } = getState();
    if (placementId === null) return;
    const copied = copyDropAfter(getSong(), placementId, mode);
    if (copied) drop(copied);
    else showError("There is no free place after this section.");
  }

  /** Do an undo or a redo. A message about an earlier change is then not correct. */
  function moveInHistory(move: () => void): void {
    asOneChange(() => {
      move();
      update({ message: null });
    });
  }

  /** Open another song. The playback of the old one stops first. */
  function replaceSong(song: Song, savedName?: string): void {
    asOneChange(() => {
      player.stop();
      store.replaceSong(song);
      keeper.reset();
      if (savedName !== undefined) update({ savedName });
    });
  }

  /** Let the user hear a pitch on the selected track. */
  function previewNote(pitch: number): void {
    const song = getSong();
    const track = song.tracks.find(({ id }) => id === getState().trackId);
    // During playback, one more note would confuse.
    if (track && !player.isPlaying()) playPreview(engine, song, track, pitch);
  }

  /** End all that the session started. */
  function dispose(): void {
    player.stop();
    keeper.dispose();
  }

  return {
    getSong,
    getState,
    subscribe: keeper.subscribe,
    send,
    setTab: (tab) => update({ tab }),
    setTool: (tool) => update({ tool }),
    setGrid: (grid) => update({ grid }),
    setChord: (chord) => update({ chord, tool: "draw" }),
    setFollow: (follow) => update({ follow }),
    setRange: (range) => update({ range: clampRange(range, getSong().bars) }),
    reveal,
    selectTrack,
    openTrack,
    closeTrack: () => update({ isTrackOpen: false, notes: [] }),
    selectInstrument,
    selectNotes,
    selectPlacement,
    setStart: (startTick) => update({ startTick }),
    setLoop: (loop) => update({ loop }),
    toggleLoop,
    togglePlay,
    ...createNoteEditing({ getSong, keeper, send, selectNotes, newId }),
    ...createBarEditing({ getSong, keeper, send, newId }),
    drop,
    copyAfter,
    undo: () => moveInHistory(store.undo),
    redo: () => moveInHistory(store.redo),
    tell: (text) => update({ message: text === null ? null : { text, isError: false } }),
    replaceSong,
    setSavedName: (savedName) => update({ savedName }),
    previewNote,
    newId,
    dispose,
  };
}
