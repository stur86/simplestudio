// Tests an open chord track, its rhythm, the overlays and the drag of tracks, on a real session.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { spacedPitches } from "../../src/editor/ChordKeys.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { ChordTrack } from "../../src/song/model.ts";
import { chordsOfTrack } from "../../src/song/query.ts";
import { createSongStore } from "../../src/song/store.ts";
import { StudioApp } from "../../src/studio/StudioApp.tsx";
import { noSoundInput } from "../melody/sounds.ts";
import { createMemoryLibrary } from "../song/memoryLibrary.ts";
import { trackWith } from "../song/build.ts";
import { expectValidSong } from "../song/songRules.ts";

/** The rhythm shows 8 bars, so with 4 beats of 24 ticks a beat is 100 px. */
const LINE = { left: 0, top: 0, width: 3200, height: 30 };
/** Each row of a track is this high. */
const ROW = 100;

let session: Session;
const engines: ReturnType<typeof createFakeEngine>[] = [];

beforeEach(() => {
  // happy-dom has no layout.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.dataset.testid === "roll-surface") {
      return new DOMRect(LINE.left, LINE.top, LINE.width, LINE.height);
    }
    if (this.dataset.trackRow) {
      const rows = [...document.querySelectorAll("[data-track-row]")];
      return new DOMRect(0, rows.indexOf(this) * ROW, 400, ROW);
    }
    if (this.className === "ss-song-tab-rows") return new DOMRect(0, -1000, 400, 3000);
    return Element.prototype.getBoundingClientRect.call(this);
  };
});

afterEach(() => {
  cleanup();
  session.dispose();
  engines.length = 0;
  Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
});

/** Show the studio with the tracks "lead", "bass" and the open chord track "ch". */
function setUp(...more: SongCommand[]): void {
  const song = [
    ...trackWith("lead", "electric-piano"),
    ...trackWith("bass", "harp"),
    { type: "addChordTrack", trackId: "ch", instrumentId: "lead" } as const,
    ...more,
  ].reduce(applyCommand, createSong({ bars: 8 }));
  const engine = createFakeEngine();
  engines.push(engine);
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  session = createSession({ store, player, engine, newId: () => `new${++count}` });
  session.openTrack("ch");
  render(
    <EngineProvider engine={engine}>
      <StudioApp
        session={session}
        player={player}
        newSong={createSong}
        library={createMemoryLibrary()}
        soundInput={noSoundInput}
        renderAudio={async () => null}
        saveFile={() => {}}
        agentUrl={null}
        goHome={null}
      />
    </EngineProvider>,
  );
}

const track = () => session.getSong().tracks.find(({ id }) => id === "ch") as ChordTrack;
const chords = () => chordsOfTrack(session.getSong(), "ch").map(({ bar, pitch, type }) => [bar, pitch, type]);
const cell = (name: string) => screen.getByRole("button", { name });
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value } });
const chord = (bar: number, pitch = 60): SongCommand => ({
  type: "setChord",
  trackId: "ch",
  bar,
  chord: { pitch, type: "major" },
});

describe("the chords", () => {
  test("a click adds a chord and lets the user hear it, and the lists change it", () => {
    setUp();
    fireEvent.click(cell("Bar 1: no chord"));
    expect(chords()).toHaveLength(1);
    expect(engines[0]!.notes).toHaveLength(3);
    choose("Root of the chord", "9");
    choose("Octave of the chord", "3");
    choose("Type of the chord", "minor");
    expect(chords()).toEqual([[0, 57, "minor"]]);
    expect(cell("Bar 1: Am").getAttribute("aria-pressed")).toBe("true");
    // The next bar starts with the last chord.
    fireEvent.click(cell("Bar 3: no chord"));
    expect(chords()).toEqual([[0, 57, "minor"], [2, 57, "minor"]]);
    expectValidSong(session.getSong());
  });

  test("a click on a chord only selects it", () => {
    setUp(chord(1));
    const before = session.getSong();
    fireEvent.click(cell("Bar 2: C"));
    expect(screen.getByRole("group", { name: "Chord of bar 2" })).toBeTruthy();
    expect(session.getSong()).toBe(before);
  });

  test("a right click, Delete and the list remove a chord, and the arrows change the bar", () => {
    setUp(chord(0), chord(1), chord(2));
    fireEvent.contextMenu(cell("Bar 1: C"));
    fireEvent.click(cell("Bar 2: C"));
    fireEvent.keyDown(cell("Bar 2: C"), { key: "Delete" });
    fireEvent.keyDown(cell("Bar 2: no chord"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(cell("Bar 3: C"));
    expect(chords()).toEqual([[2, 60, "major"]]);
    choose("Type of the chord", "");
    expect(chords()).toEqual([]);
  });
});

describe("the keys", () => {
  test("the notes of the visible chords have their names, and a press plays one", () => {
    setUp({ type: "setChord", trackId: "ch", bar: 0, chord: { pitch: 57, type: "major" } });
    const names = [...document.querySelectorAll(".ss-chord-keys .ss-roll-key-name")].map((name) => name.textContent);
    expect(names).toEqual(["E4", "C♯4", "A3"]);
    fireEvent.pointerDown(cell("E4"), { button: 0 });
    expect(engines[0]!.notes.map(({ note }) => note.pitch)).toEqual([64]);
  });

  test("without chords there are no keys", () => {
    setUp();
    expect(document.querySelector(".ss-chord-keys .ss-roll-key")).toBeNull();
  });

  test("names that would touch are left out, from the lowest note up", () => {
    expect([...spacedPitches([64, 60, 67, 61], 4)]).toEqual([60, 64, 67]);
    expect([...spacedPitches([60, 61, 62, 63], 5)]).toEqual([60, 62]);
    expect([...spacedPitches([60, 61], 12)]).toEqual([60, 61]);
  });
});

describe("the rhythm", () => {
  const surface = () => screen.getByTestId("roll-surface");
  const at = (x: number) => ({ clientX: x, clientY: 15, pointerId: 1, button: 0 });
  /** Drag along the line, without a release. */
  function drag(target: Element, from: number, to: number): void {
    fireEvent.pointerDown(target, at(from));
    fireEvent.pointerMove(window, at(to));
  }
  const release = () => fireEvent.pointerUp(window, at(0));
  /** The start in the bar and the length of each hit. */
  const hits = (bar = 0) =>
    chordsOfTrack(session.getSong(), "ch")
      .find((chord) => chord.bar === bar)!
      .rhythm.map(({ start, length }) => [start, length]);
  const selected = () => surface().querySelectorAll(".ss-note.is-selected").length;
  const blocks = () => [...surface().querySelectorAll(".ss-note")];
  const hit = (start: number, length: number) => ({ start, length, velocity: 0.8 });
  const rhythm = (bar: number, ...rhythm: ReturnType<typeof hit>[]): SongCommand => ({
    type: "setRhythm",
    trackId: "ch",
    bar,
    rhythm,
  });
  const two = rhythm(0, hit(0, 24), hit(48, 12));

  test("hits are drawn with a length, in one undo step", () => {
    setUp(chord(0), rhythm(0));
    const before = session.getSong();
    drag(surface(), 100, 250);
    fireEvent.pointerMove(window, at(300));
    release();
    expect(hits()).toEqual([[24, 48]]);
    expect(selected()).toBe(1);
    act(() => session.undo());
    expect(session.getSong()).toBe(before);
  });

  test("a hit moves and gets another length, and a right click deletes it", () => {
    setUp(chord(0), chord(1), two);
    drag(blocks()[0]!, 10, 110);
    release();
    expect(hits()).toEqual([[24, 24], [48, 12]]);
    expect(selected()).toBe(1);
    drag(blocks()[1]!.querySelector("[data-resize]")!, 245, 395);
    release();
    expect(hits()).toEqual([[24, 24], [48, 48]]);
    fireEvent.pointerDown(blocks()[0]!, { ...at(110), button: 2 });
    expect(hits()).toEqual([[48, 48]]);
  });

  test("a hit that passes over another one does not change it", () => {
    setUp(chord(0), chord(1), two);
    drag(blocks()[0]!, 10, 210);
    // Here they are at one place, and the moved one stays.
    expect(hits()).toEqual([[48, 24]]);
    fireEvent.pointerMove(window, at(310));
    release();
    expect(hits()).toEqual([[48, 12], [72, 24]]);
  });

  test("each bar has its own hits, and a hit can go to another bar with a chord", () => {
    setUp(chord(0), chord(1), two);
    drag(blocks()[0]!, 10, 510);
    expect(hits(0)).toEqual([[48, 12]]);
    expect(hits(1)).toEqual([[0, 24], [24, 24]]);
    // Bar 3 has no chord, so the hit goes back to its old place.
    fireEvent.pointerMove(window, at(910));
    expect(hits(0)).toEqual([[0, 24], [48, 12]]);
    expect(hits(1)).toEqual([[0, 96]]);
    release();
  });

  test("a hit in an empty bar is refused", () => {
    setUp(chord(0));
    const before = session.getSong();
    drag(surface(), 900, 1000);
    release();
    expect(session.getSong()).toEqual(before);
    expect(surface().querySelectorAll(".ss-beat-line-gap")).toHaveLength(7);
  });

  test("a hit that goes to the linked copy of its bar is not lost", () => {
    const section = { sectionId: "s", bar: 0, bars: 1, trackIds: ["ch"] };
    setUp(
      chord(0),
      two,
      { type: "createSection", placementId: "p1", ...section },
      { type: "placeSection", placementId: "p2", sectionId: "s", bar: 1 },
    );
    drag(blocks()[2]!, 410, 10);
    release();
    expect(hits(0)).toEqual([[0, 24], [48, 12]]);
    expect(hits(1)).toEqual(hits(0));
  });

  test("a new chord starts with the rhythm of the one before, and can then differ", () => {
    setUp(chord(0), two);
    fireEvent.click(cell("Bar 2: no chord"));
    expect(hits(1)).toEqual([[0, 24], [48, 12]]);
    fireEvent.pointerDown(blocks()[2]!, { ...at(410), button: 2 });
    expect(hits(1)).toEqual([[48, 12]]);
    expect(hits(0)).toEqual([[0, 24], [48, 12]]);
  });

  test("Escape takes a drag back", () => {
    setUp(chord(0), chord(1), two);
    const before = hits();
    drag(blocks()[0]!, 10, 110);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(hits()).toEqual(before);
    expect(session.getState().canUndo).toBe(false);
  });
});

test("the controls change the way to play, and turn the track into notes", () => {
  setUp(chord(0));
  fireEvent.change(screen.getByRole("combobox", { name: "Way to play the chords" }), {
    target: { selectedIndex: 1 },
  });
  expect(track().mode).toBe("up");
  fireEvent.click(screen.getByRole("button", { name: "Turn into note track" }));
  expect(session.getSong().tracks[2]!.notes).toHaveLength(1);
  expect(screen.getByRole("group", { name: /^Piano roll/ })).toBeTruthy();
});

test("select all and paste do nothing on a chord track", () => {
  setUp(chord(0), {
    type: "addNotes",
    trackId: "lead",
    notes: [{ id: "n", pitch: 60, start: 0, length: 9, velocity: 1 }],
  });
  act(() => {
    session.selectTrack("lead");
    session.selectAll();
    session.copy();
    session.selectTrack("ch");
    session.selectAll();
  });
  expect(session.getState().notes).toEqual([]);
  const before = session.getSong();
  act(() => session.paste());
  expect(session.getSong()).toBe(before);
  expect(session.getState().message?.isError).toBe(true);
});

describe("the overlays", () => {
  /** Choose the item of the View menu. */
  function openOverlays(): void {
    fireEvent.click(screen.getByRole("menuitem", { name: "View" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Overlays..." }));
  }

  const box = (name: string) => screen.getByRole<HTMLInputElement>("checkbox", { name });

  test("the table chooses which tracks show behind a track", () => {
    setUp(chord(0, 57), { type: "addDrumTrack", trackId: "drums", rows: [{ instrumentId: "lead", pitch: 60 }] });
    openOverlays();
    // Two note tracks, each with the other one and the chords. No drums.
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    const name = "Show 3. Chords behind 1. Electric Piano";
    fireEvent.click(box(name));
    expect(box(name).checked).toBe(true);
    expect(session.getSong().tracks[0]!.overlays).toEqual(["ch"]);

    act(() => session.openTrack("lead"));
    const row = document.querySelector('[data-track-row="lead"]')!;
    expect(row.querySelector(".ss-chord-names")?.textContent).toBe("A");
    expect(row.querySelectorAll(".ss-ghost-notes")).toHaveLength(1);
    expect(row.querySelectorAll(".ss-chord-mark").length).toBeGreaterThan(12);

    fireEvent.click(box(name));
    expect(session.getSong().tracks[0]!.overlays).toBeUndefined();
  });

  test("the dialog tells what is missing if there is no pair", () => {
    setUp({ type: "removeTrack", trackId: "bass" }, { type: "removeTrack", trackId: "lead" });
    openOverlays();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getByText(/Add a note track/)).toBeTruthy();
  });
});

describe("the drag of a track", () => {
  const order = () => session.getSong().tracks.map(({ id }) => id);
  const row = (id: string) => document.querySelector(`[data-track-row="${id}"]`)!;
  const at = (clientY: number) => ({ clientY, clientX: 0, pointerId: 1, button: 0 });
  /** Drag a track to a height, without a release. */
  function drag(id: string, from: number, to: number): void {
    fireEvent.pointerDown(screen.getByTestId(`grip-${id}`), at(from));
    fireEvent.pointerMove(window, at(to));
  }

  test("changes the order at the release, in one undo step", () => {
    setUp();
    drag("lead", 10, 170);
    expect(order()).toEqual(["lead", "bass", "ch"]);
    expect(row("lead").className).toContain("is-moved");
    expect(row("ch").className).toContain("is-before");
    fireEvent.pointerMove(window, at(290));
    expect(row("ch").className).toContain("is-after");
    fireEvent.pointerUp(window, at(290));
    expect(order()).toEqual(["bass", "ch", "lead"]);
    // The grip does not open the track.
    expect(session.getState().trackId).toBe("ch");
    act(() => session.undo());
    expect(order()).toEqual(["lead", "bass", "ch"]);
  });

  test("Escape, a click and a return to the same place change nothing", () => {
    setUp();
    drag("ch", 210, 10);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(window, at(10));
    drag("ch", 210, 212);
    fireEvent.pointerUp(window, at(212));
    drag("ch", 210, 10);
    fireEvent.pointerMove(window, at(210));
    fireEvent.pointerUp(window, at(210));
    expect(order()).toEqual(["lead", "bass", "ch"]);
    expect(session.getState().canUndo).toBe(false);
  });
});

test("a dropped section tells how many chords it replaced", () => {
  setUp(chord(0), chord(4), {
    type: "createSection",
    sectionId: "s",
    placementId: "p",
    trackIds: ["ch"],
    bar: 0,
    bars: 1,
  });
  const [covered] = chordsOfTrack(session.getSong(), "ch").filter(({ bar }) => bar === 4);
  act(() =>
    session.drop({
      mode: "link",
      bar: 4,
      bars: 1,
      trackIds: ["ch"],
      sectionId: "s",
      placementId: "p",
      problem: null,
      covered: [],
      coveredChords: [covered!],
    }),
  );
  expect(session.getState().message?.text).toBe("Replaced 1 chord");
  expect(chords()).toEqual([[0, 60, "major"], [4, 60, "major"]]);
});
