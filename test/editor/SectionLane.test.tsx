// Tests the section lane: what it shows, and drags, clicks and keys on a real session.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState, useSyncExternalStore } from "react";
import { SECTION_COLORS } from "../../src/editor/colors.ts";
import { trackName } from "../../src/editor/labels.ts";
import { createDrop, placeDrop, type SectionDrop } from "../../src/editor/sectionDrag.ts";
import { SectionLane, type SectionLaneProps } from "../../src/editor/SectionLane.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { createSongStore } from "../../src/song/store.ts";
import { trackWith } from "../song/build.ts";
import { deepFreeze } from "../song/songRules.ts";

/** Ticks in a bar of 4 beats. */
const BAR = 96;
const TRACK_IDS = ["lead", "bass", "drums"];
const ROW_HEIGHT = 100;
/** The lane is at the top of the row of its track. */
const LANE = { left: 100, width: 1000, height: 20 };
/** With this range, a bar is 100 px wide. */
const RANGE = { from: 0, to: 10 };
/** The place that the tests give to a section on the screen. */
const SECTION_RECT = { left: 210, top: 4, width: 180, height: 12 };

const VERSE_1 = "Section A, copy 1 of 2";
const VERSE_2 = "Section A, copy 2 of 2";
const RIFF = "Section B, copy 1 of 1";

/**
 * Make a frozen song of 12 bars.
 *
 *   lead:  section A ("verse", 2 bars) at bar 1 and at bar 6; a free note in bar 4
 *   bass:  the same copies of section A
 *   drums: section B ("riff", 1 bar) at bar 4
 */
function makeSong(): Song {
  const commands: SongCommand[] = [
    ...trackWith("lead", "kick"),
    ...trackWith("bass", "snare"),
    ...trackWith("drums", "tom"),
    {
      type: "addNotes",
      trackId: "lead",
      notes: [{ id: "free", pitch: 60, start: 4 * BAR, length: 12, velocity: 0.5 }],
    },
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["lead", "bass"],
      bar: 1,
      bars: 2,
    },
    { type: "placeSection", placementId: "verse-2", sectionId: "verse", bar: 6 },
    {
      type: "createSection",
      sectionId: "riff",
      placementId: "riff-1",
      trackIds: ["drums"],
      bar: 4,
      bars: 1,
    },
  ];
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars: 12 })));
}

const openSessions: Session[] = [];

afterEach(() => {
  cleanup();
  for (const session of openSessions.splice(0)) session.dispose();
});

type SetupOptions = Partial<Pick<SectionLaneProps, "trackId" | "range" | "selectedId" | "drop">>;

/** Render a lane in the row of its track, between the rows of the other tracks. */
function setUp({ trackId = "lead", range = RANGE, ...fixed }: SetupOptions = {}) {
  const song = makeSong();
  const engine = createFakeEngine();
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  const session = createSession({ store, player, engine, newId: () => `new${++count}` });
  openSessions.push(session);
  session.setRange(range);

  /** Each call of onDrop. */
  const drops: (SectionDrop | null)[] = [];
  /** The song at each call of onDrop. */
  const songs: Song[] = [];
  const onMenu = mock((_position: { x: number; y: number }) => {});

  function Harness() {
    const presentSong = useSyncExternalStore(session.subscribe, session.getSong);
    const { placementId } = useSyncExternalStore(session.subscribe, session.getState);
    const [drop, setDrop] = useState<SectionDrop | null>(null);
    return TRACK_IDS.map((id) => (
      <div key={id} data-track-row={id}>
        {id === trackId && (
          <SectionLane
            session={session}
            song={presentSong}
            trackId={id}
            range={range}
            selectedId={placementId}
            drop={drop}
            onDrop={(next) => {
              drops.push(next);
              songs.push(session.getSong());
              setDrop(next);
            }}
            onMenu={onMenu}
            {...fixed}
          />
        )}
      </div>
    ));
  }

  const { container, unmount } = render(<Harness />);
  // happy-dom has no layout, so the rows and the lane get fixed places.
  TRACK_IDS.forEach((id, index) => {
    const row = container.querySelector(`[data-track-row="${id}"]`)!;
    row.getBoundingClientRect = () =>
      new DOMRect(0, index * ROW_HEIGHT, LANE.left + LANE.width, ROW_HEIGHT);
  });
  const lane = screen.getByTestId("section-lane");
  const laneTop = TRACK_IDS.indexOf(trackId) * ROW_HEIGHT;
  lane.getBoundingClientRect = () => new DOMRect(LANE.left, laneTop, LANE.width, LANE.height);
  return { song, session, drops, songs, onMenu, lane, unmount, state: () => session.getState() };
}

/** Find the button of a section by its accessible name. */
function sectionButton(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

/** The middle of a bar, for the range of 10 bars. */
function xOf(bar: number): number {
  return LANE.left + (bar + 0.5) * (LANE.width / 10);
}

/** The middle of the lane of a track. */
function yOf(trackId: string): number {
  return TRACK_IDS.indexOf(trackId) * ROW_HEIGHT + LANE.height / 2;
}

const FIRST_POINTER = { pointerId: 1, isPrimary: true, pointerType: "mouse", button: 0, clientY: yOf("lead") };
const SECOND_POINTER = { ...FIRST_POINTER, pointerId: 2, isPrimary: false };

function press(element: Element, clientX: number, init: PointerEventInit = {}): void {
  fireEvent.pointerDown(element, { ...FIRST_POINTER, buttons: 1, clientX, ...init });
}

/** Move the pointer. The event bubbles from the body to the window. */
function moveTo(clientX: number, init: PointerEventInit = {}): void {
  fireEvent.pointerMove(document.body, { ...FIRST_POINTER, button: -1, buttons: 1, clientX, ...init });
}

function release(clientX: number, init: PointerEventInit = {}): void {
  fireEvent.pointerUp(document.body, { ...FIRST_POINTER, buttons: 0, clientX, ...init });
}

/** Read a CSS variable of a section: from its button, or from an element around it in the lane. */
function variableOf(button: HTMLElement, name: string): string {
  let element: HTMLElement | null = button;
  while (element && element.dataset.testid !== "section-lane") {
    const value = element.style.getPropertyValue(name);
    if (value) return value;
    element = element.parentElement;
  }
  return "";
}

/** Tell if a section, or the frame around it, has the class for a moved section. */
function isMoving(name: string): boolean {
  return sectionButton(name).closest(".is-moving") !== null;
}

/** The section and the first bar of all placements. */
function places(song: Song): [sectionId: string, bar: number][] {
  return song.placements.map(({ sectionId, bar }) => [sectionId, bar]);
}

describe("what the lane shows", () => {
  test("is a group with the name of the track", () => {
    const { song, lane } = setUp({ trackId: "bass" });
    const name = `Sections of ${trackName(song, song.tracks[1]!)}`;
    expect(screen.getByRole("group", { name })).toBe(lane);
  });

  test("has a button for each placement on its track, with name and number of the copy", () => {
    const { lane } = setUp();
    expect(within(lane).getAllByRole("button")).toEqual([sectionButton(VERSE_1), sectionButton(VERSE_2)]);
    expect(sectionButton(VERSE_1).textContent).toMatch(/^A.*1 of 2$/);
    expect(sectionButton(VERSE_2).textContent).toMatch(/^A.*2 of 2$/);
  });

  test("shows only the name of a section with one copy", () => {
    const { lane } = setUp({ trackId: "drums" });
    expect(within(lane).getAllByRole("button")).toEqual([sectionButton(RIFF)]);
    expect(sectionButton(RIFF).textContent).toBe("B");
  });

  test.each([
    ["the last bar of the first copy", { from: 2, to: 6 }, [VERSE_1]],
    ["the bars between the copies", { from: 3, to: 6 }, []],
    ["the first bar of the second copy", { from: 3, to: 7 }, [VERSE_2]],
  ])("shows only sections in the range: %s", (_, range, names) => {
    const { lane } = setUp({ range });
    expect(within(lane).queryAllByRole("button")).toEqual(names.map(sectionButton));
  });

  test("gives the place and the colour of a section, and keeps its text in view", () => {
    const { song } = setUp({ range: { from: 2, to: 6 } });
    const button = sectionButton(VERSE_1);
    expect(parseFloat(variableOf(button, "--ss-x"))).toBeCloseTo(-25);
    expect(parseFloat(variableOf(button, "--ss-w"))).toBeCloseTo(50);
    expect(parseFloat(variableOf(button, "--ss-button-x"))).toBeCloseTo(50);
    expect(variableOf(button, "--ss-section")).toBe(SECTION_COLORS[song.sections[0]!.color]!);
  });

  test("tells which section is selected", () => {
    setUp({ selectedId: "verse-2" });
    expect(sectionButton(VERSE_1).getAttribute("aria-pressed")).toBe("false");
    expect(sectionButton(VERSE_2).getAttribute("aria-pressed")).toBe("true");
  });

  test("marks only the section that the present drop moves", () => {
    setUp({ drop: placeDrop(makeSong(), "verse-1", 3, "move") });
    expect(isMoving(VERSE_1)).toBe(true);
    expect(isMoving(VERSE_2)).toBe(false);
  });

  test.each(["link", "independent"] as const)("does not mark the original of a copy: %s", (mode) => {
    setUp({ drop: placeDrop(makeSong(), "verse-1", 3, mode) });
    expect(isMoving(VERSE_1)).toBe(false);
  });
});

describe("drag on an empty place", () => {
  test("starts at a movement of 4 px, not before", () => {
    const { song, lane, drops } = setUp();
    press(lane, xOf(3));
    moveTo(xOf(3) + 3);
    expect(drops).toEqual([]);
    moveTo(xOf(3) + 4);
    const point = { bar: 3, trackId: "lead" };
    expect(drops).toEqual([createDrop(song, point, point)]);
  });

  test("gives each new drop once, in both directions from the pressed bar", () => {
    const { song, lane, drops } = setUp();
    const from = { bar: 4, trackId: "lead" };
    press(lane, xOf(4));
    moveTo(xOf(5));
    moveTo(xOf(5) + 20);
    moveTo(xOf(4));
    moveTo(xOf(3));
    expect(drops).toEqual([5, 4, 3].map((bar) => createDrop(song, from, { bar, trackId: "lead" })));
  });

  test("finds the bar also outside the lane", () => {
    // A bar is 250 px wide here.
    const { song, lane, drops } = setUp({ trackId: "drums", range: { from: 5, to: 9 } });
    const from = { bar: 5, trackId: "drums" };
    const clientY = yOf("drums");
    press(lane, LANE.left + 125, { clientY });
    moveTo(LANE.left - 375, { clientY });
    moveTo(LANE.left + LANE.width + 125, { clientY });
    expect(drops).toEqual([3, 9].map((bar) => createDrop(song, from, { bar, trackId: "drums" })));
  });

  test.each([
    ["in the row above", yOf("lead"), "lead"],
    ["in the row below", yOf("drums") + 50, "drums"],
    ["above the first row", -500, "lead"],
    ["below the last row", 5000, "drums"],
  ])("goes to the track under the pointer: %s", (_, clientY, trackId) => {
    const { song, lane, drops } = setUp({ trackId: "bass" });
    press(lane, xOf(9), { clientY: yOf("bass") });
    moveTo(xOf(9), { clientY });
    expect(drops).toEqual([createDrop(song, { bar: 9, trackId: "bass" }, { bar: 9, trackId })]);
  });

  test("makes the section on release, then gives null", () => {
    const { session, lane, drops, songs } = setUp();
    press(lane, xOf(8));
    moveTo(xOf(9));
    release(xOf(9));
    expect(places(session.getSong())).toEqual([
      ["verse", 1],
      ["riff", 4],
      ["verse", 6],
      ["new1", 8],
    ]);
    expect(drops).toHaveLength(2);
    expect(drops[1]).toBeNull();
    expect(songs[1]).toBe(session.getSong());
  });

  test("a release without a drag changes nothing", () => {
    const { song, session, lane, drops, state } = setUp();
    press(lane, xOf(8));
    release(xOf(8) + 3);
    moveTo(xOf(9));
    expect(session.getSong()).toBe(song);
    expect(state().message).toBeNull();
    expect(drops.filter(Boolean)).toEqual([]);
  });

  test("a release without space gives the drop to the session, which tells the problem", () => {
    const { song, session, lane, drops, state } = setUp();
    press(lane, xOf(3));
    moveTo(xOf(2));
    release(xOf(2));
    expect(drops[0]?.problem).toBe("overlap");
    expect(drops.at(-1)).toBeNull();
    expect(session.getSong()).toBe(song);
    expect(state().message?.isError).toBe(true);
  });
});

describe("drag of a section", () => {
  test("a press selects the track and the section at once, without a drag", () => {
    const { session, song, drops, state } = setUp({ trackId: "bass" });
    press(sectionButton(VERSE_2), xOf(6), { clientY: yOf("bass") });
    expect(state()).toMatchObject({ trackId: "bass", placementId: "verse-2" });
    moveTo(xOf(6) + 3, { clientY: yOf("bass") });
    expect(drops).toEqual([]);
    release(xOf(6) + 3, { clientY: yOf("bass") });
    expect(session.getSong()).toBe(song);
  });

  test("starts at 4 px, and the section keeps its place under the pointer", () => {
    const { song, drops } = setUp();
    // Bar 2 is the second bar of the section.
    press(sectionButton(VERSE_1), xOf(2));
    moveTo(xOf(2) + 4);
    moveTo(xOf(4));
    // The height of the pointer has no effect, so this is an equal drop.
    moveTo(xOf(4), { clientY: yOf("drums") });
    moveTo(xOf(1));
    expect(drops).toEqual([1, 3, 0].map((bar) => placeDrop(song, "verse-1", bar, "move")));
  });

  test.each([
    ["no key", {}, "move", [["verse", 3], ["riff", 4], ["verse", 6]]],
    ["Shift", { shiftKey: true }, "link", [["verse", 1], ["verse", 3], ["riff", 4], ["verse", 6]]],
    ["Ctrl", { ctrlKey: true }, "independent", [["verse", 1], ["new2", 3], ["riff", 4], ["verse", 6]]],
    ["Cmd", { metaKey: true }, "independent", [["verse", 1], ["new2", 3], ["riff", 4], ["verse", 6]]],
  ] as const)("the keys choose the mode of the drop: %s", (_, keys, mode, expected) => {
    const { song, session, drops, songs } = setUp();
    press(sectionButton(VERSE_1), xOf(1), keys);
    moveTo(xOf(3), keys);
    expect(drops).toEqual([placeDrop(song, "verse-1", 3, mode)]);
    release(xOf(3), keys);
    expect(places(session.getSong())).toEqual(expected.map(([id, bar]) => [id, bar]));
    expect(drops).toHaveLength(2);
    expect(drops[1]).toBeNull();
    expect(songs[1]).toBe(session.getSong());
  });

  test.each([
    ["Shift", "shiftKey", "link"],
    ["Control", "ctrlKey", "independent"],
    ["Meta", "metaKey", "independent"],
  ] as const)("the mode changes at once when %s goes down and up", (key, flag, mode) => {
    const { song, drops } = setUp();
    press(sectionButton(VERSE_1), xOf(1));
    moveTo(xOf(3));
    fireEvent.keyDown(document.body, { key, [flag]: true });
    fireEvent.keyUp(document.body, { key, [flag]: false });
    const modes = ["move", mode, "move"] as const;
    expect(drops).toEqual(modes.map((each) => placeDrop(song, "verse-1", 3, each)));
  });

  test("a key before the pointer moved 4 px starts no drag", () => {
    const { drops } = setUp();
    press(sectionButton(VERSE_1), xOf(1));
    fireEvent.keyDown(document.body, { key: "Shift", shiftKey: true });
    expect(drops).toEqual([]);
    moveTo(xOf(3), { shiftKey: true });
    expect(drops.map((drop) => drop?.mode)).toEqual(["link"]);
  });
});

describe("start and end of a drag", () => {
  test.each([
    ["middle", 1, 4],
    ["right", 2, 2],
  ])("the %s button starts nothing", (_, button, buttons) => {
    const { lane, drops, state } = setUp();
    for (const target of [lane, sectionButton(VERSE_1)]) {
      press(target, xOf(3), { button, buttons });
      moveTo(xOf(5), { buttons });
      release(xOf(5), { button });
    }
    expect(drops.filter(Boolean)).toEqual([]);
    expect(state().placementId).toBeNull();
  });

  test("a second pointer has no effect during a drag", () => {
    const { session, lane, drops, state } = setUp();
    press(lane, xOf(8));
    moveTo(xOf(9));
    press(sectionButton(VERSE_2), xOf(6), SECOND_POINTER);
    moveTo(xOf(3), SECOND_POINTER);
    release(xOf(3), SECOND_POINTER);
    expect(state().placementId).toBeNull();
    expect(drops).toHaveLength(1);
    moveTo(xOf(8));
    release(xOf(8));
    expect(drops.map((drop) => drop?.bars)).toEqual([2, 1, undefined]);
    expect(session.getSong().placements).toHaveLength(4);
  });

  test.each([
    ["Escape", () => fireEvent.keyDown(document.body, { key: "Escape" })],
    ["a pointer cancel", () => fireEvent.pointerCancel(document.body, FIRST_POINTER)],
    ["unmount", (unmount: () => void) => unmount()],
  ])("%s ends the drag without a change", (_, end) => {
    const { song, session, drops, unmount } = setUp();
    press(sectionButton(VERSE_1), xOf(1));
    moveTo(xOf(3));
    end(unmount);
    expect(drops).toEqual([placeDrop(song, "verse-1", 3, "move"), null]);
    moveTo(xOf(4));
    release(xOf(4));
    expect(drops).toHaveLength(2);
    expect(session.getSong()).toBe(song);
  });
});

/** Open the context menu. Gives false if the browser's own menu stays closed. */
function openContextMenu(element: Element, init: PointerEventInit): boolean {
  const event = new PointerEvent("contextmenu", { bubbles: true, cancelable: true, ...init });
  return fireEvent(element, event);
}

describe("menu, double click and keys", () => {
  test("a right click on a section selects it and opens the menu at the pointer", () => {
    const { onMenu, state } = setUp({ trackId: "bass" });
    const pointer = { pointerId: 1, pointerType: "mouse", button: 2, clientX: 260, clientY: 107 };
    expect(openContextMenu(sectionButton(VERSE_1), pointer)).toBe(false);
    expect(state()).toMatchObject({ trackId: "bass", placementId: "verse-1" });
    expect(onMenu.mock.calls).toEqual([[{ x: 260, y: 107 }]]);
  });

  test("a right click on an empty place opens no menu", () => {
    const { lane, onMenu } = setUp();
    const pointer = { pointerId: 1, pointerType: "mouse", button: 2, clientX: xOf(4), clientY: 10 };
    expect(openContextMenu(lane, pointer)).toBe(false);
    expect(onMenu).not.toHaveBeenCalled();
  });

  test.each([
    ["at 0,0", { clientX: 0, clientY: 0 }],
    ["without a pointer", { clientX: 300, clientY: 10, pointerId: -1, pointerType: "" }],
  ])("the context menu key opens the menu at the lower left corner of the section: %s", (_, init) => {
    const { lane, onMenu, state } = setUp();
    const button = sectionButton(VERSE_1);
    const { left, top, width, height } = SECTION_RECT;
    // The button and a frame around it have the same place.
    for (let element = button; element !== lane; element = element.parentElement!) {
      element.getBoundingClientRect = () => new DOMRect(left, top, width, height);
    }
    button.focus();
    expect(openContextMenu(button, init)).toBe(false);
    expect(state().placementId).toBe("verse-1");
    expect(onMenu.mock.calls).toEqual([[{ x: left, y: top + height }]]);
  });

  test("a double click on a section shows exactly its bars", () => {
    const { state } = setUp();
    fireEvent.doubleClick(sectionButton(VERSE_2));
    expect(state().range).toEqual({ from: 6, to: 8 });
  });

  test.each([
    ["Enter", "Enter"],
    ["Space", " "],
  ])("%s on a focused section selects it", (_, key) => {
    const { state } = setUp({ trackId: "bass" });
    const button = sectionButton(VERSE_2);
    button.focus();
    // A browser makes a click from these keys, if the page does not prevent it.
    const isDownFree = fireEvent.keyDown(button, { key });
    const isUpFree = fireEvent.keyUp(button, { key });
    if (isDownFree && isUpFree) fireEvent.click(button, { detail: 0 });
    expect(state()).toMatchObject({ trackId: "bass", placementId: "verse-2" });
  });
});
