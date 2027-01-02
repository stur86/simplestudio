// Tests SongTab: how the map, the ruler and the tracks are connected to a real session.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import type { BarRange } from "../../src/editor/geometry.ts";
import { trackName } from "../../src/editor/labels.ts";
import { SongTab } from "../../src/editor/SongTab.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createActions, type ActionHost } from "../../src/session/actions.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { useSession } from "../../src/session/useSession.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { createSongStore } from "../../src/song/store.ts";
import { trackWith } from "../song/build.ts";
import { deepFreeze } from "../song/songRules.ts";

/** Ticks in a bar of 4 beats. */
const BAR = 96;
const SONG_BARS = 16;
const TRACK_IDS = ["lead", "bass", "drums"];
/** The horizontal place of the ruler, the lanes and the notes. With 8 bars, a bar is 100 px. */
const MUSIC = { left: 200, width: 800 };
/** The map shows the whole song, so a bar is 50 px. */
const MAP = { left: 0, width: 800 };
const ROW_HEIGHT = 100;
const LANE_HEIGHT = 20;
const ROLL_TOP = 100;
/** Pitches that a roll shows for the notes of these tests: A0 to C8. */
const ROLL_PITCHES = { low: 21, high: 108 };

const VERSE = "Section A, copy 1 of 1";
const RIFF = "Section B, copy 1 of 1";
const SECTION_HINT = "Ctrl: independent copy. Shift: linked copy. Escape: cancel.";

const noteAt = (id: string, bar: number, pitch: number) => ({
  id,
  pitch,
  start: bar * BAR,
  length: 24,
  velocity: 0.5,
});

/**
 * Make a frozen song of 16 bars.
 *
 *   lead:  notes in bars 0 and 6; section B ("riff", 1 bar) at bar 2
 *   bass:  a note in bar 5; section A ("verse", 2 bars) at bar 1
 *   drums: a note in bar 5; the same copy of section A
 */
function makeSong(): Song {
  const commands: SongCommand[] = [
    ...trackWith("lead", "kick"),
    ...trackWith("bass", "snare"),
    ...trackWith("drums", "tom"),
    { type: "addNotes", trackId: "lead", notes: [noteAt("l1", 0, 60), noteAt("l2", 6, 64)] },
    { type: "addNotes", trackId: "bass", notes: [noteAt("b1", 5, 40)] },
    { type: "addNotes", trackId: "drums", notes: [noteAt("d1", 5, 45)] },
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["bass", "drums"],
      bar: 1,
      bars: 2,
    },
    {
      type: "createSection",
      sectionId: "riff",
      placementId: "riff-1",
      trackIds: ["lead"],
      bar: 2,
      bars: 1,
    },
  ];
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars: SONG_BARS })));
}

const openSessions: Session[] = [];

afterEach(() => {
  cleanup();
  for (const session of openSessions.splice(0)) session.dispose();
});

/** Render the tab as the application does: the menus are made again after each change. */
function setUp(song: Song = makeSong()) {
  const engine = createFakeEngine();
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  const session = createSession({ store, player, engine, newId: () => `new${++count}` });
  openSessions.push(session);

  const host = {
    newSong: mock(() => {}),
    openSong: mock(() => {}),
    saveSong: mock(() => {}),
    saveSongAs: mock(() => {}),
    openFile: mock(() => {}),
    downloadFile: mock(() => {}),
    exportAudio: mock(() => {}),
    importInstruments: mock(() => {}),
    newInstrument: mock((_target: Parameters<ActionHost["newInstrument"]>[0]) => {}),
    addTrack: mock((_position?: { x: number; y: number }) => {}),
    showOverlays: mock(() => {}),
    renameSection: mock(() => {}),
    harmony: { isOpen: false, toggle: mock(() => {}) },
    melody: { isOpen: false, toggle: mock(() => {}) },
    showHelp: mock(() => {}),
    showTheme: mock(() => {}),
    loadExample: mock(() => {}),
    showAgentHelp: mock(() => {}),
    goHome: mock(() => {}),
  } satisfies ActionHost;
  /** Each call of onHint. */
  const hints: (string | null)[] = [];
  const onHint = (hint: string | null) => void hints.push(hint);

  function Harness() {
    useSession(session);
    const { trackMenu, sectionMenu } = createActions(session, host);
    return (
      <EngineProvider engine={engine}>
        <SongTab
          session={session}
          player={player}
          host={host}
          trackMenu={trackMenu}
          sectionMenu={sectionMenu}
          onHint={onHint}
        />
      </EngineProvider>
    );
  }

  const { unmount } = render(<Harness />);
  layOut();
  return { session, engine, host, hints, unmount, state: () => session.getState() };
}

/** Give an element a fixed place, because happy-dom has no layout. */
function place(element: Element, left: number, top: number, width: number, height: number): void {
  element.getBoundingClientRect = () => new DOMRect(left, top, width, height);
}

/** Place all parts. Call it again after a change that makes new elements. */
function layOut(): void {
  const { left, width } = MUSIC;
  for (const map of screen.queryAllByTestId("song-map")) place(map, MAP.left, 0, MAP.width, 50);
  for (const ruler of screen.queryAllByTestId("time-ruler")) place(ruler, left, 0, width, 20);
  rows().forEach((row, index) => {
    const top = index * ROW_HEIGHT;
    place(row, 0, top, left + width, ROW_HEIGHT);
    place(within(row).getByTestId("section-lane"), left, top, width, LANE_HEIGHT);
    for (const strip of row.querySelectorAll(".ss-track-strip")) {
      place(strip, left, top + LANE_HEIGHT, width, ROW_HEIGHT - LANE_HEIGHT);
    }
  });
  const { low, high } = ROLL_PITCHES;
  for (const surface of screen.queryAllByTestId("roll-surface")) {
    place(surface, left, ROLL_TOP, width, (high - low + 1) * rowHeight());
  }
}

/** All track rows, from top to bottom. */
function rows(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>("[data-track-row]")];
}

function row(trackId: string): HTMLElement {
  const found = rows().find((element) => element.dataset.trackRow === trackId);
  if (!found) throw new Error(`There is no row for ${trackId}.`);
  return found;
}

function lane(trackId: string): HTMLElement {
  return within(row(trackId)).getByTestId("section-lane");
}

function strip(trackId: string): HTMLElement {
  return within(row(trackId)).getByRole("group", { name: /^Track strip: / });
}

function roll(): HTMLElement {
  return screen.getByRole("group", { name: /^Piano roll: / });
}

/** The height of one pitch of the roll in pixels. */
function rowHeight(): number {
  return parseFloat(roll().style.getPropertyValue("--ss-row-height"));
}

function controls(trackId: string): HTMLElement {
  return within(row(trackId)).getByRole("group", { name: /^Track \d+: / });
}

/** The button of a section in the lane of a track. */
function sectionButton(trackId: string, name: string): HTMLElement {
  return within(lane(trackId)).getByRole("button", { name });
}

/** The middle of a bar, if the range is the first 8 bars. */
function xOf(bar: number): number {
  return MUSIC.left + (bar + 0.5) * 100;
}

/** The middle of the lane of a track. */
function yOf(trackId: string): number {
  return TRACK_IDS.indexOf(trackId) * ROW_HEIGHT + LANE_HEIGHT / 2;
}

/** The middle of the row of a pitch in the roll. */
function yOfPitch(pitch: number): number {
  return ROLL_TOP + (ROLL_PITCHES.high - pitch + 0.5) * rowHeight();
}

const POINTER = { pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0 };

function press(element: Element, clientX: number, clientY = 0): void {
  fireEvent.pointerDown(element, { ...POINTER, buttons: 1, clientX, clientY });
}

/** Move the pointer. The event bubbles from the body to the window. */
function moveTo(clientX: number, clientY = 0): void {
  fireEvent.pointerMove(document.body, { ...POINTER, button: -1, buttons: 1, clientX, clientY });
}

function release(clientX: number, clientY = 0): void {
  fireEvent.pointerUp(document.body, { ...POINTER, buttons: 0, clientX, clientY });
}

/** Start to drag the section on bass and drums to bar 4, where it covers two notes. */
function dragVerse(): void {
  press(sectionButton("bass", VERSE), xOf(1), yOf("bass"));
  moveTo(xOf(4), yOf("bass"));
}

/** The text of the preview in each row; null for a row without a preview. */
function previewTexts(): (string | null)[] {
  return rows().map((element) => element.querySelector(".ss-drop-preview")?.textContent ?? null);
}

/** The keys of the notes that show as covered. */
function markedKeys(): (string | null)[] {
  const marked = [...document.querySelectorAll(".ss-note.is-marked")];
  return marked.map((element) => element.getAttribute("data-note-key")).sort();
}

interface WheelInit {
  /** 0 for pixels (default), 1 for lines. */
  deltaMode?: number;
  deltaX?: number;
  deltaY?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
}

/** Turn the wheel at a fraction of the width of the music. Tells if the browser may react. */
function wheel(element: Element, init: WheelInit, fraction = 0.5): { defaultPrevented: boolean } {
  const { deltaX = 0, deltaY = 0, ctrlKey = false, metaKey = false, shiftKey = false, deltaMode = 0 } = init;
  const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX, deltaY });
  // The WheelEvent of happy-dom does not have the fields of a mouse event.
  const mouse = { clientX: MUSIC.left + fraction * MUSIC.width, clientY: 50, ctrlKey, metaKey, shiftKey, deltaMode };
  for (const [key, value] of Object.entries(mouse)) Object.defineProperty(event, key, { value });
  fireEvent(element, event);
  return event;
}

/** Choose an entry of the instrument list of a track by its text. */
function chooseInstrument(trackId: string, text: string): void {
  const select = within(row(trackId)).getByRole("combobox");
  const option = within(select).getByRole<HTMLOptionElement>("option", { name: text });
  fireEvent.change(select, { target: { value: option.value } });
}

/** The labels of the items of the open menu. */
function menuLabels(menu: HTMLElement): (string | null)[] {
  return within(menu).getAllByRole("menuitem").map((item) => item.getAttribute("aria-label") ?? item.textContent);
}

function setRange(session: Session, range: BarRange): void {
  act(() => session.setRange(range));
}

describe("layout", () => {
  test("shows the map, the ruler, a row for each track and the button, in this order", () => {
    setUp();
    expect(rows().map((element) => element.dataset.trackRow)).toEqual(TRACK_IDS);
    const parts = [
      screen.getByTestId("song-map"),
      screen.getByTestId("time-ruler"),
      ...rows(),
      screen.getByRole("button", { name: "Add track" }),
    ];
    parts.slice(1).forEach((part, index) => {
      const isAfter = parts[index]!.compareDocumentPosition(part) & Node.DOCUMENT_POSITION_FOLLOWING;
      expect(isAfter).toBeTruthy();
    });
  });

  test("gives each row its controls and its lane, and only the selected one a roll", () => {
    const { session } = setUp();
    act(() => session.selectTrack("bass"));
    session.getSong().tracks.forEach((track, index) => {
      const name = trackName(session.getSong(), track);
      const inRow = within(row(track.id));
      const isSelected = track.id === "bass";
      expect(inRow.getByRole("group", { name: `Track ${index + 1}: ${name}` })).toBeTruthy();
      expect(inRow.getByRole("group", { name: `Sections of ${name}` })).toBeTruthy();
      expect(inRow.queryAllByRole("group", { name: `Piano roll: ${name}` })).toHaveLength(isSelected ? 1 : 0);
      expect(inRow.queryAllByRole("group", { name: `Track strip: ${name}` })).toHaveLength(isSelected ? 0 : 1);
      expect(row(track.id).classList.contains("ss-track-row")).toBe(true);
      expect(row(track.id).classList.contains("is-selected")).toBe(isSelected);
      expect(controls(track.id).classList.contains("is-selected")).toBe(isSelected);
    });
  });

  test("all tracks can be closed, and then a press on a strip opens its track", () => {
    const { session, state } = setUp();
    const rolls = () => screen.queryAllByRole("group", { name: /^Piano roll/ });
    fireEvent.click(screen.getByRole("button", { name: "Close track 1" }));
    expect(rolls()).toHaveLength(0);
    expect(screen.getAllByRole("group", { name: /^Track strip/ })).toHaveLength(TRACK_IDS.length);
    expect(row("lead").classList.contains("is-selected")).toBe(true);

    // The menu and the lane work on a closed track.
    act(() => session.selectTrack("bass"));
    expect(state().trackId).toBe("bass");
    expect(rolls()).toHaveLength(0);

    fireEvent.pointerDown(within(row("drums")).getByRole("group", { name: /^Track strip/ }));
    expect(state()).toMatchObject({ trackId: "drums", isTrackOpen: true });
    expect(rolls()).toHaveLength(1);
  });

  test("shows only a text and the button without tracks", () => {
    const { host } = setUp(createSong({ bars: SONG_BARS }));
    expect(screen.getByText("Add a track to start.")).toBeTruthy();
    expect(screen.queryByTestId("song-map")).toBeNull();
    expect(screen.queryByTestId("time-ruler")).toBeNull();
    expect(rows()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Add track" }));
    expect(host.addTrack).toHaveBeenCalledTimes(1);
  });

  test("works after the first track comes, and after the last one goes", () => {
    const { session, state } = setUp(createSong({ bars: SONG_BARS }));
    act(() => void session.send(trackWith("lead", "kick")));
    layOut();
    expect(screen.queryByText("Add a track to start.")).toBeNull();
    wheel(lane("lead"), { ctrlKey: true, deltaY: -100 }, 0);
    expect(state().range).toEqual({ from: 0, to: 4 });
    act(() => void session.send({ type: "removeTrack", trackId: "lead" }));
    expect(screen.getByText("Add a track to start.")).toBeTruthy();
    expect(rows()).toEqual([]);
  });

  test("the button calls the host with its lower left corner", () => {
    const { host } = setUp();
    const button = screen.getByRole("button", { name: "Add track" });
    place(button, 10, 700, 90, 30);
    fireEvent.click(button);
    expect(host.addTrack.mock.calls).toEqual([[{ x: 10, y: 730 }]]);
  });

  test("the button is disabled only at 16 tracks", () => {
    const { session } = setUp();
    const button = () => screen.getByRole<HTMLButtonElement>("button", { name: "Add track" });
    const add = (trackId: string): SongCommand => ({ type: "addTrack", trackId, instrumentId: "lead" });
    act(() => void session.send(Array.from({ length: 12 }, (_, i) => add(`t${i + 4}`))));
    expect(button().disabled).toBe(false);
    act(() => void session.send(add("t16")));
    expect(button().disabled).toBe(true);
  });
});

describe("map and ruler", () => {
  test("a drag over the map changes the visible bars", () => {
    const { state } = setUp();
    press(screen.getByTestId("song-map"), MAP.left + 8.5 * 50);
    moveTo(MAP.left + 11.5 * 50);
    release(MAP.left + 11.5 * 50);
    expect(state().range).toEqual({ from: 8, to: 12 });
  });

  test("a click on the ruler sets the start, and the marker shows it", () => {
    const { state } = setUp();
    expect(screen.getByTestId("start-marker").style.getPropertyValue("--ss-x")).toBe("0%");
    press(screen.getByTestId("time-ruler"), xOf(4));
    release(xOf(4));
    expect(state().startTick).toBe(4.5 * BAR);
    const x = screen.getByTestId("start-marker").style.getPropertyValue("--ss-x");
    expect(parseFloat(x)).toBeCloseTo((4.5 / 8) * 100);
  });

  test("a drag over the ruler sets the loop, and the marker stays", () => {
    const { state } = setUp();
    press(screen.getByTestId("time-ruler"), xOf(2));
    moveTo(xOf(3));
    release(xOf(3));
    expect(state().loop).toEqual({ from: 2, to: 4 });
    const { style } = screen.getByTestId("loop-marker");
    expect(parseFloat(style.getPropertyValue("--ss-x"))).toBeCloseTo(25);
    expect(parseFloat(style.getPropertyValue("--ss-w"))).toBeCloseTo(25);
  });

  test("a playhead is in the map, the ruler and each row, each with its own range", () => {
    const { session } = setUp();
    setRange(session, { from: 4, to: 8 });
    act(() => {
      session.setStart(5 * BAR);
      session.togglePlay();
    });
    const xIn = (element: HTMLElement) => {
      const line = within(element).getByTestId("playhead");
      return line.hidden ? null : parseFloat(line.style.transform.replace("translateX(", ""));
    };
    expect(xIn(screen.getByTestId("song-map"))).toBeCloseTo((5 / SONG_BARS) * 100);
    expect(xIn(screen.getByTestId("time-ruler"))).toBeCloseTo(25);
    for (const element of rows()) expect(xIn(element)).toBeCloseTo(25);
    expect(screen.getAllByTestId("playhead")).toHaveLength(2 + TRACK_IDS.length);
  });
});

describe("track controls", () => {
  test("a press on the controls or on a strip selects the track", () => {
    const { state } = setUp();
    fireEvent.pointerDown(controls("bass"), POINTER);
    expect(state().trackId).toBe("bass");
    fireEvent.pointerDown(strip("drums"), POINTER);
    expect(state().trackId).toBe("drums");
  });

  test("the mix and the instrument change the song", () => {
    const { session } = setUp();
    fireEvent.click(screen.getByRole("button", { name: "Mute track 2" }));
    const { instruments } = session.getSong();
    chooseInstrument("bass", instruments.find(({ id }) => id === "drums")!.name);
    expect(session.getSong().tracks[1]).toMatchObject({ id: "bass", muted: true, instrumentId: "drums" });
  });

  test("'Edit instrument...' opens the instrument of that track on the other tab", () => {
    const { state } = setUp();
    chooseInstrument("bass", "Edit instrument...");
    expect(state()).toMatchObject({ tab: "instruments", instrumentId: "bass" });
  });

  test("'New instrument...' asks the host for an instrument for that track", () => {
    const { session, host } = setUp();
    const before = session.getSong();
    chooseInstrument("bass", "New instrument...");
    expect(host.newInstrument.mock.calls).toEqual([[{ kind: "track", trackId: "bass" }]]);
    expect(session.getSong()).toBe(before);
  });
});

describe("roll", () => {
  test("a drag draws one note as one undo step, selects it and plays it", () => {
    const { session, engine, state } = setUp();
    const before = session.getSong();
    const x = MUSIC.left + 300;
    const y = yOfPitch(72);
    press(screen.getByTestId("roll-surface"), x + 1, y);
    moveTo(x + 25, y);
    moveTo(x + 50, y);
    release(x + 50, y);
    const { notes } = session.getSong().tracks[0]!;
    const drawn = notes.find(({ pitch }) => pitch === 72);
    expect(drawn).toMatchObject({ start: 3 * BAR, length: BAR / 2 });
    expect(notes).toHaveLength(3);
    expect(state().notes).toEqual([{ noteId: drawn!.id, placementId: null }]);
    expect(roll().querySelector("[data-selected]")?.getAttribute("data-note-key")).toBe(drawn!.id);
    expect(engine.notes.map(({ note }) => note.pitch)).toEqual([72]);
    act(() => session.undo());
    expect(session.getSong()).toEqual(before);
  });

  test("uses the grid of the session", () => {
    const { session } = setUp();
    act(() => session.setGrid("1/4"));
    const x = MUSIC.left + 340;
    press(screen.getByTestId("roll-surface"), x, yOfPitch(72));
    release(x, yOfPitch(72));
    const drawn = session.getSong().tracks[0]!.notes.find(({ pitch }) => pitch === 72);
    expect(drawn).toMatchObject({ start: 3 * BAR + 24, length: 24 });
  });

  test("uses the tool of the session", () => {
    const { session, state } = setUp();
    const before = session.getSong();
    act(() => session.setTool("select"));
    press(screen.getByTestId("roll-surface"), MUSIC.left + 590, yOfPitch(66));
    moveTo(MUSIC.left + 650, yOfPitch(62));
    release(MUSIC.left + 650, yOfPitch(62));
    expect(state().notes).toEqual([{ noteId: "l2", placementId: null }]);
    expect(session.getSong()).toBe(before);
  });

  test.each([
    [1, "20px"],
    [2, "20px"],
    [3, "14px"],
  ])("with %i visible bars, a row has %s", (bars, height) => {
    const { session } = setUp();
    setRange(session, { from: 0, to: bars });
    expect(roll().style.getPropertyValue("--ss-row-height")).toBe(height);
  });

  test("shows the overlays of the track as ghosts", () => {
    const { session } = setUp();
    expect(document.querySelectorAll(".ss-ghost-notes")).toHaveLength(0);
    act(() => void session.send({ type: "setOverlays", trackId: "lead", overlayIds: ["bass", "drums"] }));
    expect(roll().querySelectorAll(".ss-ghost-notes")).toHaveLength(2);
  });
});

describe("drag in a lane", () => {
  test("shows the selected section", () => {
    const { session } = setUp();
    act(() => session.selectPlacement("riff-1"));
    expect(sectionButton("lead", RIFF).getAttribute("aria-pressed")).toBe("true");
    expect(sectionButton("bass", VERSE).getAttribute("aria-pressed")).toBe("false");
  });

  test("shows a preview on each track of the section, with one label, until the release", () => {
    const { session, state } = setUp();
    dragVerse();
    // The press selected the track, so its strip became a roll during the drag.
    expect(state().trackId).toBe("bass");
    expect(previewTexts()).toEqual([null, "Move", ""]);
    expect(sectionButton("drums", VERSE).closest(".is-moving")).not.toBeNull();
    release(xOf(4), yOf("bass"));
    expect(previewTexts()).toEqual([null, null, null]);
    const { placements } = session.getSong();
    expect(placements.find(({ id }) => id === "verse-1")?.bar).toBe(4);
  });

  test("marks the notes that the section would cover, on all its tracks", () => {
    setUp();
    dragVerse();
    expect(markedKeys()).toEqual(["b1", "d1"]);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(markedKeys()).toEqual([]);
    expect(previewTexts()).toEqual([null, null, null]);
  });

  test("makes a section over several rows, without a hint", () => {
    const { session, hints } = setUp();
    press(lane("lead"), xOf(6), yOf("lead"));
    moveTo(xOf(7), yOf("bass"));
    expect(previewTexts()).toEqual(["New section, 2 bars", "", null]);
    release(xOf(7), yOf("bass"));
    const { placements, sections } = session.getSong();
    const created = sections.find(({ id }) => id !== "verse" && id !== "riff");
    expect(created?.bars).toBe(2);
    expect(created?.parts.map(({ trackId }) => trackId)).toEqual(["lead", "bass"]);
    expect(placements.find(({ sectionId }) => sectionId === created?.id)?.bar).toBe(6);
    expect(hints.filter((hint) => hint !== null)).toEqual([]);
  });

  test.each<[string, (unmount: () => void) => void]>([
    ["the release", () => release(xOf(4), yOf("bass"))],
    ["Escape", () => void fireEvent.keyDown(document.body, { key: "Escape" })],
    ["the unmount of the tab", (unmount) => unmount()],
  ])("tells the keys during the drag of a section, until %s", (_, end) => {
    const { hints, unmount } = setUp();
    press(sectionButton("bass", VERSE), xOf(1), yOf("bass"));
    expect(hints.filter((hint) => hint !== null)).toEqual([]);
    moveTo(xOf(4), yOf("bass"));
    expect(hints.at(-1)).toBe(SECTION_HINT);
    end(unmount);
    expect(hints.at(-1)).toBeNull();
  });
});

describe("menus", () => {
  test("a right click on a section opens the section menu for it", () => {
    const { session, state } = setUp();
    fireEvent.contextMenu(sectionButton("bass", VERSE), { button: 2, clientX: 320, clientY: 110 });
    expect(state()).toMatchObject({ trackId: "bass", placementId: "verse-1" });
    const menu = screen.getByRole("menu", { name: "Section" });
    expect(menu.style.getPropertyValue("--ss-x")).toBe("320px");
    expect(menu.style.getPropertyValue("--ss-y")).toBe("110px");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete this copy" }));
    expect(session.getSong().placements.map(({ id }) => id)).toEqual(["riff-1"]);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  test("a right click on track controls opens the track menu for that track", () => {
    const { session } = setUp();
    fireEvent.contextMenu(controls("bass"), { button: 2, clientX: 50, clientY: 130 });
    const menu = screen.getByRole("menu", { name: "Track" });
    expect(menu.style.getPropertyValue("--ss-x")).toBe("50px");
    expect(menu.style.getPropertyValue("--ss-y")).toBe("130px");
    expect(menuLabels(menu)).toEqual([
      "Add track...",
      "Move up",
      "Move down",
      "Duplicate track",
      "Turn into note track",
      "Delete track",
    ]);
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Move up" }));
    expect(session.getSong().tracks.map(({ id }) => id)).toEqual(["bass", "lead", "drums"]);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  test("Escape closes the menu", () => {
    setUp();
    fireEvent.contextMenu(controls("bass"), { button: 2, clientX: 50, clientY: 130 });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("wheel over the music", () => {
  const PLACES: [string, () => HTMLElement][] = [
    ["a lane", () => lane("lead")],
    ["a strip", () => strip("bass")],
    ["the roll", () => screen.getByTestId("roll-surface")],
  ];

  test.each(PLACES)("Ctrl zooms in around the pointer, over %s", (_, find) => {
    const { session, state } = setUp();
    setRange(session, { from: 4, to: 12 });
    const event = wheel(find(), { ctrlKey: true, deltaY: -100 }, 0.75);
    // Bar 10 is under the pointer and stays there.
    expect(state().range).toEqual({ from: 7, to: 11 });
    expect(event.defaultPrevented).toBe(true);
  });

  test("Cmd and a turn towards the user zooms out around the pointer", () => {
    const { session, state } = setUp();
    setRange(session, { from: 4, to: 8 });
    const event = wheel(lane("lead"), { metaKey: true, deltaY: 100 }, 0.75);
    expect(state().range).toEqual({ from: 1, to: 9 });
    expect(event.defaultPrevented).toBe(true);
  });

  test.each<[string, WheelInit, BarRange, BarRange]>([
    ["Shift, a quarter later", { shiftKey: true, deltaY: 100 }, { from: 4, to: 12 }, { from: 6, to: 14 }],
    ["Shift, a quarter earlier", { shiftKey: true, deltaY: -100 }, { from: 4, to: 12 }, { from: 2, to: 10 }],
    ["sideways, a quarter later", { deltaX: 100 }, { from: 4, to: 12 }, { from: 6, to: 14 }],
    ["sideways, a quarter earlier", { deltaX: -100 }, { from: 4, to: 12 }, { from: 2, to: 10 }],
    ["at least 1 bar", { shiftKey: true, deltaY: 100 }, { from: 4, to: 6 }, { from: 5, to: 7 }],
  ])("moves the range: %s", (_, init, before, after) => {
    const { session, state } = setUp();
    setRange(session, before);
    wheel(strip("bass"), init);
    expect(state().range).toEqual(after);
  });

  test("the small events of a touchpad make one step together", () => {
    const { session, state } = setUp();
    setRange(session, { from: 4, to: 12 });
    for (let i = 0; i < 4; i++) {
      expect(wheel(strip("bass"), { ctrlKey: true, deltaY: -10 }).defaultPrevented).toBe(true);
    }
    expect(state().range).toEqual({ from: 4, to: 12 });
    for (let i = 0; i < 3; i++) wheel(strip("bass"), { ctrlKey: true, deltaY: -10 });
    expect(state().range).toEqual({ from: 6, to: 10 });
  });

  test("a turn the other way does not first take back the small events", () => {
    const { session, state } = setUp();
    setRange(session, { from: 4, to: 12 });
    for (let i = 0; i < 4; i++) wheel(strip("bass"), { deltaX: -10 });
    for (let i = 0; i < 5; i++) wheel(strip("bass"), { deltaX: 10 });
    expect(state().range).toEqual({ from: 6, to: 14 });
  });

  test("a wheel that counts in lines makes one step for each turn", () => {
    const { session, state } = setUp();
    setRange(session, { from: 4, to: 12 });
    wheel(strip("bass"), { shiftKey: true, deltaY: 3, deltaMode: 1 });
    expect(state().range).toEqual({ from: 6, to: 14 });
  });

  test("over the map, each direction moves the range", () => {
    const { session, state } = setUp();
    setRange(session, { from: 4, to: 8 });
    const event = wheel(screen.getByTestId("song-map"), { deltaY: 100 });
    expect(state().range).toEqual({ from: 5, to: 9 });
    expect(event.defaultPrevented).toBe(true);
  });

  test("a plain wheel does nothing here, so that the page can scroll", () => {
    const { session, state } = setUp();
    setRange(session, { from: 4, to: 12 });
    const event = wheel(strip("bass"), { deltaY: 100 });
    expect(state().range).toEqual({ from: 4, to: 12 });
    expect(event.defaultPrevented).toBe(false);
  });
});
