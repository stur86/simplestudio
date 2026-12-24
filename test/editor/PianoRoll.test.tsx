// Tests PianoRoll: what it shows, and edits with the pointer and the keys on a real song store.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { NoteRef } from "../../src/editor/edits.ts";
import type { BarRange } from "../../src/editor/geometry.ts";
import { trackName } from "../../src/editor/labels.ts";
import { PianoRoll, type PianoRollProps } from "../../src/editor/PianoRoll.tsx";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import {
  applyCommand,
  createSong,
  type NoteChange,
  type SongCommand,
} from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { barTicks, flattenSong } from "../../src/song/query.ts";
import { createSongStore } from "../../src/song/store.ts";
import { deepFreeze } from "../song/songRules.ts";
import { trackWith } from "../song/build.ts";

const PRESET = PRESETS[0]!.id;
const ROW_HEIGHT = 10;
/** The place of the surface on the screen. Its height comes from the visible pitches. */
const SURFACE = { left: 100, top: 50, width: 384 };
const LOWEST = 21;

const F1: NoteRef = { noteId: "f1", placementId: null };
const F2: NoteRef = { noteId: "f2", placementId: null };
const S1_COPY_1: NoteRef = { noteId: "s1", placementId: "verse-1" };
const S1_COPY_2: NoteRef = { noteId: "s1", placementId: "verse-2" };
const S2_COPY_1: NoteRef = { noteId: "s2", placementId: "verse-1" };
const S2_COPY_2: NoteRef = { noteId: "s2", placementId: "verse-2" };

const note = (id: string, start: number, length: number, pitch: number) => ({
  id,
  start,
  length,
  pitch,
  velocity: 0.5,
});

/**
 * Make a frozen song of 8 bars of 96 ticks.
 *
 *   lead: f1 at 24, f2 at 48; section A ("verse") in bars 1 and 3, with s1 at 120 and
 *         312, and s2 at 144 and 336
 *   bass: b1 at 24; section B ("riff") in bar 2
 */
function makeSong(): Song {
  const commands: SongCommand[] = [
    ...trackWith("lead", PRESET),
    ...trackWith("bass", PRESET),
    {
      type: "addNotes",
      trackId: "lead",
      notes: [
        note("f1", 24, 24, 60),
        note("f2", 48, 48, 64),
        note("s1", 120, 24, 62),
        note("s2", 144, 48, 67),
      ],
    },
    { type: "addNotes", trackId: "bass", notes: [note("b1", 24, 24, 62)] },
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["lead"],
      bar: 1,
      bars: 1,
    },
    { type: "placeSection", placementId: "verse-2", sectionId: "verse", bar: 3 },
    {
      type: "createSection",
      sectionId: "riff",
      placementId: "riff-1",
      trackIds: ["bass"],
      bar: 2,
      bars: 1,
    },
  ];
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars: 8 })));
}

/** Make a song of 8 bars with one track, "lead". */
function makeSmallSong(notes: ReturnType<typeof note>[], beatsPerBar: 3 | 4 = 4): Song {
  const commands: SongCommand[] = [
    ...trackWith("lead", PRESET),
    { type: "addNotes", trackId: "lead", notes },
  ];
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars: 8, beatsPerBar })));
}

let highestPitch = 108;

// happy-dom has no layout, so the surface gets a fixed place.
beforeEach(() => {
  highestPitch = 108;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.getAttribute("data-testid") !== "roll-surface") return Element.prototype.getBoundingClientRect.call(this);
    const height = (highestPitch - LOWEST + 1) * ROW_HEIGHT;
    return new DOMRect(SURFACE.left, SURFACE.top, SURFACE.width, height);
  };
});

afterEach(() => {
  cleanup();
  // The original is on Element.prototype. An own copy here would hide it from other tests.
  Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
});

interface Edit {
  commands: SongCommand[];
  gesture: string;
}

type SetupOptions = Partial<Omit<PianoRollProps, "onSelect" | "onEdit" | "newId">>;

/** Render a roll whose song and selection change as in the application. */
function setup(options: SetupOptions = {}) {
  const { song: initial = makeSong(), selection: initialSelection = [], ...changes } = options;
  const store = createSongStore(initial);
  const range: BarRange = changes.range ?? { from: 0, to: 4 };
  const edits: Edit[] = [];
  const selects: NoteRef[][] = [];
  const pitches: number[] = [];
  let selected: readonly NoteRef[] = initialSelection;
  let idCount = 0;

  function Harness(extra: SetupOptions) {
    const [song, setSong] = useState(initial);
    const [selection, setSelection] = useState(initialSelection);
    return (
      <PianoRoll
        trackId="lead"
        range={range}
        grid="1/4"
        tool="draw"
        rowHeight={ROW_HEIGHT}
        onPreviewNote={(pitch) => pitches.push(pitch)}
        {...changes}
        {...extra}
        song={song}
        selection={selection}
        onSelect={(refs) => {
          selects.push(refs);
          selected = refs;
          setSelection(refs);
        }}
        onEdit={(commands, gesture) => {
          edits.push({ commands, gesture });
          store.dispatch(commands, { gesture });
          setSong(store.getSong());
        }}
        newId={() => `new-${++idCount}`}
      />
    );
  }

  const view = render(<Harness />);

  /** The pointer position at a tick, in the middle of the row of a pitch. */
  function at(tick: number, pitch: number) {
    const ticks = barTicks(initial);
    const fraction = (tick - range.from * ticks) / ((range.to - range.from) * ticks);
    return {
      clientX: SURFACE.left + fraction * SURFACE.width,
      clientY: SURFACE.top + (highestPitch - pitch + 0.5) * ROW_HEIGHT,
    };
  }

  return {
    ...view,
    initial,
    store,
    edits,
    selects,
    pitches,
    at,
    selection: () => selected,
    /** The edits that change something. */
    changesMade: () => edits.filter(({ commands }) => commands.length > 0),
    show: (extra: SetupOptions) => view.rerender(<Harness {...extra} />),
  };
}

type Position = { clientX: number; clientY: number };
type PointerOptions = { pointerId?: number; button?: number; shiftKey?: boolean };

const surface = () => screen.getByTestId("roll-surface");
const roll = () => screen.getByRole("group", { name: /^Piano roll: / });
const areas = () => document.querySelectorAll(".ss-selection-area");

function noteElement(key: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-note-key="${key}"]`);
  if (!element) throw new Error(`No note element with the key ${key}`);
  return element;
}

function resizePart(key: string): HTMLElement {
  const element = noteElement(key).querySelector<HTMLElement>("[data-resize]");
  if (!element) throw new Error(`No resize part in the note ${key}`);
  return element;
}

/** Press on an element. Returns false if the component prevented the default action. */
function down(target: Element, position: Position, options: PointerOptions = {}): boolean {
  return fireEvent.pointerDown(target, {
    pointerId: 1,
    button: 0,
    buttons: 1,
    ...position,
    ...options,
  });
}

/** An edit can replace the pressed element; the events then reach only the window. */
const connected = (target: Element) => (target.isConnected ? target : window);

function move(target: Element, position: Position, pointerId = 1): void {
  fireEvent.pointerMove(connected(target), { pointerId, button: -1, buttons: 1, ...position });
}

function up(target: Element, position: Position, options: PointerOptions = {}): void {
  fireEvent.pointerUp(connected(target), { pointerId: 1, button: 0, ...position, ...options });
}

/** A full click with a pointer, as a browser sends it. */
function click(target: Element, position: Position, options: PointerOptions = {}): void {
  down(target, position, options);
  up(target, position, options);
  fireEvent.click(connected(target), { detail: 1, ...position, ...options });
}

/** Press a key while the focus is in the roll. */
function pressKey(
  key: string,
  options: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {},
): void {
  const group = roll();
  const focusable = group.hasAttribute("tabindex")
    ? group
    : (group.querySelector<HTMLElement>("[tabindex]:not(button)") ?? surface());
  focusable.focus();
  fireEvent.keyDown(focusable, { key, ...options });
}

/** The percentage in a CSS variable of an element, or of the nearest parent that has it. */
function percent(element: Element | null, name: string): number {
  for (let current = element; current instanceof HTMLElement; current = current.parentElement) {
    const value = current.style.getPropertyValue(name).trim();
    if (value) {
      expect(value).toEndWith("%");
      return parseFloat(value);
    }
  }
  throw new Error(`No ${name}`);
}

const updateNotes = (...changes: NoteChange[]): SongCommand[] => [{ type: "updateNotes", changes }];

const noteIds = (refs: readonly NoteRef[]) => refs.map(({ noteId }) => noteId).sort();

describe("PianoRoll shows", () => {
  test("a group with the name of the instrument", () => {
    const { initial } = setup();
    const name = `Piano roll: ${trackName(initial, initial.tracks[0]!)}`;
    expect(screen.getByRole("group", { name })).toBeDefined();
  });

  test("the notes of its track in all copies, named with pitch and bar", () => {
    setup();
    const names = ["f1", "f2", "s1@verse-1", "s2@verse-1", "s1@verse-2", "s2@verse-2"].map((key) =>
      noteElement(key).getAttribute("aria-label"),
    );
    expect(names).toEqual([
      "C4, bar 1",
      "E4, bar 1",
      "D4, bar 2",
      "G4, bar 2",
      "D4, bar 4",
      "G4, bar 4",
    ]);
  });

  test("each note at its place in the visible range", () => {
    setup({ range: { from: 1, to: 3 } });
    const element = noteElement("s2@verse-1");
    expect(percent(element, "--ss-x")).toBeCloseTo(25);
    expect(percent(element, "--ss-w")).toBeCloseTo(25);
  });

  test("higher pitches nearer to the top, one row height for each pitch", () => {
    setup();
    const y = (key: string) => noteElement(key).style.getPropertyValue("--ss-y");
    expect(y("f1")).toEndWith("px");
    expect(parseFloat(y("f1")) - parseFloat(y("f2"))).toBe(4 * ROW_HEIGHT);
  });

  test("bars of 3 beats", () => {
    setup({ song: makeSmallSong([note("a", 71, 1, 60), note("b", 72, 72, 60)], 3) });
    expect(noteElement("a").getAttribute("aria-label")).toBe("C4, bar 1");
    expect(noteElement("b").getAttribute("aria-label")).toBe("C4, bar 2");
    expect(percent(noteElement("b"), "--ss-x")).toBeCloseTo(25);
    expect(percent(noteElement("b"), "--ss-w")).toBeCloseTo(25);
  });

  test("all copies of a selected note as selected, and no other note", () => {
    setup({ selection: [S1_COPY_1] });
    const selectedKeys = [...document.querySelectorAll('[data-note-key][data-selected="true"]')].map(
      (element) => element.getAttribute("data-note-key"),
    );
    expect(selectedKeys.sort()).toEqual(["s1@verse-1", "s1@verse-2"]);
  });

  test("a mark on the notes that will be replaced, and on no other note", () => {
    const { show } = setup();
    const f1Before = noteElement("f1").outerHTML;
    const f2Before = noteElement("f2").outerHTML;
    show({ markedNoteKeys: new Set(["f1"]) });
    expect(noteElement("f1").outerHTML).not.toBe(f1Before);
    expect(noteElement("f2").outerHTML).toBe(f2Before);
  });

  test("the playhead inside the surface", () => {
    setup({ playhead: <i data-testid="playhead" /> });
    expect(surface().contains(screen.getByTestId("playhead"))).toBe(true);
  });

  test("ghost notes of other tracks, which an area does not select", () => {
    const { show, at, selection } = setup({ tool: "select" });
    const countBefore = surface().querySelectorAll("*").length;
    show({ ghostTrackIds: ["bass"] });
    expect(surface().querySelectorAll("*").length).toBeGreaterThan(countBefore);

    down(surface(), at(10, 63));
    move(surface(), at(40, 59));
    up(surface(), at(40, 59));
    expect(selection()).toEqual([F1]);
  });

  test("names on the C keys, and a press on a key plays its pitch", () => {
    const { pitches, edits, at } = setup();
    for (const name of ["C1", "C4", "C8"]) {
      expect(screen.getByRole("button", { name })).toBeDefined();
    }
    click(screen.getByRole("button", { name: "C4" }), at(0, 60));
    expect(pitches).toEqual([60]);
    expect(edits).toEqual([]);
  });
});

describe("PianoRoll grid lines", () => {
  test.each<[string, number, string, string]>([
    ["all lines", 4, "4", "4"],
    ["no grid steps", 32, "4", "4"],
    ["only bars", 64, "1", "1"],
  ])("with %s for %d bars", (_name, count, beats, steps) => {
    setup({ range: { from: 0, to: count } });
    expect(surface().style.getPropertyValue("--ss-beats")).toBe(beats);
    expect(surface().style.getPropertyValue("--ss-steps")).toBe(steps);
  });
});

describe("PianoRoll frames", () => {
  const frames = () => [...document.querySelectorAll(".ss-section-frame")];

  test("tints the bars of each placement on this track, without names or buttons", () => {
    setup();
    expect(frames().map((frame) => percent(frame, "--ss-x"))).toEqual([25, 75]);
    for (const frame of frames()) expect(percent(frame, "--ss-w")).toBeCloseTo(25);
    expect(screen.queryAllByRole("button", { name: /^Section / })).toHaveLength(0);
  });

  test("does not show a frame that only touches the range", () => {
    setup({ range: { from: 2, to: 4 } });
    expect(frames().map((frame) => percent(frame, "--ss-x"))).toEqual([50]);
  });
});

describe("PianoRoll draw tool", () => {
  test("adds a note of one step at the press, selects it and plays it", () => {
    const { at, edits, selection, pitches, store } = setup();
    down(surface(), at(212, 70));

    const added = store.getSong().tracks[0]!.notes.find(({ pitch }) => pitch === 70)!;
    expect(edits.map(({ commands }) => commands)).toEqual([
      [
        {
          type: "addNotes",
          trackId: "lead",
          notes: [{ id: added.id, pitch: 70, start: 192, length: 24, velocity: 0.8 }],
        },
      ],
    ]);
    expect(selection()).toEqual([{ noteId: added.id, placementId: null }]);
    expect(pitches).toEqual([70]);

    up(surface(), at(212, 70));
    expect(store.getSong().tracks[0]!.notes).toContainEqual(added);
  });

  test("moves the end of the note to the nearest step, and never below one step", () => {
    const { at, edits } = setup();
    down(surface(), at(197, 70));
    // The pitch of the pointer has no effect after the press.
    for (const tick of [230, 226, 254, 150]) move(surface(), at(tick, 75));
    up(surface(), at(150, 75));

    const drawn = edits.map(({ commands }) => {
      const [command] = commands;
      if (command?.type !== "addNotes") throw new Error("Not an addNotes command");
      const { start, length, pitch } = command.notes[0]!;
      return { start, length, pitch };
    });
    expect(drawn).toEqual([
      { start: 192, length: 24, pitch: 70 },
      { start: 192, length: 48, pitch: 70 },
      // 226 gives 216 again: one step. 254 gives 264.
      { start: 192, length: 24, pitch: 70 },
      { start: 192, length: 72, pitch: 70 },
      { start: 192, length: 24, pitch: 70 },
    ]);
    expect(new Set(edits.map(({ gesture }) => gesture)).size).toBe(1);
  });

  test("selects a note that it draws in a section through that copy", () => {
    const { at, selection, store } = setup();
    click(surface(), at(293, 70));
    const added = store.getSong().sections[0]!.parts[0]!.notes.find(({ pitch }) => pitch === 70)!;
    expect(added.start).toBe(0);
    expect(selection()).toEqual([{ noteId: added.id, placementId: "verse-2" }]);
  });

  test("uses the visible range, the grid and bars of 3 beats", () => {
    const { at, store } = setup({
      song: makeSmallSong([], 3),
      range: { from: 2, to: 4 },
      grid: "1/8T",
    });
    click(surface(), at(157, 60));
    expect(store.getSong().tracks[0]!.notes).toMatchObject([{ start: 152, length: 8, pitch: 60 }]);
  });

  test("has rows for notes above the piano keys", () => {
    highestPitch = 120;
    const { at, store } = setup({ song: makeSmallSong([note("high", 0, 24, 120)]) });
    click(surface(), at(100, 119));
    expect(store.getSong().tracks[0]!.notes[1]).toMatchObject({ start: 96, pitch: 119 });
  });
});

describe("PianoRoll area", () => {
  test("follows the pointer and selects on release, without edits", () => {
    const { at, selects, edits } = setup({ tool: "select" });
    expect(areas()).toHaveLength(0);
    down(surface(), at(10, 65));
    move(surface(), at(100, 61));
    expect(areas()).toHaveLength(1);
    move(surface(), at(60, 58));
    expect(selects).toEqual([]);

    up(surface(), at(60, 58));
    expect(selects).toEqual([[F1, F2]]);
    expect(areas()).toHaveLength(0);
    expect(edits).toEqual([]);
  });

  test("can go to the left and up, and takes each note once", () => {
    const { at, selects } = setup({ tool: "select" });
    down(surface(), at(380, 61));
    move(surface(), at(110, 70));
    up(surface(), at(110, 70));
    expect(selects).toEqual([[S1_COPY_1, S2_COPY_1]]);
  });

  test("starts with Shift and the draw tool", () => {
    const { at, selects, edits } = setup({ tool: "draw" });
    down(surface(), at(10, 61), { shiftKey: true });
    move(surface(), at(40, 59));
    expect(areas()).toHaveLength(1);
    up(surface(), at(40, 59));
    expect(selects).toEqual([[F1]]);
    expect(edits).toEqual([]);
  });

  test("clears the selection on a click without movement", () => {
    const { at, selects, edits } = setup({ tool: "select", selection: [F1] });
    click(surface(), at(212, 80));
    expect(selects).toEqual([[]]);
    expect(edits).toEqual([]);
  });

  test("selects on pointer cancel, as on release", () => {
    const { at, selects } = setup({ tool: "select" });
    down(surface(), at(10, 61));
    move(surface(), at(40, 59));
    fireEvent.pointerCancel(surface(), { pointerId: 1, ...at(40, 59) });
    expect(selects).toEqual([[F1]]);
    expect(areas()).toHaveLength(0);
  });
});

describe("PianoRoll press on a note", () => {
  test.each(["draw", "select"] as const)(
    "selects a note that is not selected, and plays it (%s tool)",
    (tool) => {
      const { at, selects, pitches, changesMade } = setup({ tool, selection: [F2] });
      click(noteElement("f1"), at(30, 60));
      expect(selects).toEqual([[F1]]);
      expect(pitches).toEqual([60]);
      expect(changesMade()).toEqual([]);
    },
  );

  test("keeps the selection if the note is in it", () => {
    const { at, selection } = setup({ selection: [F1, F2] });
    click(noteElement("f1"), at(30, 60));
    expect(selection()).toEqual([F1, F2]);
  });

  test("changes the refs of the section to the pressed copy", () => {
    const { at, selects } = setup({ selection: [F1, S1_COPY_1, S2_COPY_1] });
    down(noteElement("s1@verse-2"), at(318, 62));
    expect(selects).toEqual([[F1, S1_COPY_2, S2_COPY_2]]);
  });

  test("adds a note to the selection with Shift, and removes it again", () => {
    const { at, selection, changesMade } = setup({ selection: [F2] });
    click(noteElement("f1"), at(30, 60), { shiftKey: true });
    expect(noteIds(selection())).toEqual(["f1", "f2"]);
    click(noteElement("f1"), at(30, 60), { shiftKey: true });
    expect(selection()).toEqual([F2]);
    expect(changesMade()).toEqual([]);
  });

  test("does not prevent the default action, so that the focus can move", () => {
    const { at } = setup();
    expect(down(noteElement("f1"), at(30, 60))).toBe(true);
    up(noteElement("f1"), at(30, 60));
    expect(down(surface(), at(212, 70))).toBe(true);
  });
});

describe("PianoRoll drag of notes", () => {
  test.each(["draw", "select"] as const)(
    "moves by whole steps and pitches since the press (%s tool)",
    (tool) => {
      const { at, changesMade, initial, store, edits } = setup({ tool });
      const target = noteElement("f1");
      down(target, at(30, 60));
      move(target, at(56, 60));
      // Still the same step: nothing new to send.
      move(target, at(58, 60));
      move(target, at(200, 58));
      expect(changesMade().map(({ commands }) => commands)).toEqual([
        updateNotes({ noteId: "f1", placementId: null, start: 48, pitch: 60 }),
        updateNotes({ noteId: "f1", placementId: null, start: 192, pitch: 58 }),
      ]);

      move(target, at(32, 60));
      expect(edits.at(-1)!.commands).toEqual([]);
      expect(store.getSong()).toBe(initial);
      expect(new Set(edits.map(({ gesture }) => gesture)).size).toBe(1);
    },
  );

  test("moves the whole selection, which stops as a group at the start of the song", () => {
    const { at, changesMade } = setup({ selection: [F1, F2] });
    const target = noteElement("f2");
    down(target, at(76, 64));
    move(target, at(54, 65));
    move(target, at(6, 65));
    up(target, at(6, 65));
    expect(changesMade().map(({ commands }) => commands)).toEqual([
      updateNotes(
        { noteId: "f1", placementId: null, start: 0, pitch: 61 },
        { noteId: "f2", placementId: null, start: 24, pitch: 65 },
      ),
    ]);
  });

  test("plays the pressed note at each new pitch only", () => {
    const { at, pitches } = setup();
    const target = noteElement("f1");
    down(target, at(30, 60));
    move(target, at(30, 62));
    move(target, at(56, 62));
    move(target, at(56, 63));
    expect(pitches).toEqual([60, 62, 63]);
  });

  test("moves a section note in the second copy, so all copies change", () => {
    const { at, changesMade, store } = setup();
    const target = noteElement("s1@verse-2");
    down(target, at(318, 62));
    move(target, at(344, 63));
    up(target, at(344, 63));
    expect(changesMade().map(({ commands }) => commands)).toEqual([
      updateNotes({ noteId: "s1", placementId: "verse-2", start: 336, pitch: 63 }),
    ]);
    const stored = store.getSong().sections[0]!.parts[0]!.notes.find(({ id }) => id === "s1");
    expect(stored).toMatchObject({ start: 48, pitch: 63 });
    expect(noteElement("s1@verse-1").getAttribute("aria-label")).toBe("D♯4, bar 2");
  });

  test("continues to use the song at the press when a note leaves its section", () => {
    const { at, changesMade, store, initial } = setup();
    const target = noteElement("s1@verse-2");
    down(target, at(318, 62));
    move(target, at(272, 62));
    move(target, at(248, 62));
    expect(changesMade().map(({ commands }) => commands)).toEqual([
      updateNotes({ noteId: "s1", placementId: "verse-2", start: 264, pitch: 62 }),
      updateNotes({ noteId: "s1", placementId: "verse-2", start: 240, pitch: 62 }),
    ]);
    move(target, at(320, 62));
    expect(store.getSong()).toBe(initial);
  });

  test("gives each drag its own gesture key", () => {
    const { at, changesMade } = setup();
    for (const start of [30, 54]) {
      const target = noteElement("f1");
      down(target, at(start, 60));
      move(target, at(start + 26, 60));
      up(target, at(start + 26, 60));
    }
    const gestures = changesMade().map(({ gesture }) => gesture);
    expect(gestures).toHaveLength(2);
    expect(gestures[0]).not.toBe(gestures[1]);
  });
});

describe("PianoRoll drag of the end of a note", () => {
  test("changes the lengths of the selection by whole steps", () => {
    const { at, changesMade, edits } = setup({ selection: [F1, F2] });
    const target = resizePart("f1");
    down(target, at(46, 60));
    move(target, at(72, 60));
    expect(changesMade().map(({ commands }) => commands)).toEqual([
      updateNotes(
        { noteId: "f1", placementId: null, length: 48 },
        { noteId: "f2", placementId: null, length: 72 },
      ),
    ]);
    move(target, at(48, 60));
    expect(edits.at(-1)!.commands).toEqual([]);
  });

  test("selects the note, and does not make it shorter than one step", () => {
    const { at, selection, changesMade } = setup({ grid: "1/8" });
    const target = resizePart("s2@verse-2");
    down(target, at(382, 67));
    expect(selection()).toEqual([S2_COPY_2]);
    move(target, at(300, 67));
    expect(changesMade().map(({ commands }) => commands)).toEqual([
      updateNotes({ noteId: "s2", placementId: "verse-2", length: 12 }),
    ]);
  });
});

describe("PianoRoll end of a drag", () => {
  test("Escape takes back a move and ends the drag", () => {
    const { at, edits, store, initial } = setup();
    const target = noteElement("f1");
    down(target, at(30, 60));
    move(target, at(56, 60));
    const { gesture } = edits.at(-1)!;
    pressKey("Escape");
    expect(edits.at(-1)).toEqual({ commands: [], gesture });
    expect(store.getSong()).toBe(initial);

    const count = edits.length;
    move(target, at(80, 60));
    up(target, at(80, 60));
    expect(edits).toHaveLength(count);
  });

  test("Escape takes back a note that is being drawn", () => {
    const { at, edits, store, initial } = setup();
    down(surface(), at(197, 70));
    const { gesture } = edits.at(-1)!;
    pressKey("Escape");
    expect(edits.at(-1)).toEqual({ commands: [], gesture });
    expect(store.getSong()).toBe(initial);
  });

  test.each(["pointerUp", "pointerCancel"] as const)(
    "%s keeps the change, and later movement has no effect",
    (eventName) => {
      const { at, edits, store } = setup();
      const target = noteElement("f1");
      down(target, at(30, 60));
      move(target, at(56, 60));
      fireEvent[eventName](target, { pointerId: 1, button: 0, ...at(56, 60) });
      const count = edits.length;
      move(target, at(104, 60));
      expect(edits).toHaveLength(count);
      expect(store.getSong().tracks[0]!.notes[0]).toMatchObject({ id: "f1", start: 48 });
    },
  );

  test("unmount stops the drag", () => {
    const { at, edits, unmount } = setup();
    down(noteElement("f1"), at(30, 60));
    const count = edits.length;
    unmount();
    fireEvent.pointerMove(window, { pointerId: 1, ...at(104, 60) });
    expect(edits).toHaveLength(count);
  });
});

describe("PianoRoll pointers", () => {
  test("ignores a second pointer while the first one edits", () => {
    const { at, changesMade, selection } = setup();
    const target = noteElement("f1");
    down(target, at(30, 60));
    down(noteElement("f2"), at(76, 64), { pointerId: 2 });
    down(surface(), at(212, 70), { pointerId: 2 });
    move(surface(), at(300, 70), 2);
    up(surface(), at(300, 70), { pointerId: 2 });
    expect(selection()).toEqual([F1]);
    expect(changesMade()).toEqual([]);

    move(target, at(56, 60));
    expect(changesMade().map(({ commands }) => commands)).toEqual([
      updateNotes({ noteId: "f1", placementId: null, start: 48, pitch: 60 }),
    ]);
  });

  test.each([
    ["the middle button on a note", 1, () => noteElement("f1")],
    ["the middle button on an empty place", 1, surface],
    ["the right button on an empty place", 2, surface],
  ])("ignores %s", (_name, button, findTarget) => {
    const { at, edits, selects } = setup();
    for (const [target, position] of [[findTarget(), at(30, 60)]] as const) {
      down(target, position, { button });
      move(target, at(300, 75));
      up(target, at(300, 75), { button });
    }
    expect(edits).toEqual([]);
    expect(selects).toEqual([]);
  });
});

describe("PianoRoll right click", () => {
  const right = { button: 2 };

  test("deletes only the note under the pointer, and takes it out of the selection", () => {
    const { at, edits, selection, pitches } = setup({ selection: [F1, S1_COPY_2] });
    click(noteElement("f1"), at(30, 60), right);
    expect(edits.map(({ commands }) => commands)).toEqual([
      [{ type: "removeNotes", noteIds: ["f1"] }],
    ]);
    expect(selection()).toEqual([S1_COPY_2]);
    expect(pitches).toEqual([]);
  });

  test("deletes a section note in all copies", () => {
    const { at } = setup();
    click(noteElement("s1@verse-2"), at(312, 62), right);
    expect(document.querySelectorAll('[data-note-key^="s1@"]')).toHaveLength(0);
  });

  test("works on the resize part, and each click has its own gesture key", () => {
    const { at, edits } = setup();
    click(resizePart("f1"), at(46, 60), right);
    click(noteElement("f2"), at(76, 64), right);
    expect(new Set(edits.map(({ gesture }) => gesture)).size).toBe(2);
  });

  test("shows no browser menu on the surface", () => {
    setup();
    expect(fireEvent.contextMenu(noteElement("f1"))).toBe(false);
    expect(fireEvent.contextMenu(surface())).toBe(false);
  });

  test("does nothing in a read-only roll", () => {
    const { at, edits } = setup({ readOnly: true });
    click(noteElement("f1"), at(30, 60), right);
    expect(edits).toEqual([]);
  });

  test("does nothing during a drag", () => {
    const { at, changesMade } = setup();
    down(noteElement("f2"), at(76, 64));
    down(noteElement("f1"), at(30, 60), { ...right, pointerId: 2 });
    expect(changesMade()).toEqual([]);
  });
});

describe("PianoRoll keys", () => {
  test.each(["Delete", "Backspace"])("%s removes the selection and clears it", (key) => {
    const { edits, selection } = setup({ selection: [F1, S1_COPY_2] });
    pressKey(key);
    expect(edits.map(({ commands }) => commands)).toEqual([
      [{ type: "removeNotes", noteIds: ["f1", "s1"] }],
    ]);
    expect(selection()).toEqual([]);
  });

  test.each([
    ["ArrowRight", false, 56, 60],
    ["ArrowLeft", false, 40, 60],
    ["ArrowUp", false, 48, 61],
    ["ArrowDown", false, 48, 59],
    ["ArrowUp", true, 48, 72],
    ["ArrowDown", true, 48, 48],
  ])("%s with Shift %p moves the selection", (key, shiftKey, start, pitch) => {
    const song = makeSmallSong([note("a", 48, 24, 60)]);
    const selection = [{ noteId: "a", placementId: null }];
    const { edits } = setup({ song, selection, grid: "1/8T" });
    pressKey(key, { shiftKey });
    expect(edits.map(({ commands }) => commands)).toEqual([
      updateNotes({ noteId: "a", placementId: null, start, pitch }),
    ]);
  });

  test("each key press has a new gesture key", () => {
    const { edits, store } = setup({ selection: [F1] });
    pressKey("ArrowUp");
    pressKey("ArrowUp");
    pressKey("Delete");
    expect(edits).toHaveLength(3);
    expect(new Set(edits.map(({ gesture }) => gesture)).size).toBe(3);
    expect(store.getSong().tracks[0]!.notes.map(({ id }) => id)).toEqual(["f2"]);
  });

  test.each([{ ctrlKey: true }, { metaKey: true }])(
    "%p + A selects all notes of the track, also outside the range",
    (modifier) => {
      const { selection } = setup({ range: { from: 4, to: 6 } });
      pressKey("a", modifier);
      expect([...new Set(noteIds(selection()))]).toEqual(["f1", "f2", "s1", "s2"]);
    },
  );

  test("have no effect while the focus is outside the roll", () => {
    const { edits, selects } = setup({ selection: [F1] });
    fireEvent.keyDown(document.body, { key: "Delete" });
    fireEvent.keyDown(document.body, { key: "ArrowUp" });
    expect(edits).toEqual([]);
    expect(selects).toEqual([]);
  });
});

describe("PianoRoll that is read-only", () => {
  test("has no resize parts, but shows the notes", () => {
    setup({ readOnly: true });
    expect(noteElement("f1")).toBeDefined();
    expect(document.querySelectorAll("[data-resize]")).toHaveLength(0);
  });

  test("makes no edits with the pointer or the keys", () => {
    const { at, edits } = setup({ readOnly: true, selection: [F1] });
    for (const [target, position] of [
      [noteElement("f1"), at(30, 60)],
      [surface(), at(212, 70)],
    ] as const) {
      down(target, position);
      move(target, at(300, 75));
      up(target, at(300, 75));
    }
    pressKey("Delete");
    pressKey("ArrowUp");
    expect(edits).toEqual([]);
  });

  test("shows no area", () => {
    const { at } = setup({ readOnly: true, tool: "select" });
    down(surface(), at(10, 65));
    move(surface(), at(100, 58));
    expect(areas()).toHaveLength(0);
  });

  test("keeps the keys", () => {
    const { at, pitches } = setup({ readOnly: true });
    click(screen.getByRole("button", { name: "C4" }), at(0, 60));
    expect(pitches).toEqual([60]);
  });
});

describe("PianoRoll chords", () => {
  /** All notes that start at a tick, as pitches. */
  const pitchesAt = (song: Song, tick: number) =>
    flattenSong(song)
      .filter(({ start, trackId }) => start === tick && trackId === "lead")
      .map(({ pitch }) => pitch);

  test("a click adds, selects and plays the whole chord, in one undo step", () => {
    const { at, store, selection, pitches, initial } = setup({ chord: "minor-7" });
    fireEvent.pointerDown(surface(), { ...at(0, 60), button: 0, pointerId: 1 });
    fireEvent.pointerUp(surface(), { ...at(0, 60), pointerId: 1 });
    expect(pitchesAt(store.getSong(), 0)).toEqual([60, 63, 67, 70]);
    expect(selection()).toHaveLength(4);
    expect(pitches).toEqual([60, 63, 67, 70]);
    store.undo();
    expect(store.getSong()).toEqual(initial);
  });

  test("a drag gives all notes the same length", () => {
    const { at, store } = setup({ chord: "major" });
    fireEvent.pointerDown(surface(), { ...at(192, 60), button: 0, pointerId: 1 });
    fireEvent.pointerMove(surface(), { ...at(264, 60), pointerId: 1 });
    fireEvent.pointerUp(surface(), { ...at(264, 60), pointerId: 1 });
    const added = flattenSong(store.getSong()).filter(({ start }) => start === 192);
    expect(added.map(({ length }) => length)).toEqual([72, 72, 72]);
  });

  test("does not double a note that already sounds there", () => {
    const { at, store } = setup({ chord: "major" });
    fireEvent.pointerDown(surface(), { ...at(72, 60), button: 0, pointerId: 1 });
    // f2 sounds with pitch 64 from 48 to 96.
    expect(pitchesAt(store.getSong(), 72)).toEqual([60, 67]);
  });
});

describe("PianoRoll scale", () => {
  test("marks the root and the notes of the scale", () => {
    const scale = { root: 9, type: "minor-pentatonic" };
    const song = applyCommand(makeSong(), { type: "setScale", trackId: "lead", scale });
    setup({ song });
    const stops = surface().style.getPropertyValue("--ss-octave").match(/scale-(\w+)/g)!;
    // From B down to C: A is the root, and C, D, E and G are in the scale.
    const marked = stops.map((name) => name.slice("scale-".length));
    expect(marked).toEqual("out out root out in out out in out in out in".split(" "));
  });

  test("shows the usual rows without a scale", () => {
    setup();
    expect(surface().style.getPropertyValue("--ss-octave")).toBe("");
  });
});
