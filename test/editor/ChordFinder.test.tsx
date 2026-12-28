// Tests the Chords tool: the list of chords with a note, and the drag of a chord to a track.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { chordsOfTrack } from "../../src/song/query.ts";
import { createSongStore } from "../../src/song/store.ts";
import { StudioApp } from "../../src/studio/StudioApp.tsx";
import { noSoundInput } from "../melody/sounds.ts";
import { createMemoryLibrary } from "../song/memoryLibrary.ts";
import { trackWith } from "../song/build.ts";
import { expectValidSong } from "../song/songRules.ts";

/** The bars begin here; 8 bars of 100 px. */
const LEFT = 200;
const ROW = 1000;
/** The roll shows 88 pitches from C8 (108) down, each 10 px high. */
const yOf = (pitch: number, row = 0) => row * ROW + (108 - pitch) * 10 + 5;
const xOf = (bar: number) => LEFT + bar * 100 + 5;

let session: Session;
let engine: ReturnType<typeof createFakeEngine>;

beforeEach(() => {
  // happy-dom has no layout.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const rows = [...document.querySelectorAll("[data-track-row]")];
    const row = rows.findIndex((candidate) => candidate.contains(this));
    if (this.dataset.trackRow) return new DOMRect(0, row * ROW, 1000, ROW);
    if (this.className === "ss-section-lane") return new DOMRect(LEFT, row * ROW, 800, 0);
    if (this.dataset.testid === "roll-surface") return new DOMRect(LEFT, row * ROW, 800, 880);
    if (this.className === "ss-song-tab-rows") return new DOMRect(0, 0, 1000, rows.length * ROW);
    if (this.className === "ss-new-chord-track") return new DOMRect(0, rows.length * ROW, 1000, 40);
    return Element.prototype.getBoundingClientRect.call(this);
  };
});

afterEach(() => {
  cleanup();
  session.dispose();
  Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
});

/** Show the open track "lead" in C major with an E4 in bar 0, and "bass", with the Chords tool. */
function setUp(...more: SongCommand[]): void {
  const commands: SongCommand[] = [
    ...trackWith("lead", "electric-piano"),
    ...trackWith("bass", "harp"),
    { type: "setScale", trackId: "lead", scale: { root: 0, type: "major" } },
    {
      type: "addNotes",
      trackId: "lead",
      notes: [{ id: "n", pitch: 64, start: 0, length: 24, velocity: 0.8 }],
    },
    ...more,
  ];
  const song = commands.reduce(applyCommand, createSong({ bars: 8 }));
  engine = createFakeEngine();
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  session = createSession({ store, player, engine, newId: () => `new${++count}` });
  session.openTrack("lead");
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
  fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "Chords" }));
}

const chordTrack: SongCommand = { type: "addChordTrack", trackId: "ch", instrumentId: "lead" };
const chord = (bar: number, pitch: number): SongCommand => ({
  type: "setChord",
  trackId: "ch",
  bar,
  chord: { pitch, type: "major", rhythm: [{ start: 24, length: 12, velocity: 0.5 }] },
});
const at = (clientX: number, clientY: number) => ({ clientX, clientY, pointerId: 1, button: 0 });
const surface = () => screen.getAllByTestId("roll-surface")[0]!;
const list = () => screen.queryByRole("dialog", { name: "Chords with E" });
const status = () => screen.getByRole("status").textContent;
/** Open the list for the E4 in a bar. */
const open = (bar = 0) => fireEvent.pointerDown(surface(), at(xOf(bar), yOf(64)));
/** Drag a chord of the list, without a release. */
function drag(name: RegExp, x: number, y: number): void {
  fireEvent.pointerDown(screen.getByRole("button", { name }), at(0, 0));
  fireEvent.pointerMove(window, at(x, y));
}
const release = () => fireEvent.pointerUp(window, at(0, 0));
const chords = (trackId = "ch") =>
  chordsOfTrack(session.getSong(), trackId).map(({ bar, pitch, type }) => [bar, pitch, type]);
const notes = (index: number) =>
  session.getSong().tracks[index]!.notes.map(({ pitch, start, length }) => [pitch, start, length]);

const AM = /^Am: E is the fifth/;

describe("the list", () => {
  test("a point at a note tells its chords in the status line, until the pointer leaves", () => {
    setUp(chordTrack, chord(0, 60), { type: "setOverlays", trackId: "lead", overlayIds: ["ch"] });
    fireEvent.pointerMove(surface(), at(xOf(0), yOf(64)));
    expect(status()).toStartWith("E: C, Am, Em");
    expect(status()).toContain("The third of C, the chord of bar 1");
    fireEvent.pointerMove(surface(), at(xOf(0), yOf(65)));
    expect(status()).toContain("Not in C");
    fireEvent.pointerLeave(surface());
    expect(status()).toStartWith("Chords: point");
  });

  test("a click opens it and does not change the song, and a click on a chord plays it", () => {
    setUp();
    const before = session.getSong();
    open();
    expect(document.activeElement).toBe(list());
    expect(within(list()!).getByText("In the scale")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: AM }));
    // The clicked E4 is in the chord.
    expect(engine.notes.map(({ note }) => note.pitch)).toEqual([57, 60, 64]);
    expect(session.getSong()).toBe(before);
  });

  test("Escape, a press outside and another tool close it", () => {
    setUp();
    open();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(list()).toBeNull();
    open();
    fireEvent.pointerDown(document.body);
    expect(list()).toBeNull();
    open();
    act(() => session.setTool("draw"));
    expect(list()).toBeNull();
  });

  test("a drum track has no list", () => {
    setUp({ type: "addDrumTrack", trackId: "drums", rows: [{ instrumentId: "lead", pitch: 60 }] });
    act(() => session.openTrack("drums"));
    fireEvent.pointerDown(surface(), at(xOf(0), 2005));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the drag of a chord", () => {
  test("to a chord track sets the chord of a bar and keeps the rhythm, in one undo step", () => {
    setUp(chordTrack, chord(1, 48));
    const before = session.getSong();
    open();
    drag(AM, xOf(1), 2500);
    expect(screen.getByTestId("chord-drop").textContent).toBe("Am");
    expect(session.getSong()).toBe(before);
    release();
    // The A that is nearest to the C3 that was there.
    expect(chords()).toEqual([[1, 45, "minor"]]);
    const [changed] = chordsOfTrack(session.getSong(), "ch");
    expect(changed!.rhythm).toEqual([{ start: 24, length: 12, velocity: 0.5 }]);
    expect(list()).toBeNull();
    expect(session.getState().trackId).toBe("lead");
    act(() => session.undo());
    expect(session.getSong()).toBe(before);
  });

  test("to the open note track shows the notes, and adds them at the grid step and the octave", () => {
    setUp();
    open();
    // Beat 3 of bar 2, near A3.
    drag(AM, xOf(1) + 50, yOf(58));
    expect(screen.getByTestId("preview-notes").children).toHaveLength(3);
    release();
    expect(notes(0)).toEqual([[64, 0, 24], [57, 144, 48], [60, 144, 48], [64, 144, 48]]);
    expect(session.getState().notes).toHaveLength(3);
    expect(screen.queryByTestId("preview-notes")).toBeNull();
    expectValidSong(session.getSong());
  });

  test("a note that is there already is not added again", () => {
    setUp();
    open();
    drag(AM, xOf(0), yOf(57));
    release();
    expect(notes(0).filter(([pitch]) => pitch === 64)).toEqual([[64, 0, 24]]);
    expect(notes(0)).toHaveLength(3);
  });

  test("to a closed note track adds the notes for the full bar, and opens the track", () => {
    setUp();
    open();
    drag(AM, xOf(2) + 70, 1500);
    release();
    expect(notes(1).map(([, start, length]) => [start, length])).toEqual([[192, 96], [192, 96], [192, 96]]);
    expect(session.getState()).toMatchObject({ trackId: "bass", isTrackOpen: true });
    expect(session.getState().notes).toHaveLength(3);
  });

  test("below the tracks makes a chord track, but only if there is none", () => {
    setUp();
    open();
    drag(AM, xOf(3), 2020);
    // The place is there from the first move on, so the next one finds it.
    expect(screen.getByText("New chord track")).toBeTruthy();
    fireEvent.pointerMove(window, at(xOf(3) + 1, 2020));
    release();
    const track = session.getSong().tracks[2]!;
    expect(chords(track.id).map(([bar, , type]) => [bar, type])).toEqual([[3, "minor"]]);
    expectValidSong(session.getSong());
    open();
    drag(AM, xOf(3), 3020);
    expect(screen.queryByText("New chord track")).toBeNull();
  });

  test("Escape cancels only the drag, and a drop on drums or beside the bars does nothing", () => {
    setUp({ type: "addDrumTrack", trackId: "drums", rows: [{ instrumentId: "lead", pitch: 60 }] });
    const before = session.getSong();
    open();
    drag(AM, xOf(0), yOf(57));
    fireEvent.keyDown(window, { key: "Escape" });
    release();
    expect(list()).toBeTruthy();
    for (const [x, y] of [[xOf(0), 2500], [50, 500]] as const) {
      drag(AM, x, y);
      release();
    }
    expect(session.getSong()).toBe(before);
  });

  test("to one copy of a section changes all copies", () => {
    setUp(
      chordTrack,
      chord(0, 60),
      { type: "createSection", sectionId: "s", placementId: "p1", trackIds: ["ch"], bar: 0, bars: 1 },
      { type: "placeSection", placementId: "p2", sectionId: "s", bar: 4 },
    );
    open();
    drag(AM, xOf(4), 2500);
    release();
    expect(chords()).toEqual([[0, 57, "minor"], [4, 57, "minor"]]);
  });
});
