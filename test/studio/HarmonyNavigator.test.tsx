// Tests the harmony navigator in the studio: the search, the ranks, and its effect on the song.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { createSongStore } from "../../src/song/store.ts";
import { StudioApp } from "../../src/studio/StudioApp.tsx";
import { trackWith } from "../song/build.ts";
import { noSoundInput } from "../melody/sounds.ts";
import { createMemoryLibrary } from "../song/memoryLibrary.ts";

let session: Session;
let engine: ReturnType<typeof createFakeEngine>;

beforeEach(() => {
  // happy-dom has no layout. Each row is 1000 px high; 8 bars of 100 px begin at x = 200.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const rows = [...document.querySelectorAll("[data-track-row]")];
    const row = rows.findIndex((candidate) => candidate.contains(this));
    if (this.dataset.trackRow) return new DOMRect(0, row * 1000, 1000, 1000);
    if (this.className === "ss-section-lane") return new DOMRect(200, row * 1000, 800, 0);
    if (this.className === "ss-song-tab-rows") return new DOMRect(0, 0, 1000, rows.length * 1000);
    return Element.prototype.getBoundingClientRect.call(this);
  };
});
afterEach(() => {
  cleanup();
  session.dispose();
  Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
});

/** Show the closed tracks "lead" and "bass" and a chord track, and open the navigator. */
function setUp(...more: SongCommand[]): void {
  const commands: SongCommand[] = [
    ...trackWith("lead", "electric-piano"),
    ...trackWith("bass", "harp"),
    { type: "addChordTrack", trackId: "ch", instrumentId: "lead" },
    ...more,
  ];
  engine = createFakeEngine();
  const store = createSongStore(commands.reduce(applyCommand, createSong({ bars: 8 })));
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  session = createSession({ store, player, engine, newId: () => `new${++count}` });
  session.selectTrack("lead");
  render(
    <EngineProvider engine={engine}>
      <StudioApp
        session={session}
        player={player}
        newSong={createSong}
        library={createMemoryLibrary()}
        renderAudio={async () => null}
        saveFile={() => {}}
        soundInput={noSoundInput}
        agentUrl={null}
        goHome={null}
      />
    </EngineProvider>,
  );
  toggle();
}

/** Use the item of the Tools menu. */
function toggle(): void {
  fireEvent.click(screen.getByRole("menuitem", { name: "Tools" }));
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Harmony navigator" }));
}
const panel = () => screen.queryByRole("dialog", { name: "Harmony navigator" });
const column = (name: string) => within(within(panel()!).getByRole("region", { name }));
const button = (name: string | RegExp) => within(panel()!).getByRole<HTMLButtonElement>("button", { name });
/** The names of the first results of a column. */
const results = (name: string, count = 3) =>
  column(name).getAllByRole("button").slice(0, count).map((item) => item.getAttribute("aria-label"));
const choose = (name: string, item: string) => fireEvent.click(column(name).getByRole("button", { name: item }));
const scales = () => session.getSong().tracks.map((track) => ("scale" in track ? track.scale : undefined));

describe("the window", () => {
  test("the menu opens and closes it, and it stays on all tabs", () => {
    setUp();
    expect(panel()).not.toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Instruments" }));
    expect(panel()).not.toBeNull();
    toggle();
    expect(panel()).toBeNull();
  });

  test("the user can change the song and undo while it is open", () => {
    setUp();
    session.send({ type: "setTitle", title: "New" });
    fireEvent.keyDown(panel()!, { key: "z", ctrlKey: true });
    expect(session.getSong().title).not.toBe("New");
    expect(panel()).not.toBeNull();
  });
});

describe("the lists", () => {
  test("tags and words limit both lists, and a tag without a result is off", () => {
    setUp();
    fireEvent.click(button("Dreamy"));
    expect(results("Scales", 9)).toEqual(["C lydian", "C ritusen (blues major)"]);
    expect(button("Battle").disabled).toBe(true);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "space" } });
    expect(results("Scales", 9)).toEqual(["C lydian"]);
    expect(column("Chords").getByText("Nothing matches.")).toBeTruthy();
    fireEvent.click(button("Clear filters"));
    expect(button("Dreamy").getAttribute("aria-pressed")).toBe("false");
    expect(button("Clear filters").disabled).toBe(true);
    expect(results("Scales", 2)).toEqual(["C major", "C minor"]);
  });

  test("the number of notes limits the chords", () => {
    setUp();
    fireEvent.click(button("2 notes"));
    expect(results("Chords", 9)).toEqual(["C5"]);
    fireEvent.click(button("4 notes"));
    expect(results("Chords", 2)).toEqual(["C7", "Cm7"]);
    expect(results("Scales", 1)).toEqual(["C major"]);
    fireEvent.click(button("Clear filters"));
    expect(results("Chords", 2)).toEqual(["C", "Cm"]);
  });

  test("a row shows the tags", () => {
    setUp();
    const row = within(column("Scales").getByRole("button", { name: "C lydian" }));
    for (const tag of ["Bright", "Dreamy", "Exploring", "Magic"]) expect(row.getByText(tag)).toBeTruthy();
  });

  test("a scale puts its chords first and plays, and does not move its own list", () => {
    setUp();
    const before = results("Scales", 18);
    choose("Scales", "C major");
    expect(results("Scales", 18)).toEqual(before);
    expect(results("Chords", 1)).toEqual(["C, 100% match"]);
    expect(engine.notes.map(({ note }) => note.pitch % 12)).toEqual([0, 2, 4, 5, 7, 9, 11, 0]);
    expect(column("Chords").getByRole("button", { name: "D, 67% match" }).textContent).toContain("F♯ outside");
  });

  test("a chord puts its scales first, and the two tell how they agree", () => {
    setUp();
    choose("Scales", "C major");
    choose("Chords", "Am, 100% match");
    expect(results("Scales", 1)).toEqual(["A minor, 100% match"]);
    expect(within(panel()!).getByText("All notes of the chord are in the scale")).toBeTruthy();
    choose("Chords", "D, 67% match");
    expect(within(panel()!).getByText("Outside the scale: F♯")).toBeTruthy();
    fireEvent.click(button("Clear the chord"));
    expect(results("Scales", 2)).toEqual(["C major", "C minor"]);
  });

  test("a new example silences the one before it", () => {
    setUp();
    choose("Scales", "C major");
    choose("Scales", "C minor");
    expect(engine.notes.slice(0, 8).every(({ start, released }) => released === start)).toBe(true);
  });

  test("the root limits a list in order", () => {
    setUp();
    choose("Scales", "C major");
    fireEvent.change(within(panel()!).getByRole("combobox", { name: "Root of the chords" }), { target: { value: "2" } });
    expect(results("Chords", 50).every((name) => /^D(?!♯)/.test(name!))).toBe(true);
  });

  test("it starts with the scale of the selected track", () => {
    setUp({ type: "setScale", trackId: "lead", scale: { root: 9, type: "minor" } });
    expect(button("A minor").getAttribute("aria-pressed")).toBe("true");
    expect(results("Chords", 1)).toEqual(["Am, 100% match"]);
  });
});

describe("the piano roll", () => {
  const roll = () => within(panel()!).getByRole("application");
  /** A place in the roll, which is 160 x 250 px here: 10 px for each step and row. */
  const cell = (step: number, pitch: number) => ({
    clientX: step * 10 + 5,
    clientY: (84 - pitch) * 10 + 5,
    pointerId: 1,
    button: 0,
  });
  const click = (step: number, pitch: number) => {
    fireEvent.pointerDown(roll(), cell(step, pitch));
    fireEvent.pointerUp(roll(), cell(step, pitch));
  };
  const melody = () => /^Melody: (.*?)\./.exec(roll().getAttribute("aria-label")!)![1];
  function open(): void {
    setUp();
    roll().getBoundingClientRect = () => new DOMRect(0, 0, 160, 250);
  }

  test("a click adds a note and plays it, and a second click deletes it", () => {
    open();
    click(0, 69);
    expect(melody()).toBe("A4");
    expect(engine.notes.map(({ note }) => note.pitch)).toEqual([69]);
    click(0, 69);
    expect(melody()).toBe("empty");
  });

  test("a drag makes a longer note, which replaces the notes under it", () => {
    open();
    click(2, 60);
    fireEvent.pointerDown(roll(), cell(0, 64));
    fireEvent.pointerMove(roll(), cell(3, 70));
    expect(melody()).toBe("E4");
    // A shorter note gives the other one back.
    fireEvent.pointerMove(roll(), cell(1, 70));
    fireEvent.pointerUp(roll(), cell(1, 70));
    expect(melody()).toBe("E4 C4");
  });

  test("the melody puts both lists in order, and can be cleared", () => {
    open();
    [69, 72, 76, 69].forEach((pitch, step) => click(step, pitch));
    expect(results("Scales", 1)).toEqual(["A minor, 100% match"]);
    expect(results("Chords", 1)).toEqual(["Am, 100% match"]);
    fireEvent.click(button("Clear melody"));
    expect(results("Scales", 1)).toEqual(["C major"]);
  });

  test("the keyboard can write a melody", () => {
    open();
    fireEvent.keyDown(roll(), { key: "ArrowUp" });
    fireEvent.keyDown(roll(), { key: "ArrowUp" });
    fireEvent.keyDown(roll(), { key: "ArrowRight" });
    fireEvent.keyDown(roll(), { key: "Enter" });
    expect(melody()).toBe("D5");
    expect(roll().getAttribute("aria-label")).toContain("step 2");
  });

  test("the song does not change", () => {
    open();
    click(0, 69);
    expect(session.getState().canUndo).toBe(false);
  });
});

describe("the song", () => {
  const major = { root: 0, type: "major" };

  test("the scale goes to the selected track", () => {
    setUp();
    expect(button("Set scale").disabled).toBe(true);
    choose("Scales", "C major");
    fireEvent.click(button("Set scale"));
    expect(scales()).toEqual([major, undefined, undefined]);
  });

  test("the scale goes to all note tracks in one undo step", () => {
    setUp();
    choose("Scales", "C major");
    fireEvent.change(within(panel()!).getByRole("combobox", { name: "Track for the scale" }), { target: { value: "" } });
    fireEvent.click(button("Set scale"));
    expect(scales()).toEqual([major, major, undefined]);
    // The second time changes nothing, so it makes no step.
    fireEvent.click(button("Set scale"));
    session.undo();
    expect(scales()).toEqual([undefined, undefined, undefined]);
    expect(session.getState().canUndo).toBe(false);
  });

  test("on another tab, the song does not change", () => {
    setUp();
    choose("Scales", "C major");
    fireEvent.click(screen.getByRole("tab", { name: "Song Map" }));
    expect(button("Set scale").disabled).toBe(true);
    fireEvent.pointerDown(button("C, 100% match"), { clientX: 0, clientY: 0, pointerId: 1, button: 0 });
    fireEvent.pointerMove(window, { clientX: 305, clientY: 2500, pointerId: 1 });
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(session.getState().canUndo).toBe(false);
  });

  test("a drag puts a chord in the song, and Escape cancels only the drag", () => {
    setUp();
    choose("Scales", "C major");
    const start = () => {
      fireEvent.pointerDown(button("Am, 100% match"), { clientX: 0, clientY: 0, pointerId: 1, button: 0 });
      fireEvent.pointerMove(window, { clientX: 305, clientY: 2500, pointerId: 1 });
    };
    start();
    fireEvent.keyDown(panel()!, { key: "Escape" });
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(panel()).not.toBeNull();
    expect(session.getState().canUndo).toBe(false);
    start();
    fireEvent.pointerUp(window, { pointerId: 1 });
    const track = session.getSong().tracks[2]!;
    expect(track.chords).toMatchObject([{ bar: 1, type: "minor" }]);
    expect(track.chords![0]!.pitch % 12).toBe(9);
    expect(panel()).not.toBeNull();
  });
});
