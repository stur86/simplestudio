// Tests the items of the menus, when they are disabled, and their keys, with a real session.
import { afterEach, describe, expect, test } from "bun:test";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createActions, type ActionHost } from "../../src/session/actions.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { createSongStore } from "../../src/song/store.ts";
import type { MenuItem } from "../../src/ui/Menu.tsx";
import type { KeyEventLike } from "../../src/ui/shortcuts.ts";
import { trackWith } from "../song/build.ts";
import { expectValidSong } from "../song/songRules.ts";

/** Ticks in one bar of 4 beats. */
const BAR = 96;
const PRESET = PRESETS[0]!.id;

type Item = Exclude<MenuItem, "separator">;

interface Setup {
  session: Session;
  /** The names of the host functions that were called, in order. */
  calls: string[];
  actions(): ReturnType<typeof createActions>;
}

const sessions: Session[] = [];

afterEach(() => {
  for (const session of sessions.splice(0)) session.dispose();
});

function build(...commands: SongCommand[]): Song {
  return commands.reduce(applyCommand, createSong({ bars: 16 }));
}

/**
 * 16 bars with the tracks "lead", "bass" and "pad". The lead has the placement "p1" of
 * the section "s1" in bars 0 and 1, with one note, and the free note "free" in bar 4.
 */
function exampleSong(): Song {
  const shape = { pitch: 60, length: 12, velocity: 0.5 };
  return build(
    ...trackWith("lead", PRESET),
    ...trackWith("bass", PRESET),
    ...trackWith("pad", PRESET),
    {
      type: "addNotes",
      trackId: "lead",
      notes: [
        { id: "inside", start: 0, ...shape },
        { id: "free", start: 4 * BAR, ...shape },
      ],
    },
    {
      type: "createSection",
      sectionId: "s1",
      placementId: "p1",
      trackIds: ["lead"],
      bar: 0,
      bars: 2,
    },
  );
}

function setUp(song: Song = exampleSong()): Setup {
  const engine = createFakeEngine();
  const store = createSongStore(song);
  // The timer never fires, so playback continues until something stops it.
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  const session = createSession({ store, player, engine, newId: () => `new${++count}` });
  sessions.push(session);

  const calls: string[] = [];
  const record = (name: keyof ActionHost) => () => void calls.push(name);
  const host: ActionHost = {
    newSong: record("newSong"),
    openSong: record("openSong"),
    saveSong: record("saveSong"),
    saveSongAs: record("saveSongAs"),
    openFile: record("openFile"),
    downloadFile: record("downloadFile"),
    exportAudio: record("exportAudio"),
    importInstruments: record("importInstruments"),
    newInstrument: record("newInstrument"),
    addTrack: record("addTrack"),
    showOverlays: record("showOverlays"),
    renameSection: record("renameSection"),
    harmony: { isOpen: false, toggle: record("harmony") },
    melody: { isOpen: false, toggle: record("melody") },
    showHelp: record("showHelp"),
    showTheme: record("showTheme"),
    loadExample: record("loadExample"),
    showAgentHelp: record("showAgentHelp"),
    goHome: record("goHome"),
  };
  return { session, calls, actions: () => createActions(session, host) };
}

function isItem(item: MenuItem): item is Item {
  return item !== "separator";
}

/** The items of one menu, without the separators. */
function itemsOf(setup: Setup, menu: string): Item[] {
  const found = setup.actions().menus.find(({ label }) => label === menu);
  if (!found) throw new Error(`There is no menu ${menu}.`);
  return found.items.filter(isItem);
}

function getItem(setup: Setup, menu: string, label: string): Item {
  const item = itemsOf(setup, menu).find((candidate) => candidate.label === label);
  if (!item) throw new Error(`There is no item ${label} in ${menu}.`);
  return item;
}

/** The labels of the disabled items of some menus, in order. */
function disabledIn(setup: Setup, ...menus: string[]): string[] {
  return menus.flatMap((menu) =>
    itemsOf(setup, menu)
      .filter(({ disabled }) => disabled)
      .map(({ label }) => label),
  );
}

function isDisabled(setup: Setup, menu: string, label: string): boolean {
  return getItem(setup, menu, label).disabled === true;
}

/** Make a key event. "Ctrl+" and "Shift+" at the start of the text are modifiers. */
function press(keys: string, target: EventTarget | null = null): KeyEventLike {
  const ctrlKey = keys.startsWith("Ctrl+");
  const rest = ctrlKey ? keys.slice("Ctrl+".length) : keys;
  const shiftKey = rest.startsWith("Shift+");
  const key = shiftKey ? rest.slice("Shift+".length) : rest;
  return { key, ctrlKey, shiftKey, metaKey: false, altKey: false, target };
}

const trackOrder = (session: Session) => session.getSong().tracks.map(({ id }) => id);
const placementIds = (session: Session) => session.getSong().placements.map(({ id }) => id);
const placementBars = (session: Session) => session.getSong().placements.map(({ bar }) => bar);
const freeStarts = (session: Session) => session.getSong().tracks[0]!.notes.map((n) => n.start);

const FREE_NOTE = { noteId: "free", placementId: null };

function selectFreeNote(session: Session): void {
  session.selectNotes([FREE_NOTE]);
}

function selectSection(session: Session): void {
  session.selectPlacement("p1");
}

/** Add the linked copy "p2" at bar 8 and select it. */
function selectSecondCopy(session: Session): void {
  session.send({ type: "placeSection", placementId: "p2", sectionId: "s1", bar: 8 });
  session.selectPlacement("p2");
}

/** What one item does. */
interface Case {
  menu: string;
  label: string;
  /** Texts for `press`. */
  keys?: string[];
  /** Bring the session to a state in which the item is enabled. */
  prepare?: (session: Session) => void;
  check: (setup: Setup) => void;
}

/** An item that only calls one function of the host. */
function hostCase(
  menu: string,
  label: string,
  name: keyof ActionHost,
  more: Pick<Case, "keys" | "prepare"> = {},
): Case {
  return { menu, label, ...more, check: ({ calls }) => expect(calls).toEqual([name]) };
}

const CASES: Case[] = [
  hostCase("File", "New song", "newSong"),
  hostCase("File", "Open...", "openSong", { keys: ["Ctrl+o"] }),
  hostCase("File", "Save", "saveSong", { keys: ["Ctrl+s"] }),
  hostCase("File", "Save as...", "saveSongAs"),
  hostCase("File", "Open file...", "openFile"),
  hostCase("File", "Download file", "downloadFile"),
  hostCase("File", "Export audio...", "exportAudio"),
  hostCase("File", "Import instruments...", "importInstruments"),
  hostCase("File", "Homepage", "goHome"),
  {
    menu: "Edit",
    label: "Undo",
    keys: ["Ctrl+z"],
    prepare: (session) => session.send({ type: "setTitle", title: "Changed" }),
    check: ({ session }) => expect(session.getSong().title).toBe("Untitled"),
  },
  {
    menu: "Edit",
    label: "Redo",
    keys: ["Ctrl+y", "Ctrl+Shift+Z"],
    prepare: (session) => {
      session.send({ type: "setTitle", title: "Changed" });
      session.undo();
    },
    check: ({ session }) => expect(session.getSong().title).toBe("Changed"),
  },
  {
    menu: "Edit",
    label: "Cut",
    keys: ["Ctrl+x"],
    prepare: selectFreeNote,
    check: ({ session }) => {
      expect(session.getState().canPaste).toBe(true);
      expect(freeStarts(session)).toEqual([]);
    },
  },
  {
    menu: "Edit",
    label: "Copy",
    keys: ["Ctrl+c"],
    prepare: selectFreeNote,
    check: ({ session }) => {
      expect(session.getState().canPaste).toBe(true);
      expect(freeStarts(session)).toEqual([4 * BAR]);
    },
  },
  {
    menu: "Edit",
    label: "Paste",
    keys: ["Ctrl+v"],
    prepare: (session) => {
      selectFreeNote(session);
      session.copy();
      session.setStart(5 * BAR);
    },
    check: ({ session }) => expect(freeStarts(session)).toEqual([4 * BAR, 5 * BAR]),
  },
  {
    menu: "Edit",
    label: "Delete",
    keys: ["Delete", "Backspace"],
    prepare: selectFreeNote,
    check: ({ session }) => {
      expect(freeStarts(session)).toEqual([]);
      expect(placementIds(session)).toEqual(["p1"]);
    },
  },
  {
    menu: "Edit",
    label: "Select all",
    keys: ["Ctrl+a"],
    check: ({ session }) =>
      expect(session.getState().notes.map(({ noteId }) => noteId).sort()).toEqual([
        "free",
        "inside",
      ]),
  },
  {
    menu: "View",
    label: "Song",
    prepare: (session) => session.setTab("instruments"),
    check: ({ session }) => expect(session.getState().tab).toBe("song"),
  },
  {
    menu: "View",
    label: "Instruments",
    check: ({ session }) => expect(session.getState().tab).toBe("instruments"),
  },
  {
    menu: "View",
    label: "Zoom in",
    keys: ["Ctrl++", "Ctrl+="],
    prepare: (session) => session.setRange({ from: 4, to: 8 }),
    check: ({ session }) => expect(session.getState().range).toEqual({ from: 4, to: 6 }),
  },
  {
    menu: "View",
    label: "Zoom out",
    keys: ["Ctrl+-"],
    prepare: (session) => session.setRange({ from: 4, to: 8 }),
    check: ({ session }) => expect(session.getState().range).toEqual({ from: 2, to: 10 }),
  },
  {
    menu: "View",
    label: "Full view",
    keys: ["Ctrl+0"],
    prepare: (session) => session.setRange({ from: 4, to: 8 }),
    check: ({ session }) => expect(session.getState().range).toEqual({ from: 0, to: 16 }),
  },
  hostCase("View", "Theme", "showTheme"),
  hostCase("View", "Overlays...", "showOverlays"),
  hostCase("Track", "Add track...", "addTrack"),
  {
    menu: "Track",
    label: "Move up",
    prepare: (session) => session.selectTrack("bass"),
    check: ({ session }) => {
      expect(trackOrder(session)).toEqual(["bass", "lead", "pad"]);
      expect(session.getState().trackId).toBe("bass");
    },
  },
  {
    menu: "Track",
    label: "Duplicate track",
    prepare: (session) => session.selectTrack("bass"),
    check: ({ session }) => {
      expect(trackOrder(session)).toEqual(["lead", "bass", "new1", "pad"]);
      expect(session.getState().trackId).toBe("new1");
    },
  },
  {
    menu: "Track",
    label: "Turn into note track",
    prepare: (session) => {
      session.send({ type: "addChordTrack", trackId: "chords", instrumentId: "lead" });
      session.selectTrack("chords");
    },
    check: ({ session }) => expect(session.getSong().tracks.at(-1)!.chords).toBeUndefined(),
  },
  {
    menu: "Track",
    label: "Move down",
    prepare: (session) => session.selectTrack("bass"),
    check: ({ session }) => {
      expect(trackOrder(session)).toEqual(["lead", "pad", "bass"]);
      expect(session.getState().trackId).toBe("bass");
    },
  },
  {
    menu: "Track",
    label: "Delete track",
    prepare: (session) => session.selectTrack("bass"),
    check: ({ session }) => expect(trackOrder(session)).toEqual(["lead", "pad"]),
  },
  hostCase("Section", "Rename...", "renameSection", { keys: ["F2"], prepare: selectSection }),
  {
    menu: "Section",
    label: "Independent copy after",
    keys: ["Ctrl+d"],
    prepare: selectSection,
    check: ({ session }) => {
      expect(placementBars(session)).toEqual([0, 2]);
      expect(session.getSong().sections).toHaveLength(2);
    },
  },
  {
    menu: "Section",
    label: "Linked copy after",
    keys: ["Ctrl+Shift+D"],
    prepare: selectSection,
    check: ({ session }) => {
      expect(placementBars(session)).toEqual([0, 2]);
      expect(session.getSong().sections).toHaveLength(1);
    },
  },
  {
    menu: "Section",
    label: "Make independent",
    prepare: selectSecondCopy,
    check: ({ session }) => {
      const [first, second] = session.getSong().placements;
      expect([first?.id, second?.id]).toEqual(["p1", "p2"]);
      expect(first?.sectionId).toBe("s1");
      expect(second?.sectionId).not.toBe("s1");
    },
  },
  {
    menu: "Section",
    label: "Turn into free notes",
    prepare: selectSection,
    check: ({ session }) => {
      expect(placementIds(session)).toEqual([]);
      expect(freeStarts(session)).toEqual([0, 4 * BAR]);
    },
  },
  {
    menu: "Section",
    label: "Delete this copy",
    prepare: selectSecondCopy,
    check: ({ session }) => {
      expect(placementIds(session)).toEqual(["p1"]);
      expect(freeStarts(session)).toEqual([4 * BAR]);
    },
  },
  {
    menu: "Section",
    label: "Delete all copies",
    prepare: selectSecondCopy,
    check: ({ session }) => {
      expect(session.getSong().sections).toEqual([]);
      expect(freeStarts(session)).toEqual([4 * BAR]);
    },
  },
  {
    menu: "Play",
    label: "Play",
    keys: [" "],
    check: ({ session }) => expect(session.getState().isPlaying).toBe(true),
  },
  {
    menu: "Play",
    label: "Stop",
    keys: [" "],
    prepare: (session) => session.togglePlay(),
    check: ({ session }) => expect(session.getState().isPlaying).toBe(false),
  },
  {
    menu: "Play",
    label: "Loop",
    keys: ["l"],
    check: ({ session }) => expect(session.getState().loop).toEqual({ from: 0, to: 8 }),
  },
  {
    menu: "Play",
    label: "Back to start",
    keys: ["Home"],
    prepare: (session) => {
      session.setStart(5 * BAR);
      session.setRange({ from: 4, to: 8 });
    },
    check: ({ session }) => {
      expect(session.getState().startTick).toBe(0);
      expect(session.getState().range).toEqual({ from: 0, to: 4 });
    },
  },
  hostCase("Tools", "Harmony navigator", "harmony"),
  hostCase("Tools", "Melody guesser", "melody"),
  hostCase("Help", "Load example song", "loadExample"),
  hostCase("Help", "Mouse and keys", "showHelp"),
  hostCase("AI", "Connect an agent...", "showAgentHelp"),
];

const KEY_CASES = CASES.flatMap((item) => (item.keys ?? []).map((keys) => ({ ...item, keys })));

describe("the menus", () => {
  test("have all items in order, with separators and shortcuts", () => {
    const shown = setUp()
      .actions()
      .menus.map(({ label, items }) => [
        label,
        ...items.map((item) =>
          isItem(item) ? [item.label, item.shortcut].filter(Boolean).join(" | ") : "-",
        ),
      ]);
    expect(shown).toEqual([
      ["File", "New song", "Open... | Ctrl+O", "Save | Ctrl+S", "Save as...", "-", "Open file...", "Download file", "Export audio...", "-", "Import instruments...", "-", "Homepage"],
      [
        "Edit",
        "Undo | Ctrl+Z",
        "Redo | Ctrl+Y",
        "-",
        "Cut | Ctrl+X",
        "Copy | Ctrl+C",
        "Paste | Ctrl+V",
        "Delete | Delete",
        "Select all | Ctrl+A",
      ],
      [
        "View",
        "Instruments",
        "Song",
        "Song Map",
        "-",
        "Zoom in | Ctrl++",
        "Zoom out | Ctrl+-",
        "Full view | Ctrl+0",
        "-",
        "Overlays...",
        "Theme",
      ],
      ["Track", "Add track...", "Move up", "Move down", "Duplicate track", "-", "Turn into note track", "Delete track"],
      [
        "Section",
        "Rename... | F2",
        "Independent copy after | Ctrl+D",
        "Linked copy after | Ctrl+Shift+D",
        "-",
        "Make independent",
        "Turn into free notes",
        "-",
        "Delete this copy",
        "Delete all copies",
      ],
      ["Bars", "Paste after", "Insert bar before", "Insert bar after", "Move earlier", "Move later"],
      ["Play", "Play | Space", "Loop | L", "Follow playback", "Back to start | Home"],
      ["Tools", "Harmony navigator", "Melody guesser"],
      ["AI", "Connect an agent..."],
      ["Help", "Mouse and keys", "Load example song"],
    ]);
  });

  test("trackMenu and sectionMenu show the same items as the Track and Section menus", () => {
    const { menus, trackMenu, sectionMenu } = setUp().actions();
    const shown = (items: MenuItem[] = []) =>
      items.map((item) => (isItem(item) ? { ...item, run: null } : item));
    const menu = (name: string) => shown(menus.find(({ label }) => label === name)?.items);
    expect(trackMenu.length).toBeGreaterThan(0);
    expect(shown(trackMenu)).toEqual(menu("Track"));
    expect(sectionMenu.length).toBeGreaterThan(0);
    expect(shown(sectionMenu)).toEqual(menu("Section"));
  });

  test.each(CASES)("$menu > $label is enabled and does its task", (item) => {
    const setup = setUp();
    item.prepare?.(setup.session);
    const { disabled, run } = getItem(setup, item.menu, item.label);
    expect(disabled ?? false).toBe(false);
    run();
    item.check(setup);
    expectValidSong(setup.session.getSong());
  });

  test("Delete removes the selected copy of a section if no notes are selected", () => {
    const setup = setUp();
    selectSection(setup.session);
    expect(isDisabled(setup, "Edit", "Delete")).toBe(false);
    getItem(setup, "Edit", "Delete").run();
    expect(placementIds(setup.session)).toEqual([]);
  });

  test("Delete all copies is one undo step", () => {
    const setup = setUp();
    selectSecondCopy(setup.session);
    const before = setup.session.getSong();
    getItem(setup, "Section", "Delete all copies").run();
    expect(placementIds(setup.session)).toEqual([]);
    setup.session.undo();
    expect(setup.session.getSong()).toEqual(before);
  });

  test("Loop turns off again", () => {
    const setup = setUp();
    setup.session.setLoop({ from: 1, to: 3 });
    getItem(setup, "Play", "Loop").run();
    expect(setup.session.getState()).toMatchObject({ loop: null });
  });

  test("keep the state of the time when createActions was called", () => {
    const setup = setUp();
    const labels = ({ menus }: ReturnType<typeof createActions>) =>
      menus.flatMap(({ items }) => items.filter(isItem).map(({ label }) => label));
    const old = setup.actions();
    setup.session.togglePlay();
    expect(labels(old)).toContain("Play");
    expect(labels(old)).not.toContain("Stop");
    expect(labels(setup.actions())).toContain("Stop");
  });
});

describe("checked", () => {
  /** The on-off items, with their present value. */
  function checkedItems(setup: Setup): Record<string, boolean> {
    const items = ["File", "Edit", "View", "Track", "Section", "Play", "Help"].flatMap((menu) =>
      itemsOf(setup, menu),
    );
    return Object.fromEntries(
      items.flatMap(({ label, checked }) => (checked === undefined ? [] : [[label, checked]])),
    );
  }

  test("only the tabs, Loop and Follow playback are on-off items", () => {
    expect(checkedItems(setUp())).toEqual({
      Song: true,
      "Song Map": false,
      Instruments: false,
      Loop: false,
      "Follow playback": true,
    });
  });

  test("they show the open tab and the loop", () => {
    const setup = setUp();
    setup.session.setTab("instruments");
    setup.session.setLoop({ from: 0, to: 2 });
    expect(checkedItems(setup)).toEqual({
      Song: false,
      "Song Map": false,
      Instruments: true,
      Loop: true,
      "Follow playback": true,
    });
  });
});

describe("disabled items", () => {
  test("without a history or a selection, most of Edit and all of Section", () => {
    const setup = setUp();
    expect(disabledIn(setup, "Edit")).toEqual(["Undo", "Redo", "Cut", "Copy", "Paste", "Delete"]);
    expect(disabledIn(setup, "Section")).toEqual([
      "Rename...",
      "Independent copy after",
      "Linked copy after",
      "Make independent",
      "Turn into free notes",
      "Delete this copy",
      "Delete all copies",
    ]);
  });

  test("Cut and Copy if only a copy of a section is selected", () => {
    const setup = setUp();
    selectSection(setup.session);
    expect(disabledIn(setup, "Edit")).toEqual(["Undo", "Redo", "Cut", "Copy", "Paste"]);
  });

  test("Make independent if the section has only one copy", () => {
    const setup = setUp();
    selectSection(setup.session);
    expect(disabledIn(setup, "Section")).toEqual(["Make independent"]);
  });

  test("Paste and Select all while all tracks are closed", () => {
    const setup = setUp();
    setup.session.selectAll();
    setup.session.copy();
    setup.session.closeTrack();
    expect(disabledIn(setup, "Edit")).toEqual(expect.arrayContaining(["Cut", "Copy", "Paste", "Select all"]));
    expect(disabledIn(setup, "Track")).not.toContain("Delete track");
  });

  test("Paste, Select all and the changes of a track without a track", () => {
    const setup = setUp(
      build(...trackWith("lead", PRESET), {
        type: "addNotes",
        trackId: "lead",
        notes: [{ id: "free", pitch: 60, start: 0, length: 12, velocity: 0.5 }],
      }),
    );
    selectFreeNote(setup.session);
    setup.session.copy();
    setup.session.send({ type: "removeTrack", trackId: "lead" });
    expect(setup.session.getState()).toMatchObject({ canPaste: true, trackId: null });
    expect(isDisabled(setup, "Edit", "Paste")).toBe(true);
    expect(isDisabled(setup, "Edit", "Select all")).toBe(true);
    expect(disabledIn(setup, "Track")).toEqual([
      "Move up",
      "Move down",
      "Duplicate track",
      "Turn into note track",
      "Delete track",
    ]);
  });

  test("Zoom in at one bar", () => {
    const setup = setUp();
    setup.session.setRange({ from: 3, to: 4 });
    expect(disabledIn(setup, "View")).toEqual(["Zoom in"]);
  });

  test("Zoom out and Full view when the whole song is visible", () => {
    const setup = setUp();
    setup.session.setRange({ from: 0, to: 16 });
    expect(disabledIn(setup, "View")).toEqual(["Zoom out", "Full view"]);
  });

  test("all zoom items for a song of one bar", () => {
    const setup = setUp(createSong({ bars: 1 }));
    expect(disabledIn(setup, "View")).toEqual(["Zoom in", "Zoom out", "Full view"]);
  });

  test("Add track at 16 tracks, but not at 15", () => {
    const tracks = (count: number) =>
      build(...Array.from({ length: count }, (_, index) => trackWith(`t${index}`, PRESET)).flat());
    expect(isDisabled(setUp(tracks(15)), "Track", "Add track...")).toBe(false);
    expect(isDisabled(setUp(tracks(16)), "Track", "Add track...")).toBe(true);
  });

  test("Move up at the first track and Move down at the last track", () => {
    const setup = setUp();
    setup.session.selectTrack("lead");
    expect(disabledIn(setup, "Track")).toEqual(["Move up", "Turn into note track"]);
    setup.session.selectTrack("pad");
    expect(disabledIn(setup, "Track")).toEqual(["Move down", "Turn into note track"]);
  });
});

describe("on the Song Map tab", () => {
  /** Open the tab with some selected bars. */
  function setUpMap(from: number, to: number): Setup {
    const setup = setUp();
    setup.session.setTab("map");
    setup.session.selectBars({ from, to });
    return setup;
  }

  test("the keys of the Edit menu change bars, not notes", () => {
    const setup = setUpMap(0, 2);
    selectFreeNote(setup.session);
    for (const [keys, bars] of [["Ctrl+c", 16], ["Ctrl+v", 16], ["Delete", 14], ["Ctrl+x", 13], ["Ctrl+v", 13]] as const) {
      setup.session.selectBars(keys === "Ctrl+x" ? { from: 0, to: 1 } : { from: 0, to: 2 });
      expect(setup.actions().handleKey(press(keys))).toBe(true);
      expect([keys, setup.session.getSong().bars]).toEqual([keys, bars]);
    }
    setup.actions().handleKey(press("Ctrl+a"));
    expect(setup.session.getState().selectedBars).toEqual({ from: 0, to: 13 });
    expect(disabledIn(setup, "Edit", "Bars")).toEqual(["Redo", "Cut", "Delete", "Move earlier", "Move later"]);
  });

  test("without selected bars, only Paste after is possible", () => {
    const setup = setUpMap(0, 1);
    setup.session.copyBars();
    setup.session.selectBars(null);
    expect(disabledIn(setup, "Edit", "Bars")).toEqual([
      "Undo", "Redo", "Cut", "Copy", "Paste", "Delete",
      "Insert bar before", "Insert bar after", "Move earlier", "Move later",
    ]);
  });

  test("the menu for bars has the items of Edit and Bars", () => {
    const { barMenu } = setUpMap(3, 5).actions();
    expect(barMenu.filter(isItem).map(({ label }) => label)).toEqual([
      "Cut", "Copy", "Paste", "Delete", "Select all",
      "Paste after", "Insert bar before", "Insert bar after", "Move earlier", "Move later",
    ]);
  });
});

describe("on the Instruments tab", () => {
  /** A state in which, on the Song tab, all items of Edit, View and Track are enabled. */
  function enableAll(session: Session): void {
    selectFreeNote(session);
    session.copy();
    session.send({ type: "setTitle", title: "First" });
    session.send({ type: "setTitle", title: "Second" });
    session.undo();
  }

  test("the items that change or show the song are disabled", () => {
    const setup = setUp();
    enableAll(setup.session);
    expect(disabledIn(setup, "Edit", "View")).toEqual([]);

    setup.session.setTab("instruments");
    expect(disabledIn(setup, "Edit", "View")).toEqual([
      "Cut",
      "Copy",
      "Paste",
      "Delete",
      "Select all",
      "Zoom in",
      "Zoom out",
      "Full view",
      "Overlays...",
    ]);
    expect(disabledIn(setup, "File", "Play", "Help")).toEqual([]);
  });

  test("all items of Track and Section are disabled", () => {
    const setup = setUp();
    setup.session.selectTrack("bass");
    selectSecondCopy(setup.session);
    expect(disabledIn(setup, "Track", "Section")).toEqual(["Turn into note track"]);

    setup.session.setTab("instruments");
    for (const menu of ["Track", "Section"]) {
      expect(disabledIn(setup, menu)).toEqual(itemsOf(setup, menu).map(({ label }) => label));
    }
  });

  test("the keys of disabled items do nothing", () => {
    const setup = setUp();
    selectFreeNote(setup.session);
    setup.session.setTab("instruments");
    const song = setup.session.getSong();
    const state = setup.session.getState();
    for (const keys of ["Delete", "Backspace", "Ctrl+x", "Ctrl+a", "Ctrl++", "Ctrl+0"]) {
      expect([keys, setup.actions().handleKey(press(keys))]).toEqual([keys, false]);
    }
    expect(setup.session.getSong()).toBe(song);
    expect(setup.session.getState()).toBe(state);
  });
});

describe("handleKey", () => {
  test.each(KEY_CASES)("'$keys' does $menu > $label", (item) => {
    const setup = setUp();
    item.prepare?.(setup.session);
    expect(setup.actions().handleKey(press(item.keys))).toBe(true);
    item.check(setup);
  });

  test("gives false for a key without an item", () => {
    const setup = setUp();
    const state = setup.session.getState();
    for (const keys of ["q", "Enter", "s", "Ctrl+Shift+S"]) {
      expect([keys, setup.actions().handleKey(press(keys))]).toEqual([keys, false]);
    }
    expect(setup.calls).toEqual([]);
    expect(setup.session.getState()).toBe(state);
  });

  test("gives false for the key of a disabled item", () => {
    const setup = setUp();
    for (const keys of ["F2", "Ctrl+d", "Ctrl+z", "Delete"]) {
      expect([keys, setup.actions().handleKey(press(keys))]).toEqual([keys, false]);
    }
    expect(setup.calls).toEqual([]);
  });

  test("while the user types, only Ctrl+S and Ctrl+O work", () => {
    const input = document.createElement("input");
    const worked = KEY_CASES.filter((item) => {
      const setup = setUp();
      item.prepare?.(setup.session);
      const song = setup.session.getSong();
      const state = setup.session.getState();
      const ran = setup.actions().handleKey(press(item.keys, input));
      expect(setup.calls).toHaveLength(ran ? 1 : 0);
      expect(setup.session.getSong()).toBe(song);
      expect(setup.session.getState()).toBe(state);
      return ran;
    });
    expect(worked.map(({ keys }) => keys)).toEqual(["Ctrl+o", "Ctrl+s"]);
  });

  test("on a focused button, Space plays and Enter stays with the button", () => {
    const setup = setUp();
    const button = document.createElement("button");
    expect(setup.actions().handleKey(press("Enter", button))).toBe(false);
    expect(setup.session.getState().isPlaying).toBe(false);
    expect(setup.actions().handleKey(press(" ", button))).toBe(true);
    expect(setup.session.getState().isPlaying).toBe(true);
  });
});
