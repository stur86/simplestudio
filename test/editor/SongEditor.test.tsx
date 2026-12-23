// Tests SongEditor: what it adds to its parts, with a real store and player and a silent engine.
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Profiler, useState } from "react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import type { BarRange } from "../../src/editor/geometry.ts";
import { trackName } from "../../src/editor/labels.ts";
import { SongEditor, type SongEditorProps } from "../../src/editor/SongEditor.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { resolvePatch } from "../../src/instruments/instrument.ts";
import { createPlayer, type Loop, type Player } from "../../src/player/player.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { flattenSong, instrumentOf } from "../../src/song/query.ts";
import { createSongStore, type SongStore } from "../../src/song/store.ts";
import { deepFreeze } from "../song/songRules.ts";
import { trackWith } from "../song/build.ts";

const BAR = 96;
/** At this tempo one second is exactly 50 ticks. */
const TEMPO = 125;
const TICKS_PER_SECOND = 50;
/** Seconds between `play` and the first tick. */
const START_DELAY = 0.05;
const TOP_PITCH = 108;
const ROWS = 88;
const ROW_PIXELS = 10;
/** Places on the screen. With 4 visible bars, one pixel of the roll is one tick. */
const ROLL_RECT = { left: 100, top: 50, width: 384, height: ROWS * ROW_PIXELS };
/** With 8 bars in the song, each bar of the map is 100 pixels wide. */
const MAP_RECT = { left: 0, top: 0, width: 800, height: 40 };

const note = (id: string, start: number, length: number, pitch: number) => ({
  id,
  start,
  length,
  pitch,
  velocity: 0.5,
});

/** The tracks "lead" and "bass", without notes. */
const TRACKS: SongCommand[] = [
  ...trackWith("lead", PRESETS[0]!.id),
  ...trackWith("bass", PRESETS[1]!.id),
];

/**
 * Notes and sections, with bars counted from 0:
 *
 *   lead: f1 in bar 0, f5 in bar 5; section A ("verse") in bar 1, with s1
 *   bass: b1 in bar 0, b5 in bar 5; section B ("riff") in bars 3 and 4
 */
const CONTENT: SongCommand[] = [
  {
    type: "addNotes",
    trackId: "lead",
    notes: [note("f1", 24, 24, 60), note("s1", 120, 24, 62), note("f5", 480, 24, 64)],
  },
  { type: "addNotes", trackId: "bass", notes: [note("b1", 24, 24, 48), note("b5", 504, 24, 50)] },
  {
    type: "createSection",
    sectionId: "verse",
    placementId: "verse-1",
    trackIds: ["lead"],
    bar: 1,
    bars: 1,
  },
  {
    type: "createSection",
    sectionId: "riff",
    placementId: "riff-1",
    trackIds: ["bass"],
    bar: 3,
    bars: 2,
  },
];

/** Make a frozen song from commands. */
function makeSong(commands: SongCommand[], bars = 8): Song {
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars, tempo: TEMPO })));
}

const SONG = makeSong([...TRACKS, ...CONTENT]);
const LEAD = trackName(SONG, SONG.tracks[0]!);
const BASS = trackName(SONG, SONG.tracks[1]!);

/** The callbacks that wait for the next frame of the screen. */
let frames = new Map<number, FrameRequestCallback>();
const originalRequest = globalThis.requestAnimationFrame;
const originalCancel = globalThis.cancelAnimationFrame;

beforeEach(() => {
  // happy-dom has no layout, so the parts that take pointer positions get fixed places.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const testId = this.getAttribute("data-testid");
    const rect = testId === "roll-surface" ? ROLL_RECT : testId === "song-map" ? MAP_RECT : null;
    if (!rect) return Element.prototype.getBoundingClientRect.call(this);
    return new DOMRect(rect.left, rect.top, rect.width, rect.height);
  };
  frames = new Map();
  let lastFrame = 0;
  globalThis.requestAnimationFrame = (callback) => {
    frames.set(++lastFrame, callback);
    return lastFrame;
  };
  globalThis.cancelAnimationFrame = (id) => void frames.delete(id);
});

const openPlayers: Player[] = [];

afterEach(() => {
  cleanup();
  for (const player of openPlayers.splice(0)) player.dispose();
  // The original is on Element.prototype. An own copy here would hide it from other tests.
  Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
  globalThis.requestAnimationFrame = originalRequest;
  globalThis.cancelAnimationFrame = originalCancel;
});

/** Let the screen show one frame. */
function showFrame(): void {
  const callbacks = [...frames.values()];
  frames.clear();
  act(() => {
    for (const callback of callbacks) callback(performance.now());
  });
}

type EditorOptions = Partial<
  Pick<SongEditorProps, "views" | "tools" | "features" | "lockedTrackIds" | "newId">
>;

interface SetupOptions extends EditorOptions {
  song?: Song;
  /** Default "lead". */
  selectedTrackId?: string | null;
  /** Change the store that the editor gets. */
  wrapStore?: (store: SongStore) => SongStore;
}

/** Render the editor in a parent that owns the selected track, as a page does. */
function setup(options: SetupOptions = {}) {
  const { song = SONG, selectedTrackId = "lead", wrapStore, ...editorOptions } = options;
  const engine = createFakeEngine();
  const store = createSongStore(song);
  const tasks = new Set<() => void>();
  const realPlayer = createPlayer({
    engine,
    store,
    every: (task) => {
      tasks.add(task);
      return () => void tasks.delete(task);
    },
  });
  openPlayers.push(realPlayer);
  const loops: (Loop | null)[] = [];
  const player: Player = {
    ...realPlayer,
    setLoop: (loop) => {
      loops.push(loop);
      realPlayer.setLoop(loop);
    },
  };
  const trackSelections: (string | null)[] = [];
  const ids: string[] = [];
  let renderCount = 0;
  const editorStore = wrapStore?.(store) ?? store;

  function Parent() {
    const [trackId, setTrackId] = useState(selectedTrackId);
    return (
      <EngineProvider engine={engine}>
        <Profiler id="editor" onRender={() => void renderCount++}>
          <SongEditor
            store={editorStore}
            player={player}
            selectedTrackId={trackId}
            onSelectTrack={(id) => {
              trackSelections.push(id);
              setTrackId(id);
            }}
            newId={() => {
              ids.push(`new-${ids.length + 1}`);
              return ids.at(-1)!;
            }}
            {...editorOptions}
          />
        </Profiler>
      </EngineProvider>
    );
  }

  const view = render(<Parent />);
  return {
    engine,
    store,
    player,
    trackSelections,
    ids,
    unmount: view.unmount,
    renderCount: () => renderCount,
    /** The loop that the player has now. */
    loop: () => loops.at(-1) ?? null,
    /** Change the song from outside the editor. */
    dispatch: (command: SongCommand) => act(() => store.dispatch(command)),
    /** Move the clock, run the timer of the player, and show a frame. */
    advance(seconds: number): void {
      act(() => {
        engine.advance(seconds);
        for (const task of [...tasks]) task();
      });
      showFrame();
    },
  };
}

const editor = () => screen.getByRole("region", { name: "Song editor" });
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const hasButton = (name: string) => screen.queryByRole("button", { name }) !== null;
const click = (name: string) => void fireEvent.click(button(name));
const isPressed = (name: string) => button(name).getAttribute("aria-pressed") === "true";
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const text = () => editor().textContent ?? "";
const alertText = () => screen.queryByRole("alert")?.textContent ?? "";
const surface = () => screen.getByTestId("roll-surface");

/** Type a value in a field and press Enter. */
function enter(label: string, value: string): void {
  fireEvent.change(field(label), { target: { value } });
  fireEvent.keyDown(field(label), { key: "Enter" });
}

/** The names of the rolls or strips on the screen, in order. */
function groupNames(kind: "Piano roll" | "Track strip"): string[] {
  return screen
    .queryAllByRole("group", { name: new RegExp(`^${kind}: `) })
    .map((group) => group.getAttribute("aria-label")!.slice(kind.length + 2));
}

const roll = () => screen.getByRole("group", { name: /^Piano roll: / });
const strip = () => screen.getByRole("group", { name: /^Track strip: / });

/** Read the visible bars from the song map, counted from 0. */
function visibleBars(): BarRange {
  const [, first, last] = /Bars? (\d+)(?: to (\d+))?/.exec(text()) ?? [];
  if (first === undefined) throw new Error("The editor does not show the visible bars");
  return { from: Number(first) - 1, to: Number(last ?? first) };
}

/** Check that the editor shows all bars from `from` up to, but not including, `to`. */
function expectBarsVisible(from: number, to: number): void {
  const visible = visibleBars();
  expect(visible.from).toBeLessThanOrEqual(from);
  expect(visible.to).toBeGreaterThanOrEqual(to);
}

function noteElement(key: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-note-key="${key}"]`);
  if (!element) throw new Error(`No note element with the key ${key}`);
  return element;
}

const isSelected = (key: string) => noteElement(key).getAttribute("data-selected") === "true";
const markedKeys = () =>
  [...document.querySelectorAll(".is-marked")].map((element) =>
    element.getAttribute("data-note-key"),
  );
const previewFrames = () => document.querySelectorAll(".ss-section-frame.is-preview");

/** The pointer at a tick and a pitch, while the roll shows the first 4 bars. */
function at(tick: number, pitch: number) {
  return {
    pointerId: 1,
    button: 0,
    clientX: ROLL_RECT.left + tick,
    clientY: ROLL_RECT.top + (TOP_PITCH - pitch + 0.5) * ROW_PIXELS,
  };
}

/** Press and release at one place of an element. */
function tap(target: Element, position: ReturnType<typeof at>): void {
  fireEvent.pointerDown(target, position);
  fireEvent.pointerUp(window, position);
}

/** Drag over the song map from one bar to another, both included. */
function showBars(first: number, last: number): void {
  const pointer = (bar: number) => ({ pointerId: 1, button: 0, clientX: bar * 100 + 50 });
  fireEvent.pointerDown(screen.getByTestId("song-map"), pointer(first));
  fireEvent.pointerMove(window, pointer(last));
  fireEvent.pointerUp(window, pointer(last));
}

/** List where a note sounds. */
function placesOf(store: SongStore, noteId: string) {
  return flattenSong(store.getSong())
    .filter((flat) => flat.noteId === noteId)
    .map(({ trackId, placementId, start, length, pitch }) => ({
      trackId,
      placementId,
      start,
      length,
      pitch,
    }));
}

/** Get the message of the error that a command raises. */
function errorMessage(song: Song, command: SongCommand): string {
  try {
    applyCommand(song, command);
  } catch (error) {
    if (error instanceof Error) return error.message;
  }
  throw new Error("The command did not raise an error");
}

describe("joining the parts", () => {
  test("shows a new song when the store changes", () => {
    const { dispatch } = setup();
    dispatch({ type: "setTempo", tempo: 90 });
    expect(field("Tempo").value).toBe("90");
  });

  test("sends the commands of the settings, the headers and the section panel to the store", () => {
    const { store } = setup();
    enter("Tempo", "100");
    click(`Mute ${BASS}`);
    click("Section A, copy 1 of 1");
    enter("Section name", "Intro");
    const song = store.getSong();
    expect(song.tempo).toBe(100);
    expect(song.tracks.map(({ muted }) => muted)).toEqual([false, true]);
    expect(song.sections.map(({ name }) => name)).toContain("Intro");
  });

  test("draws a note with the grid 1/8 at first, and selects it", () => {
    const { store, ids } = setup();
    tap(surface(), at(220, 72));
    const drawn = flattenSong(store.getSong()).find(({ pitch }) => pitch === 72);
    expect(drawn).toMatchObject({ trackId: "lead", start: 216, length: 12 });
    expect(ids).toContain(drawn!.noteId);
    expect(isSelected(drawn!.noteId)).toBe(true);
  });

  test("offers four grids, and the selected one applies to edits", () => {
    const { store } = setup();
    const grid = screen.getByLabelText<HTMLSelectElement>("Grid");
    expect([...grid.options].map((option) => option.text)).toEqual(["1/4", "1/8", "1/16", "1/8T"]);
    expect(grid.selectedOptions[0]?.text).toBe("1/8");
    fireEvent.change(grid, { target: { value: grid.options[0]!.value } });
    tap(surface(), at(220, 72));
    const drawn = flattenSong(store.getSong()).find(({ pitch }) => pitch === 72);
    expect(drawn).toMatchObject({ start: 216, length: 24 });
  });

  test("makes one undo step of a whole drag", () => {
    const { store } = setup();
    fireEvent.pointerDown(surface(), at(220, 72));
    fireEvent.pointerMove(window, at(250, 72));
    fireEvent.pointerMove(window, at(276, 72));
    fireEvent.pointerUp(window, at(276, 72));
    expect(flattenSong(store.getSong()).find(({ pitch }) => pitch === 72)?.length).toBe(60);
    click("Undo");
    expect(store.getSong()).toBe(SONG);
  });

  test("one movement of a volume slider is one undo step", () => {
    const { store } = setup();
    const slider = field(`Volume ${LEAD}`);
    for (const step of ["700", "600", "500"]) fireEvent.change(slider, { target: { value: step } });
    expect(store.getSong().tracks[0]!.volume).toBe(0.5);
    click("Undo");
    expect(store.getSong()).toBe(SONG);
  });

  test("Delete notes removes the selected notes as one step, and is disabled without any", () => {
    const { store } = setup();
    expect(button("Delete notes").disabled).toBe(true);
    const block = document.querySelector('[data-note-key="f1"]')!;
    fireEvent.pointerDown(block, { button: 0, pointerId: 1, clientX: 130, clientY: 535 });
    fireEvent.pointerUp(block, { button: 0, pointerId: 1, clientX: 130, clientY: 535 });
    expect(button("Delete notes").disabled).toBe(false);
    click("Delete notes");
    expect(flattenSong(store.getSong()).some(({ noteId }) => noteId === "f1")).toBe(false);
    expect(button("Delete notes").disabled).toBe(true);
    click("Undo");
    expect(store.getSong()).toBe(SONG);
  });

  test("Delete notes is not shown if the notes of the track are locked", () => {
    setup({ lockedTrackIds: ["lead"] });
    expect(hasButton("Delete notes")).toBe(false);
  });

  test("shows the numbers of the visible bars in both views", () => {
    setup();
    const numbers = () => document.querySelector(".ss-bar-ruler")?.textContent;
    expect(numbers()).toBe("1234");
    click("Shared roll");
    expect(numbers()).toBe("1234");
  });

  test("enables Undo and Redo only when there is a step", () => {
    const { store } = setup();
    expect([button("Undo").disabled, button("Redo").disabled]).toEqual([true, true]);
    click(`Mute ${LEAD}`);
    const changed = store.getSong();
    expect([button("Undo").disabled, button("Redo").disabled]).toEqual([false, true]);
    click("Undo");
    expect(store.getSong()).toBe(SONG);
    expect([button("Undo").disabled, button("Redo").disabled]).toEqual([true, false]);
    click("Redo");
    expect(store.getSong()).toBe(changed);
  });
});

describe("tracks", () => {
  test("adds an electric piano with a new id and selects it", () => {
    const { store, ids, trackSelections } = setup();
    click("Add track");
    const added = store.getSong().tracks.at(-1)!;
    expect(store.getSong().tracks).toHaveLength(3);
    expect(instrumentOf(store.getSong(), added).presetId).toBe("electric-piano");
    expect(ids).toContain(added.id);
    expect(trackSelections).toEqual([added.id]);
    expect(groupNames("Piano roll")).toEqual([trackName(store.getSong(), added)]);
  });

  test("permits the eighth track but not a ninth", () => {
    const seven = PRESETS.slice(0, 7).flatMap(
      ({ id }, index) => trackWith(`t${index}`, id),
    );
    const { store } = setup({ song: makeSong(seven), selectedTrackId: "t0" });
    expect(button("Add track").disabled).toBe(false);
    click("Add track");
    expect(store.getSong().tracks).toHaveLength(8);
    expect(button("Add track").disabled).toBe(true);
  });

  test("shows a text instead of a roll while there are no tracks", () => {
    setup({ song: makeSong([]), selectedTrackId: null });
    expect(text()).toContain("Add a track to start");
    expect(groupNames("Piano roll")).toEqual([]);
    click("Add track");
    expect(text()).not.toContain("Add a track to start");
    expect(groupNames("Piano roll")).toHaveLength(1);
  });

  test("uses the first track when no track is selected", () => {
    setup({ selectedTrackId: null });
    expect(groupNames("Piano roll")).toEqual([LEAD]);
    expect(groupNames("Track strip")).toEqual([BASS]);
  });

  test("shows another track after the selected track is deleted", () => {
    setup();
    click(`Delete ${LEAD}`);
    expect(groupNames("Piano roll")).toEqual([BASS]);
  });

  test("makes default ids that are different, without randomUUID", () => {
    const original = Object.getOwnPropertyDescriptor(crypto, "randomUUID");
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
    const random = spyOn(crypto, "getRandomValues");
    try {
      const { store } = setup({ newId: undefined });
      click("Add track");
      click("Add track");
      const newIds = store.getSong().tracks.slice(2).map(({ id }) => id);
      expect(newIds).toHaveLength(2);
      expect(new Set(newIds).size).toBe(2);
      expect(random).toHaveBeenCalled();
    } finally {
      random.mockRestore();
      if (original) Object.defineProperty(crypto, "randomUUID", original);
      else Reflect.deleteProperty(crypto, "randomUUID");
    }
  });
});

describe("views and tools", () => {
  test("stacked: a roll for the selected track and strips for the others", () => {
    const { trackSelections } = setup();
    expect([isPressed("Stacked"), isPressed("Shared roll")]).toEqual([true, false]);
    expect(groupNames("Piano roll")).toEqual([LEAD]);
    expect(groupNames("Track strip")).toEqual([BASS]);
    expect([isPressed(LEAD), isPressed(BASS)]).toEqual([true, false]);
    click(BASS);
    expect(trackSelections).toEqual(["bass"]);
    expect(groupNames("Piano roll")).toEqual([BASS]);
    expect(groupNames("Track strip")).toEqual([LEAD]);
  });

  test("shared: all headers and one roll, with the other tracks as ghosts", () => {
    setup();
    click("Shared roll");
    expect([isPressed("Stacked"), isPressed("Shared roll")]).toEqual([false, true]);
    expect(groupNames("Piano roll")).toEqual([LEAD]);
    expect(groupNames("Track strip")).toEqual([]);
    // Only b1 of the other track is in the first 4 bars.
    expect(surface().querySelectorAll(".is-ghost")).toHaveLength(1);
    click(BASS);
    expect(groupNames("Piano roll")).toEqual([BASS]);
  });

  test("shows the first view of the list first", () => {
    setup({ views: ["shared", "stacked"] });
    expect(isPressed("Shared roll")).toBe(true);
    expect(groupNames("Track strip")).toEqual([]);
  });

  test("activates the first tool of the list first", () => {
    const { store } = setup({ tools: ["select", "draw"] });
    expect([isPressed("Draw"), isPressed("Select")]).toEqual([false, true]);
    tap(surface(), at(220, 72));
    expect(store.getSong()).toBe(SONG);
    click("Draw");
    expect([isPressed("Draw"), isPressed("Select")]).toEqual([true, false]);
    tap(surface(), at(220, 72));
    expect(store.getSong()).not.toBe(SONG);
  });

  test("does not show a choice with only one option, but uses the option", () => {
    const { store } = setup({ views: ["shared"], tools: ["select"] });
    for (const name of ["Stacked", "Shared roll", "Draw", "Select"]) {
      expect(hasButton(name)).toBe(false);
    }
    expect(groupNames("Track strip")).toEqual([]);
    tap(surface(), at(220, 72));
    expect(store.getSong()).toBe(SONG);
  });
});

describe("features and locked tracks", () => {
  /** Tell which features have controls on the screen. */
  function shownFeatures(): string[] {
    const isShown = {
      settings: screen.queryByLabelText("Tempo") !== null,
      tracks: hasButton("Add track"),
      order: hasButton(`Delete ${LEAD}`),
      mix: hasButton(`Mute ${LEAD}`),
      sections: hasButton("Mark section"),
    };
    return Object.entries(isShown).flatMap(([name, shown]) => (shown ? [name] : []));
  }

  test("shows all features by default", () => {
    setup();
    expect(shownFeatures()).toEqual(["settings", "tracks", "order", "mix", "sections"]);
  });

  test.each([
    ["settings", ["settings"]],
    ["tracks", ["tracks", "order"]],
    ["mix", ["mix"]],
    ["sections", ["sections"]],
  ] as const)("shows only the controls of the feature %s", (feature, shown) => {
    setup({ features: [feature] });
    expect(shownFeatures()).toEqual([...shown]);
  });

  test("keeps the roll and playback when there are no features", () => {
    setup({ features: [] });
    expect(shownFeatures()).toEqual([]);
    expect(groupNames("Piano roll")).toEqual([LEAD]);
    expect(hasButton("Play")).toBe(true);
  });

  test("makes the roll of a locked track read-only, but not the other rolls", () => {
    const { store } = setup({ lockedTrackIds: ["lead"] });
    expect(text()).toContain("Locked");
    expect(hasButton(`Delete ${LEAD}`)).toBe(false);
    tap(surface(), at(220, 72));
    expect(store.getSong()).toBe(SONG);
    click(BASS);
    tap(surface(), at(220, 72));
    expect(store.getSong()).not.toBe(SONG);
  });

  test("tells the section panel which tracks are locked", () => {
    setup({ lockedTrackIds: ["lead"] });
    click("Section A, copy 1 of 1");
    expect(text()).toContain("This section has a locked track");
  });
});

describe("visible bars", () => {
  test("shows the first 4 bars at first", () => {
    setup();
    expect(visibleBars()).toEqual({ from: 0, to: 4 });
  });

  test("shows all bars of a song with fewer than 4", () => {
    setup({ song: makeSong(TRACKS, 2) });
    expect(visibleBars()).toEqual({ from: 0, to: 2 });
  });

  test("shows the bars that the user chooses in the map, in the roll and in the strip", () => {
    setup();
    showBars(5, 6);
    expect(visibleBars()).toEqual({ from: 5, to: 7 });
    expect(noteElement("f5").style.getPropertyValue("--ss-x")).toBe("0%");
    expect(within(strip()).queryByRole("button", { name: /^Section B/ })).toBeNull();
    expect(noteElement("b5").style.getPropertyValue("--ss-x")).toBe("12.5%");
  });

  test("keeps the bars when the view or the track changes", () => {
    setup();
    click("Later");
    click("Shared roll");
    expect(visibleBars()).toEqual({ from: 4, to: 8 });
    click(BASS);
    expect(visibleBars()).toEqual({ from: 4, to: 8 });
  });

  test("moves the bars into a song that becomes shorter", () => {
    const { dispatch } = setup();
    click("Later");
    dispatch({ type: "setBars", bars: 6 });
    expect(visibleBars()).toEqual({ from: 2, to: 6 });
  });

  test("has rows of 14 px, or 20 px for 2 bars or fewer", () => {
    setup();
    const rowHeight = () => roll().style.getPropertyValue("--ss-row-height");
    expect(rowHeight()).toBe("14px");
    showBars(0, 2);
    expect(rowHeight()).toBe("14px");
    showBars(0, 1);
    expect(rowHeight()).toBe("20px");
    showBars(0, 0);
    expect(rowHeight()).toBe("20px");
  });
});

describe("sections", () => {
  test("a click on a frame selects the placement and its track, and shows its bars", () => {
    const { trackSelections } = setup();
    click("Section B, copy 1 of 1");
    expect(trackSelections.at(-1)).toBe("bass");
    expect(groupNames("Piano roll")).toEqual([BASS]);
    const panel = screen.getByRole("group", { name: "Sections" });
    expect(panel.textContent).toContain("Section B, copy 1 of 1");
    expectBarsVisible(3, 5);
  });

  test("selects a new section, and offers Mark section again after its undo", () => {
    const { store } = setup();
    showBars(2, 2);
    click("Mark section");
    click("Create section");
    expect(store.getSong().placements.map(({ bar }) => bar)).toEqual([1, 2, 3]);
    expect(text()).toContain("Section C, copy 1 of 1");
    expect(hasButton("Mark section")).toBe(false);
    click("Undo");
    expect(hasButton("Mark section")).toBe(true);
  });

  test.each([
    ["stacked", 2, ["f5", "b5"]],
    ["shared", 1, ["f5"]],
  ] as const)("%s: shows a preview on its tracks and marks the notes", (view, frameCount, keys) => {
    const duo: SongCommand = {
      type: "createSection",
      sectionId: "duo",
      placementId: "duo-1",
      trackIds: ["lead", "bass"],
      bar: 6,
      bars: 1,
    };
    setup({ song: makeSong([...TRACKS, ...CONTENT, duo]), views: [view] });
    click("Later");
    fireEvent.click(screen.getAllByRole("button", { name: "Section C, copy 1 of 1" })[0]!);
    click(LEAD);
    click("Place a copy");
    fireEvent.change(field("At bar"), { target: { value: "6" } });
    expect(previewFrames()).toHaveLength(frameCount);
    expect(markedKeys()).toEqual(expect.arrayContaining([...keys]));
    click("Cancel");
    expect(previewFrames()).toHaveLength(0);
    expect(markedKeys()).toEqual([]);
  });

  test("makes the bars of a preview visible", () => {
    setup();
    click("Section A, copy 1 of 1");
    click("Place a copy");
    fireEvent.change(field("At bar"), { target: { value: "8" } });
    expectBarsVisible(7, 8);
    expect(previewFrames()).toHaveLength(1);
  });
});

describe("selected notes", () => {
  test("a track change clears the selection", () => {
    setup();
    tap(noteElement("f1"), at(30, 60));
    expect(isSelected("f1")).toBe(true);
    click(BASS);
    click(LEAD);
    expect(isSelected("f1")).toBe(false);
  });

  test("drops a note that does not exist, also if an undo brings it back", () => {
    const { store, dispatch } = setup();
    tap(noteElement("f1"), at(30, 60));
    dispatch({ type: "removeNotes", noteIds: ["f1"] });
    act(() => store.undo());
    expect(isSelected("f1")).toBe(false);
  });

  test("follows a note that moves into a section, and stays in that copy", () => {
    const song = makeSong([
      ...TRACKS,
      ...CONTENT,
      { type: "addNotes", trackId: "lead", notes: [note("x", 276, 6, 70)] },
    ]);
    const { store, dispatch } = setup({ song });
    tap(noteElement("x"), at(278, 70));
    dispatch({
      type: "createSection",
      sectionId: "fill",
      placementId: "fill-1",
      trackIds: ["lead"],
      bar: 2,
      bars: 1,
    });
    // This copy is before the first one, but the selection already names the first one.
    dispatch({
      type: "placeSection",
      placementId: "fill-2",
      sectionId: "fill",
      bar: 0,
      replace: true,
    });
    fireEvent.keyDown(roll(), { key: "ArrowRight" });
    // From bar 2 the note goes to the free bar 3. From bar 0 it would go into section A.
    expect(placesOf(store, "x")).toEqual([
      { trackId: "lead", placementId: null, start: 288, length: 6, pitch: 70 },
    ]);
  });

  test("follows a note that moves out of a section", () => {
    const { store, dispatch } = setup();
    tap(noteElement("s1@verse-1"), at(125, 62));
    dispatch({ type: "removeBracket", placementId: "verse-1" });
    expect(isSelected("s1")).toBe(true);
    fireEvent.keyDown(roll(), { key: "ArrowRight" });
    expect(placesOf(store, "s1")).toEqual([
      { trackId: "lead", placementId: null, start: 132, length: 24, pitch: 62 },
    ]);
  });
});

describe("playback", () => {
  test("starts at the first visible bar", () => {
    const { player } = setup();
    click("Later");
    click("Play");
    expect(player.position()).toBe(4 * BAR);
  });

  test("the loop has the visible bars and follows them", () => {
    const { loop } = setup();
    expect(loop()).toBeNull();
    expect(isPressed("Loop visible bars")).toBe(false);
    click("Loop visible bars");
    expect(isPressed("Loop visible bars")).toBe(true);
    expect(loop()).toEqual({ from: 0, to: 4 * BAR });
    click("Later");
    expect(loop()).toEqual({ from: 4 * BAR, to: 8 * BAR });
    click("Loop visible bars");
    expect(loop()).toBeNull();
  });

  test("the loop follows a change of the beats in a bar", () => {
    const { loop, dispatch } = setup({ song: makeSong(TRACKS) });
    click("Loop visible bars");
    dispatch({ type: "setBeatsPerBar", beatsPerBar: 3 });
    expect(loop()).toEqual({ from: 0, to: 4 * 72 });
  });

  test("continues while the user edits and changes the view, the track and the bars", () => {
    const { player, dispatch } = setup();
    click("Play");
    dispatch({ type: "setTempo", tempo: 130 });
    click("Shared roll");
    click(BASS);
    click("Later");
    expect(player.isPlaying()).toBe(true);
  });

  test("on unmount it removes the loop and stops the player", () => {
    const { player, loop, unmount } = setup();
    click("Loop visible bars");
    click("Play");
    unmount();
    expect(loop()).toBeNull();
    expect(player.isPlaying()).toBe(false);
  });
});

describe("note previews", () => {
  /** Press the piano key C4 of the roll. */
  const pressKey = () =>
    fireEvent.pointerDown(within(roll()).getByRole("button", { name: "C4" }), {
      pointerId: 1,
      button: 0,
    });

  test("plays the instrument of the track for a quarter of a second", () => {
    const { engine } = setup({ selectedTrackId: "bass" });
    act(() => engine.advance(2));
    pressKey();
    expect(engine.notes).toHaveLength(1);
    const [heard] = engine.notes;
    const { sound, controls } = resolvePatch(instrumentOf(SONG, SONG.tracks[1]!));
    expect(heard!.patch.sound).toEqual(sound);
    expect(heard!.patch.controls).toEqual(controls);
    expect(heard!.note).toEqual({ pitch: 60, velocity: 0.8 });
    expect(heard!.start).toBe(2);
    expect(heard!.released).toBeCloseTo(2.25, 6);
  });

  test("is silent while the player plays", () => {
    const { engine } = setup({ song: makeSong(TRACKS) });
    click("Play");
    pressKey();
    expect(engine.notes).toHaveLength(0);
    click("Stop");
    pressKey();
    expect(engine.notes).toHaveLength(1);
  });
});

describe("keys", () => {
  const UNDO = { key: "z", ctrlKey: true };

  test.each([
    ["Ctrl+Z", UNDO, "Ctrl+Shift+Z", { key: "Z", ctrlKey: true, shiftKey: true }],
    ["Cmd+Z", { key: "z", metaKey: true }, "Cmd+Shift+Z", { key: "Z", metaKey: true, shiftKey: true }],
    ["Ctrl+Z", UNDO, "Ctrl+Y", { key: "y", ctrlKey: true }],
  ])("%s is undo and %s is redo", (...[, undoKey, , redoKey]) => {
    const { store } = setup();
    click(`Mute ${LEAD}`);
    const changed = store.getSong();
    fireEvent.keyDown(roll(), undoKey);
    expect(store.getSong()).toBe(SONG);
    fireEvent.keyDown(roll(), redoKey);
    expect(store.getSong()).toBe(changed);
  });

  test("Space plays from the first visible bar, and stops", () => {
    const { player } = setup();
    click("Later");
    fireEvent.keyDown(roll(), { key: " ", code: "Space" });
    expect(player.position()).toBe(4 * BAR);
    fireEvent.keyDown(roll(), { key: " ", code: "Space" });
    expect(player.isPlaying()).toBe(false);
  });

  test("on a button Space does not play, but undo works", () => {
    const { store, player } = setup();
    click(`Mute ${LEAD}`);
    fireEvent.keyDown(button("Draw"), { key: " ", code: "Space" });
    expect(player.isPlaying()).toBe(false);
    fireEvent.keyDown(button("Draw"), UNDO);
    expect(store.getSong()).toBe(SONG);
  });

  test("a slider is not a text field, so undo works on it", () => {
    const { store } = setup();
    click(`Mute ${LEAD}`);
    fireEvent.keyDown(screen.getByRole("slider", { name: `Volume ${LEAD}` }), UNDO);
    expect(store.getSong()).toBe(SONG);
  });

  test.each(["Tempo", "Section name", "Grid"])("the keys do nothing in the field %s", (label) => {
    const { store, player } = setup();
    click("Section A, copy 1 of 1");
    click(`Mute ${LEAD}`);
    const changed = store.getSong();
    fireEvent.keyDown(field(label), UNDO);
    fireEvent.keyDown(field(label), { key: " ", code: "Space" });
    expect(store.getSong()).toBe(changed);
    expect(player.isPlaying()).toBe(false);
  });

  test("the keys do nothing outside the editor", () => {
    const { store, player } = setup();
    click(`Mute ${LEAD}`);
    const changed = store.getSong();
    fireEvent.keyDown(document.body, UNDO);
    fireEvent.keyDown(document.body, { key: " ", code: "Space" });
    expect(store.getSong()).toBe(changed);
    expect(player.isPlaying()).toBe(false);
  });
});

describe("errors", () => {
  test("shows the message of a SongError until the next command", () => {
    const { store } = setup();
    expect(alertText()).toBe("");
    enter("Bars", "2");
    expect(alertText()).toContain(errorMessage(SONG, { type: "setBars", bars: 2 }));
    expect(store.getSong()).toBe(SONG);
    click(`Mute ${LEAD}`);
    expect(alertText()).toBe("");
  });

  test("shows the message of a SongError from an edit in the roll", () => {
    const { store } = setup({ newId: () => "f1" });
    tap(surface(), at(220, 72));
    const notes = [{ ...note("f1", 216, 12, 72), velocity: 0.8 }];
    expect(alertText()).toContain(errorMessage(SONG, { type: "addNotes", trackId: "lead", notes }));
    expect(store.getSong()).toBe(SONG);
  });

  test("passes other errors on", () => {
    const failure = new TypeError("The store is broken");
    const wrapStore = (store: SongStore): SongStore => ({
      ...store,
      dispatch: () => {
        throw failure;
      },
    });
    const addListener = spyOn(window, "addEventListener");
    setup({ wrapStore });
    const moveListeners = addListener.mock.calls.flatMap(([type, listener]) =>
      type === "pointermove" && typeof listener === "function" ? [listener] : [],
    );
    addListener.mockRestore();
    fireEvent.pointerDown(noteElement("f1"), at(30, 60));
    // A direct call, because React and happy-dom give the test no access to an error
    // that a listener throws.
    const drag = () =>
      act(() => {
        for (const listener of moveListeners) listener(new PointerEvent("pointermove", at(90, 60)));
      });
    expect(drag).toThrow(failure);
    expect(alertText()).toBe("");
  });
});

describe("playheads", () => {
  const playheadIn = (parent: HTMLElement) => within(parent).getByTestId("playhead");
  const map = () => screen.getByTestId("song-map");
  const isHidden = (parent: HTMLElement) => playheadIn(parent).hasAttribute("hidden");
  const percentIn = (parent: HTMLElement) => {
    const value = playheadIn(parent).style.getPropertyValue("--ss-x");
    expect(value).toEndWith("%");
    return Number.parseFloat(value);
  };

  test("the map, the roll and each strip have a hidden playhead while stopped", () => {
    setup();
    showFrame();
    expect(screen.getAllByTestId("playhead")).toHaveLength(3);
    for (const parent of [map(), surface(), strip()]) {
      expect(isHidden(parent)).toBe(true);
      expect(playheadIn(parent).classList.contains("ss-playhead")).toBe(true);
      expect(playheadIn(parent).getAttribute("aria-hidden")).toBe("true");
    }
    click("Shared roll");
    expect(screen.getAllByTestId("playhead")).toHaveLength(2);
  });

  test("show the position in the whole song and in the visible bars", () => {
    const { advance } = setup();
    click("Play");
    advance(START_DELAY + BAR / TICKS_PER_SECOND);
    for (const parent of [map(), surface(), strip()]) expect(isHidden(parent)).toBe(false);
    expect(percentIn(map())).toBeCloseTo(12.5, 3);
    expect(percentIn(surface())).toBeCloseTo(25, 3);
    expect(percentIn(strip())).toBeCloseTo(25, 3);
  });

  test("move without a render of the editor", () => {
    const { advance, renderCount } = setup();
    click("Play");
    advance(START_DELAY);
    const before = renderCount();
    const start = percentIn(surface());
    advance(0.5);
    advance(0.5);
    expect(percentIn(surface())).toBeGreaterThan(start);
    expect(renderCount()).toBe(before);
  });

  test("are hidden where the position is outside the visible bars", () => {
    const { advance } = setup();
    click("Play");
    click("Later");
    advance(START_DELAY + 0.5);
    expect(isHidden(surface())).toBe(true);
    expect(isHidden(strip())).toBe(true);
    expect(isHidden(map())).toBe(false);
  });

  test("are hidden again after a stop", () => {
    const { advance } = setup();
    click("Play");
    advance(START_DELAY + 0.5);
    expect(isHidden(map())).toBe(false);
    click("Stop");
    showFrame();
    for (const parent of [map(), surface(), strip()]) expect(isHidden(parent)).toBe(true);
  });
});
