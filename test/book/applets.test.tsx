// Tests the applets of the book as a reader uses them.
import { afterEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Glob } from "bun";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { APPLETS } from "../../src/book/applets.tsx";
import { createBook } from "../../src/book/book.ts";
import { chordName, readChords, readerScale } from "../../src/book/harmony.ts";
import { createReaderSong, findPart } from "../../src/book/parts.ts";
import type { PartId } from "../../src/book/parts.ts";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import type { Song } from "../../src/song/model.ts";

const ends: (() => void)[] = [];
afterEach(() => {
  cleanup();
  for (const end of ends.splice(0)) end();
});

/** Show applets on one page. */
function setUp(...names: string[]) {
  const engine = createFakeEngine();
  const opened: Song[] = [];
  const { book } = createBook({
    engine,
    song: createReaderSong(),
    createPlayer: (store) => createPlayer({ engine, store, every: () => () => {} }),
    openInStudio: (song) => opened.push(song),
  });
  ends.push(() => book.session.dispose());
  const applets = names.map((name) => APPLETS[name]!(book));
  render(
    <EngineProvider engine={engine}>
      {applets.map((applet, index) => <div key={index}>{applet}</div>)}
    </EngineProvider>,
  );
  const part = (id: PartId) => findPart(book.session.getSong(), id);
  const drums = () => part("drums");
  return { book, engine, opened, drums, part };
}

const applet = (name: string) => within(screen.getByRole("region", { name }));
const click = (name: string, button: string) =>
  fireEvent.click(applet(name).getByRole("button", { name: button }));

/** Answer the question that an applet asks. */
const answer = (text: "Continue" | "Cancel") =>
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: text }));
const isAsked = () => screen.queryByRole("alertdialog") !== null;

test("each applet that a page names exists", async () => {
  const root = `${import.meta.dir}/../../book`;
  let count = 0;
  for await (const path of new Glob("*.html").scan(root)) {
    const html = await Bun.file(`${root}/${path}`).text();
    for (const [, name] of html.matchAll(/data-applet="([^"]*)"/g)) {
      expect(Object.keys(APPLETS)).toContain(name!);
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
});

test("an example adds a layer, and does not change the song of the reader", () => {
  const { book } = setUp("build-a-beat");
  const notes = () => document.querySelectorAll(".ss-note").length;
  expect(notes()).toBe(4);
  fireEvent.click(applet("Build a beat").getByRole("checkbox", { name: "Snare" }));
  expect(notes()).toBe(8);
  expect(book.session.getSong().tracks).toEqual([]);
});

test("only one applet plays at a time", () => {
  setUp("build-a-beat", "change-at-the-end");
  click("Build a beat", "Play");
  click("A fill at the end", "Play");
  expect(applet("Build a beat").getByRole("button", { name: "Play" })).toBeDefined();
  expect(applet("A fill at the end").getByRole("button", { name: "Stop" })).toBeDefined();
});

test("the example has all parts, and a switch silences one of them", () => {
  setUp("four-parts");
  const demo = applet("Four parts, one song");
  expect(demo.getAllByRole("checkbox", { checked: true })).toHaveLength(4);
  fireEvent.click(demo.getByRole("checkbox", { name: "Bass" }));
  expect(demo.getAllByRole("checkbox", { checked: true })).toHaveLength(3);
});

test("the working title goes into the song", () => {
  const { book } = setUp("your-idea", "song-so-far");
  const field = applet("Your idea").getByRole("textbox", { name: "Working title" });
  fireEvent.change(field, { target: { value: "Night forest" } });
  fireEvent.blur(field);
  expect(book.session.getSong().title).toBe("Night forest");
  expect(applet("Your song so far").getByText("Night forest")).toBeDefined();
});

describe("your tempo", () => {
  const beats = (name: string, count: number) => click(name, String(count));

  test("the example does not change the song, but the own applet does", () => {
    const { book } = setUp("count-the-beat", "your-tempo");
    beats("Count the beat", 3);
    expect(book.session.getSong().beatsPerBar).toBe(4);
    beats("Your tempo", 3);
    const slider = applet("Your tempo").getByRole("slider", { name: "Tempo" });
    fireEvent.change(slider, { target: { value: "0" } });
    expect(book.session.getSong()).toMatchObject({ beatsPerBar: 3, tempo: 40 });
  });

  test("shorter bars remove notes only after a question", () => {
    const { book, drums } = setUp("your-drums", "your-tempo");
    click("Your drums", "Add drums");
    click("Your drums", "Use this idea");
    const before = drums()!.notes;
    beats("Your tempo", 3);
    answer("Cancel");
    expect(book.session.getSong().beatsPerBar).toBe(4);
    beats("Your tempo", 3);
    answer("Continue");
    expect(book.session.getSong().beatsPerBar).toBe(3);
    expect(drums()!.notes.length).toBeLessThan(before.length);
    click("Your tempo", "Undo");
    expect(drums()!.notes).toEqual(before);
  });
});

describe("your drums", () => {
  test("start only when the reader wants, and show in the song", () => {
    const { drums, opened } = setUp("your-drums", "song-so-far");
    expect(drums()).toBeUndefined();
    expect(applet("Your song so far").queryByRole("checkbox", { name: "Drums" })).toBeNull();
    click("Your drums", "Add drums");
    click("Your drums", "Use this idea");
    expect(drums()!.notes.length).toBeGreaterThan(0);

    fireEvent.click(applet("Your song so far").getByRole("checkbox", { name: "Drums" }));
    expect(drums()!.muted).toBe(true);
    click("Your song so far", "Open a copy in the studio");
    expect(opened[0]!.tracks).toHaveLength(1);
  });

  test("an idea asks only before it replaces the work of the reader", () => {
    const { book, drums } = setUp("your-drums");
    click("Your drums", "Add drums");
    click("Your drums", "Use this idea");
    click("Your drums", "Use this idea");
    expect(isAsked()).toBe(false);
    act(() => void book.session.send({ type: "removeNotes", noteIds: [drums()!.notes[0]!.id] }));
    const before = drums()!.notes;
    click("Your drums", "Use this idea");
    answer("Cancel");
    expect(drums()!.notes).toEqual(before);
  });

  test("Play repeats the visible bars, or the whole song", () => {
    const { book } = setUp("your-drums");
    click("Your drums", "Add drums");
    click("Your drums", "Bars 3–4");
    click("Your drums", "Play");
    expect(book.session.getState().loop).toEqual({ from: 2, to: 4 });
    fireEvent.click(applet("Your drums").getByRole("checkbox", { name: "Whole song" }));
    expect(book.session.getState().loop).toEqual({ from: 0, to: 8 });
  });

  test("a new song removes the old parts after a question", () => {
    const { drums } = setUp("your-drums", "song-so-far");
    click("Your drums", "Add drums");
    click("Your song so far", "Start a new song");
    expect(drums()).toBeDefined();
    answer("Continue");
    expect(drums()).toBeUndefined();
  });
});

describe("the later chapters", () => {
  const chords = (song: Song) => readChords(song).map((bar) => (bar?.chord ? chordName(bar.chord) : null));

  test("each applet shows on a page of a new reader", () => {
    for (const name of Object.keys(APPLETS)) {
      setUp(name);
      expect(screen.getAllByRole("region")).toHaveLength(1);
      cleanup();
    }
  });

  test("a version of an example goes on in the same playback", () => {
    setUp("chord-patterns");
    const demo = applet("The same chords, four ways");
    click("The same chords, four ways", "Play");
    const before = document.querySelectorAll(".ss-note").length;
    click("The same chords, four ways", "Broken");
    expect(document.querySelectorAll(".ss-note").length).toBeGreaterThan(before);
    expect(demo.getByRole("button", { name: "Stop" })).toBeDefined();
  });

  test("the scale goes to all parts with notes, in one undo step", () => {
    const { book, part } = setUp("your-scale");
    fireEvent.click(applet("Your scale").getByRole("button", { name: /^C major \(/ }));
    for (const id of ["chords", "bass", "melody"] as const) {
      expect(part(id)!.scale).toEqual({ root: 0, type: "major" });
    }
    click("Your scale", "Undo");
    expect(readerScale(book.session.getSong())).toBeNull();
  });

  test("the home chord goes into the first bar, and the progression keeps it", () => {
    const { book } = setUp("your-home-chord", "your-progression");
    fireEvent.click(applet("Your home chord").getByRole("button", { name: "Am home" }));
    expect(chords(book.session.getSong())).toEqual(["Am", ...Array(7).fill(null)]);
    const board = applet("Your progression");
    fireEvent.click(board.getByRole("button", { name: "Bar 2: no chord" }));
    fireEvent.click(board.getByRole("button", { name: "F" }));
    expect(chords(book.session.getSong()).slice(0, 3)).toEqual(["Am", "F", null]);
  });

  test("a progression asks before it replaces the chords of the reader", () => {
    const { book } = setUp("your-progression");
    const names = () => chords(book.session.getSong());
    click("Your progression", "Use this idea");
    expect(names()).toEqual(["Am", "F", "C", "G", "Am", "F", "C", "G"]);
    const board = applet("Your progression");
    fireEvent.click(board.getByRole("button", { name: "Bar 4: G" }));
    fireEvent.click(board.getByRole("button", { name: "Em" }));
    click("Your progression", "Repeat the first four bars");
    expect(names()[7]).toBe("Em");
    click("Your progression", "Use this idea");
    answer("Continue");
    expect(names()[7]).toBe("G");
  });

  test("the pattern changes how the chords are played, not which ones they are", () => {
    const { book, part } = setUp("your-progression", "your-pattern");
    click("Your progression", "Use this idea");
    const before = chords(book.session.getSong());
    click("How your chords are played", "Broken: flowing, dreamy");
    expect(part("chords")!.notes).toHaveLength(8 * 8);
    expect(chords(book.session.getSong())).toEqual(before);
    fireEvent.click(applet("Your progression").getByRole("button", { name: "Dm" }));
    expect(part("chords")!.notes).toHaveLength(8 * 8);
  });

  test("melody and bass start from an idea, also in a song without chords", () => {
    const { part } = setUp("your-bass", "your-melody");
    click("Your bass", "Add a bass line");
    click("Your bass", "Use this idea");
    expect(part("bass")!.notes.map(({ pitch }) => pitch % 12)).toEqual(Array(8).fill(9));
    click("Your melody", "Use this idea");
    expect(part("melody")!.notes.length).toBeGreaterThan(0);
    click("Your melody", "Remove all notes");
    answer("Continue");
    expect(part("melody")!.notes).toEqual([]);
    expect(part("melody")!.scale).toBeDefined();
  });

  test("a form makes linked sections, and an idea then changes only one of them", () => {
    const { book } = setUp("your-drums", "your-sections", "your-tempo");
    const names = () =>
      book.session
        .getSong()
        .placements.map(({ sectionId }) => book.session.getSong().sections.find(({ id }) => id === sectionId)!.name)
        .join("");
    click("Your drums", "Add drums");
    click("Your drums", "Use this idea");
    click("Your sections", "Use this idea");
    expect(names()).toBe("AABA");
    expect(applet("Your tempo").getByRole("button", { name: "3" })).toHaveProperty("disabled", true);

    const [a, b] = [0, 1].map((index) => () => book.session.getSong().sections[index]!.parts[0]!.notes.length) as [() => number, () => number];
    expect(b()).toBe(a());
    click("Your sections", "Place 3: section B");
    fireEvent.click(applet("Your sections").getByRole("checkbox", { name: /^Drums/ }));
    expect(b()).toBe(0);
    expect(a()).toBeGreaterThan(0);
    click("Your drums", "B");
    click("Your drums", "Use this idea");
    expect(b()).toBe(a());

    click("Your sections", "Move left");
    expect(names()).toBe("ABAA");
    click("Your sections", "Remove");
    answer("Continue");
    expect(names()).toBe("AAA");
    click("Your sections", "Go back to a single loop");
    answer("Continue");
    expect(book.session.getSong()).toMatchObject({ bars: 8, sections: [], placements: [] });
  });

  test("a sound and a volume go into the song", () => {
    const { book, engine, part } = setUp("your-scale", "your-sounds");
    fireEvent.click(applet("Your scale").getByRole("button", { name: /^A minor \(/ }));
    const sounds = applet("Your sounds");
    const heard = engine.notes.length;
    act(() => book.player.stop());
    fireEvent.change(sounds.getByRole("combobox", { name: "Sound of the melody" }), { target: { value: "music-box" } });
    const track = part("melody")!;
    expect(book.session.getSong().instruments.find(({ id }) => id === track.instrumentId)!.presetId).toBe("music-box");
    expect(engine.notes.length).toBeGreaterThan(heard);
    fireEvent.change(sounds.getByRole("slider", { name: "Volume of the melody" }), { target: { value: "0" } });
    expect(part("melody")!.volume).toBe(0);
  });

  test("the entries of a table play one at a time", () => {
    const { engine } = setUp("scale-table");
    const table = applet("All scales");
    fireEvent.click(table.getByRole("button", { name: "Play Major" }));
    fireEvent.click(table.getByRole("button", { name: "Play Blues" }));
    expect(table.getAllByRole("button", { name: /^Stop/ })).toHaveLength(1);
    expect(engine.notes.length).toBeGreaterThan(0);
  });
});

describe("the chords on a piano roll", () => {
  const roll = (name: string) => applet(name).queryByRole("group", { name: "Notes of the chords" });

  test("the bass and the melody show them as soon as the song has some", () => {
    setUp("your-progression", "your-bass", "your-melody");
    fireEvent.click(applet("Your bass").getByRole("button", { name: "Add a bass line" }));
    expect(roll("Your bass")).toBeNull();
    expect(applet("Your bass").getByRole("link", { name: "chapter 6" })).toBeDefined();
    click("Your progression", "Am home");
    for (const name of ["Your bass", "Your melody"]) {
      expect(within(roll(name)!).getByText("Am")).toBeDefined();
      expect(within(roll(name)!).getAllByRole("img", { name: /, bar 1$/ }).length).toBeGreaterThan(2);
    }
  });

  test("the example shows its chords, and follows a change", () => {
    setUp("progression");
    const names = () =>
      [...roll("Four chords in a circle")!.querySelectorAll(".ss-book-chord-name")].map((name) => name.textContent);
    expect(names()).toEqual(["Am", "F", "C", "G"]);
    click("Four chords in a circle", "Dm");
    expect(names()).toEqual(["Dm", "F", "C", "G"]);
  });

  test("the parts have their names in the studio", () => {
    const { book } = setUp("your-bass");
    fireEvent.click(applet("Your bass").getByRole("button", { name: "Add a bass line" }));
    expect(book.session.getSong().tracks.map(({ name }) => name)).toEqual(["Melody", "Chords", "Bass"]);
  });
});
