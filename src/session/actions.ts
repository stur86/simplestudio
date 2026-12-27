// All actions of the menus, with their shortcuts. The menu bar, the right-click menus
// and the keys use the same list.

import { widestLength, zoomIn, zoomOut, zoomOutFully } from "../editor/geometry.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { MenuItem } from "../ui/Menu.tsx";
import { isTyping, matchesShortcut, type KeyEventLike } from "../ui/shortcuts.ts";
import type { Session } from "./session.ts";

/** Where a new instrument goes. "song" means only into the song. */
export type InstrumentTarget =
  | { kind: "song" }
  | { kind: "track"; trackId: string }
  /** To a row of a drum track, by its index; null for a new row. */
  | { kind: "drum-row"; trackId: string; row: number | null }
  | { kind: "new-track" };

/** Actions that need more than the session: dialogs, files and other pages. */
export interface ActionHost {
  newSong(): void;
  /** Show the list of saved songs. */
  openSong(): void;
  /** Save under the present name, or ask for one. */
  saveSong(): void;
  saveSongAs(): void;
  /** Open a song from a file. */
  openFile(): void;
  /** Give the song to the user as a file. */
  downloadFile(): void;
  exportAudio(): void;
  importInstruments(): void;
  newInstrument(target: InstrumentTarget): void;
  /** Let the user add a track, with a menu at a place in pixels of the window. */
  addTrack(position?: { x: number; y: number }): void;
  /** Choose which tracks show behind the notes of which others. */
  showOverlays(): void;
  /** Rename the selected section. */
  renameSection(): void;
  showHelp(): void;
  /** Tell how to connect an AI agent; null if agents cannot use this page. */
  showAgentHelp: (() => void) | null;
  /** Leave the program; null if there is no homepage. */
  goHome: (() => void) | null;
}

/** One menu of the menu bar. */
export interface ActionMenu {
  label: string;
  items: MenuItem[];
}

/** The actions, as they are for the state of the session at one time. */
export interface Actions {
  /** The menus of the menu bar, in order. */
  menus: ActionMenu[];
  /** The items of the Track menu. */
  trackMenu: MenuItem[];
  /** The items of the Section menu. */
  sectionMenu: MenuItem[];
  /**
   * Run the enabled item that has the shortcut of a key event.
   *
   * @returns True if an item ran. The caller must then stop what the browser does.
   */
  handleKey(event: KeyEventLike): boolean;
}

/** Second shortcuts, by the shortcut that the menu shows. */
const SECOND_SHORTCUTS: Readonly<Record<string, string>> = {
  "Ctrl+Y": "Ctrl+Shift+Z",
  Delete: "Backspace",
};

/** Shortcuts that also work in a text field, because they have no use for the text. */
const SHORTCUTS_WHILE_TYPING: readonly string[] = ["Ctrl+S", "Ctrl+O"];

/** Make the actions for the present state. Call it again after each change of the session. */
export function createActions(session: Session, host: ActionHost): Actions {
  const trackMenu = trackItems(session, host);
  const sectionMenu = sectionItems(session, host);
  const menus: ActionMenu[] = [
    { label: "File", items: fileItems(host) },
    { label: "Edit", items: editItems(session) },
    { label: "View", items: viewItems(session, host) },
    { label: "Track", items: trackMenu },
    { label: "Section", items: sectionMenu },
    { label: "Play", items: playItems(session) },
    { label: "Help", items: helpItems(host) },
  ];
  const items = menus.flatMap((menu) => menu.items);
  return { menus, trackMenu, sectionMenu, handleKey: (event) => runShortcut(items, event) };
}

/** The items of the File menu. */
function fileItems(host: ActionHost): MenuItem[] {
  const { goHome } = host;
  const homeItems: MenuItem[] = goHome ? ["separator", { label: "Homepage", run: goHome }] : [];
  return [
    { label: "New song", run: () => host.newSong() },
    { label: "Open...", shortcut: "Ctrl+O", run: () => host.openSong() },
    { label: "Save", shortcut: "Ctrl+S", run: () => host.saveSong() },
    { label: "Save as...", run: () => host.saveSongAs() },
    "separator",
    { label: "Open file...", run: () => host.openFile() },
    { label: "Download file", run: () => host.downloadFile() },
    { label: "Export audio...", run: () => host.exportAudio() },
    "separator",
    { label: "Import instruments...", run: () => host.importInstruments() },
    ...homeItems,
  ];
}

/** The items of the Help menu. */
function helpItems(host: ActionHost): MenuItem[] {
  const { showAgentHelp } = host;
  return [
    { label: "Mouse and keys", run: () => host.showHelp() },
    ...(showAgentHelp ? [{ label: "Connect an agent...", run: showAgentHelp }] : []),
  ];
}

/** The items of the Edit menu. */
function editItems(session: Session): MenuItem[] {
  const { canUndo, canRedo, canPaste, notes, placementId, trackId, isTrackOpen } = session.getState();
  const isHidden = isSongHidden(session);
  const noNotes = isHidden || notes.length === 0;
  // These change or select notes, which a closed track does not let the user edit.
  const noTrack = isHidden || trackId === null || !isTrackOpen;
  const noSelection = noNotes && (isHidden || placementId === null);
  return [
    { label: "Undo", shortcut: "Ctrl+Z", disabled: !canUndo, run: () => session.undo() },
    { label: "Redo", shortcut: "Ctrl+Y", disabled: !canRedo, run: () => session.redo() },
    "separator",
    { label: "Cut", shortcut: "Ctrl+X", disabled: noNotes, run: () => session.cut() },
    { label: "Copy", shortcut: "Ctrl+C", disabled: noNotes, run: () => session.copy() },
    { label: "Paste", shortcut: "Ctrl+V", disabled: noTrack || !canPaste, run: () => session.paste() },
    { label: "Delete", shortcut: "Delete", disabled: noSelection, run: () => session.deleteSelection() },
    { label: "Select all", shortcut: "Ctrl+A", disabled: noTrack, run: () => session.selectAll() },
  ];
}

/** The items of the View menu. */
function viewItems(session: Session, host: ActionHost): MenuItem[] {
  const { tab, range } = session.getState();
  const { bars } = session.getSong();
  const isHidden = isSongHidden(session);
  const visibleBars = range.to - range.from;
  const isClosest = isHidden || visibleBars <= 1;
  const isWidest = isHidden || visibleBars >= widestLength(bars);
  return [
    { label: "Instruments", checked: tab === "instruments", run: () => session.setTab("instruments") },
    { label: "Song", checked: tab === "song", run: () => session.setTab("song") },
    "separator",
    {
      label: "Zoom in",
      shortcut: "Ctrl++",
      disabled: isClosest,
      run: () => session.setRange(zoomIn(range, bars)),
    },
    {
      label: "Zoom out",
      shortcut: "Ctrl+-",
      disabled: isWidest,
      run: () => session.setRange(zoomOut(range, bars)),
    },
    {
      label: "Full view",
      shortcut: "Ctrl+0",
      disabled: isWidest,
      run: () => session.setRange(zoomOutFully(range, bars)),
    },
    "separator",
    { label: "Overlays...", disabled: isHidden, run: () => host.showOverlays() },
  ];
}

/** The items of the Track menu. */
function trackItems(session: Session, host: ActionHost): MenuItem[] {
  const { tracks } = session.getSong();
  const { trackId } = session.getState();
  const isHidden = isSongHidden(session);
  const index = tracks.findIndex(({ id }) => id === trackId);
  const noTrack = isHidden || index < 0;
  const isFull = tracks.length >= SONG_LIMITS.tracks.max;

  /** Move the selected track to another index. */
  function moveTo(toIndex: number): void {
    if (trackId !== null) session.send({ type: "moveTrack", trackId, toIndex });
  }
  /** Add a copy of the selected track below it, and select the copy. */
  function duplicate(): void {
    if (trackId === null) return;
    const newTrackId = session.newId();
    if (session.send({ type: "duplicateTrack", trackId, newTrackId })) session.selectTrack(newTrackId);
  }
  /** Turn the selected chord track into notes. */
  function convert(): void {
    if (trackId !== null) session.send({ type: "convertChordTrack", trackId });
  }
  /** Delete the selected track. */
  function remove(): void {
    if (trackId !== null) session.send({ type: "removeTrack", trackId });
  }

  return [
    { label: "Add track...", disabled: isHidden || isFull, run: () => host.addTrack() },
    { label: "Move up", disabled: noTrack || index === 0, run: () => moveTo(index - 1) },
    {
      label: "Move down",
      disabled: noTrack || index === tracks.length - 1,
      run: () => moveTo(index + 1),
    },
    { label: "Duplicate track", disabled: noTrack || isFull, run: duplicate },
    "separator",
    {
      label: "Turn into note track",
      disabled: noTrack || tracks[index]?.chords === undefined,
      run: convert,
    },
    { label: "Delete track", disabled: noTrack, run: remove },
  ];
}

/** The items of the Section menu. */
function sectionItems(session: Session, host: ActionHost): MenuItem[] {
  const { placements } = session.getSong();
  const { placementId } = session.getState();
  const selected = placements.find(({ id }) => id === placementId);
  const copies = placements.filter(({ sectionId }) => sectionId === selected?.sectionId);
  const disabled = isSongHidden(session) || selected === undefined;

  /** Give the selected copy its own section. */
  function makeIndependent(): void {
    if (!selected) return;
    session.send({ type: "makeIndependent", placementId: selected.id, sectionId: session.newId() });
  }
  /** Remove the selected copy but keep its notes. */
  function freeNotes(): void {
    if (selected) session.send({ type: "removeBracket", placementId: selected.id });
  }
  /** Delete the selected copy with its notes. */
  function removeCopy(): void {
    if (selected) session.send({ type: "removePlacement", placementId: selected.id });
  }
  /** Delete all copies in one call, so that one undo brings them all back. */
  function removeAllCopies(): void {
    session.send(copies.map(({ id }) => ({ type: "removePlacement", placementId: id })));
  }

  return [
    { label: "Rename...", shortcut: "F2", disabled, run: () => host.renameSection() },
    {
      label: "Independent copy after",
      shortcut: "Ctrl+D",
      disabled,
      run: () => session.copyAfter("independent"),
    },
    {
      label: "Linked copy after",
      shortcut: "Ctrl+Shift+D",
      disabled,
      run: () => session.copyAfter("link"),
    },
    "separator",
    { label: "Make independent", disabled: disabled || copies.length === 1, run: makeIndependent },
    { label: "Turn into free notes", disabled, run: freeNotes },
    "separator",
    { label: "Delete this copy", disabled, run: removeCopy },
    { label: "Delete all copies", disabled, run: removeAllCopies },
  ];
}

/** The items of the Play menu. */
function playItems(session: Session): MenuItem[] {
  const { isPlaying, loop, follow } = session.getState();

  /** Move the start marker to the start of the song and show it. */
  function goToStart(): void {
    session.setStart(0);
    session.reveal({ from: 0, to: 1 });
  }

  return [
    { label: isPlaying ? "Stop" : "Play", shortcut: "Space", run: () => session.togglePlay() },
    { label: "Loop", shortcut: "L", checked: loop !== null, run: () => session.toggleLoop() },
    { label: "Follow playback", checked: follow, run: () => session.setFollow(!follow) },
    { label: "Back to start", shortcut: "Home", run: goToStart },
  ];
}

/** Tell if another tab covers the song. The user must not change what is not visible. */
function isSongHidden(session: Session): boolean {
  return session.getState().tab !== "song";
}

/** Run the enabled item that has the shortcut of a key event. Tell if there was one. */
function runShortcut(items: readonly MenuItem[], event: KeyEventLike): boolean {
  const typing = isTyping(event.target);
  for (const item of items) {
    if (item === "separator" || item.disabled || item.shortcut === undefined) continue;
    if (typing && !SHORTCUTS_WHILE_TYPING.includes(item.shortcut)) continue;
    if (!hasShortcut(event, item.shortcut)) continue;
    item.run();
    return true;
  }
  return false;
}

/** Tell if a key event is the shown shortcut of an item, or its second one. */
function hasShortcut(event: KeyEventLike, shortcut: string): boolean {
  const second = SECOND_SHORTCUTS[shortcut];
  return (
    matchesShortcut(event, shortcut) || (second !== undefined && matchesShortcut(event, second))
  );
}
