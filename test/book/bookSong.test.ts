// Tests that the reader's song goes from page to page of the book, and to the studio.
import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { loadAutosave, loadSavedName, saveNow } from "../../src/app/autosave.ts";
import { keepBookSong, loadBookSong } from "../../src/app/bookSong.ts";
import { acceptOfferedSong, offerSong } from "../../src/app/offeredSong.ts";
import { createBook } from "../../src/book/book.ts";
import { DRUM_IDEAS, ideaCommands } from "../../src/book/drumPatterns.ts";
import { createReaderSong, findPart, PARTS, startPart } from "../../src/book/parts.ts";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSong } from "../../src/song/commands.ts";
import { expectValidSong } from "../song/songRules.ts";

const BOOK_KEY = "simplestudio.book";
const ends: (() => void)[] = [];

beforeEach(() => {
  localStorage.clear();
  jest.useFakeTimers();
});
afterEach(() => {
  for (const end of ends.splice(0)) end();
  jest.useRealTimers();
});

/** Open a page of the book. */
function openPage() {
  const engine = createFakeEngine();
  const { book, store } = createBook({
    engine,
    song: loadBookSong(localStorage) ?? createReaderSong(),
    createPlayer: (songStore) => createPlayer({ engine, store: songStore, every: () => () => {} }),
    openInStudio: () => {},
  });
  const close = keepBookSong(book.session, store, localStorage);
  ends.push(close, () => book.session.dispose());
  return { book, close, session: book.session };
}

/** Start the drums, and write the first idea. */
function writeDrums({ session }: ReturnType<typeof openPage>): void {
  session.send(startPart(session.getSong(), "drums", session.newId));
  session.send(ideaCommands(session.getSong(), "drums", DRUM_IDEAS[0]!, session.newId));
}

describe("the song of the book", () => {
  test("a part from one chapter is there in the next one, beside a new part", () => {
    const first = openPage();
    writeDrums(first);
    const hits = findPart(first.session.getSong(), "drums")!.notes;
    expect(hits.length).toBeGreaterThan(0);
    first.close();

    const { session } = openPage();
    session.send(startPart(session.getSong(), "chords", session.newId));
    expect(findPart(session.getSong(), "drums")!.notes).toEqual(hits);
    expect(session.getSong().tracks.map(({ id }) => id)).toEqual(["drums", "chords"]);
  });

  test("a second tab takes the change of the first one, and does not write its old song", () => {
    const [first, second] = [openPage(), openPage()];
    writeDrums(first);
    jest.advanceTimersByTime(1000);
    expect(findPart(second.session.getSong(), "drums")).toBeUndefined();
    window.dispatchEvent(Object.assign(new Event("storage"), { key: BOOK_KEY }));
    expect(second.session.getSong()).toEqual(first.session.getSong());
    second.close();
    expect(loadBookSong(localStorage)).toEqual(first.session.getSong());
  });

  test("a page that the Back button shows again takes the saved song", () => {
    const old = openPage();
    const saved = createSong({ title: "Newer" });
    saveNow(localStorage, saved, BOOK_KEY);
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: false }));
    expect(old.session.getSong().title).toBe("My song");
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(old.session.getSong().title).toBe("Newer");
  });

  test("the book does not change the song of the studio", () => {
    const studioSong = createSong({ title: "Studio" });
    saveNow(localStorage, studioSong);
    const page = openPage();
    writeDrums(page);
    page.close();
    expect(loadAutosave(localStorage)).toEqual(studioSong);
  });
});

describe("parts", () => {
  test("each part can start once, in any order", () => {
    const { session } = openPage();
    for (const { id } of [...PARTS].reverse()) {
      expect(session.send(startPart(session.getSong(), id, session.newId))).toBe(true);
      expect(startPart(session.getSong(), id, session.newId)).toEqual([]);
    }
    expect(PARTS.every(({ id }) => findPart(session.getSong(), id))).toBe(true);
    expectValidSong(session.getSong());
  });
});

describe("a song for the studio", () => {
  const offered = createSong({ title: "From the book" });

  test("becomes the song of the studio, one time", () => {
    offerSong(localStorage, offered);
    expect(acceptOfferedSong(localStorage, () => false)).toEqual(offered);
    expect(loadAutosave(localStorage)).toEqual(offered);
    const next = createSong({ title: "Next" });
    saveNow(localStorage, next);
    expect(acceptOfferedSong(localStorage, () => true)).toBeNull();
    expect(loadAutosave(localStorage)).toEqual(next);
  });

  test("does not take the name of the saved song that was open before", () => {
    saveNow(localStorage, createSong(), undefined, "Mine");
    offerSong(localStorage, offered);
    acceptOfferedSong(localStorage, () => false);
    expect(loadSavedName(localStorage)).toBe("Mine");
    offerSong(localStorage, offered);
    acceptOfferedSong(localStorage, () => true);
    expect(loadSavedName(localStorage)).toBeNull();
  });

  test("replaces another song only if the user permits it", () => {
    const present = createSong({ title: "Present" });
    for (const isPermitted of [false, true]) {
      saveNow(localStorage, present);
      offerSong(localStorage, offered);
      acceptOfferedSong(localStorage, () => isPermitted);
      expect(loadAutosave(localStorage)).toEqual(isPermitted ? offered : present);
    }
  });
});
