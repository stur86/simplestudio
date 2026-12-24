// Tests the applets of the book as a reader uses them.
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Glob } from "bun";
import { APPLETS } from "../../src/book/applets.tsx";
import { createBook } from "../../src/book/book.ts";
import { createReaderSong, findPart } from "../../src/book/parts.ts";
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
  render(<>{applets.map((applet, index) => <div key={index}>{applet}</div>)}</>);
  const drums = () => findPart(book.session.getSong(), "drums");
  return { book, opened, drums };
}

const applet = (name: string) => within(screen.getByRole("region", { name }));
const click = (name: string, button: string) =>
  fireEvent.click(applet(name).getByRole("button", { name: button }));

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
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    ends.push(() => ask.mockRestore());
    const before = drums()!.notes;
    beats("Your tempo", 3);
    expect(book.session.getSong().beatsPerBar).toBe(4);
    ask.mockReturnValue(true);
    beats("Your tempo", 3);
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
    const ask = spyOn(window, "confirm").mockReturnValue(false);
    ends.push(() => ask.mockRestore());
    click("Your drums", "Add drums");
    click("Your drums", "Use this idea");
    click("Your drums", "Use this idea");
    expect(ask).not.toHaveBeenCalled();
    act(() => void book.session.send({ type: "removeNotes", noteIds: [drums()!.notes[0]!.id] }));
    const before = drums()!.notes;
    click("Your drums", "Use this idea");
    expect(ask).toHaveBeenCalledTimes(1);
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
    const ask = spyOn(window, "confirm").mockReturnValue(true);
    ends.push(() => ask.mockRestore());
    click("Your drums", "Add drums");
    click("Your song so far", "Start a new song");
    expect(ask).toHaveBeenCalledTimes(1);
    expect(drums()).toBeUndefined();
  });
});
