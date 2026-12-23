// Tests the song store: undo steps, gestures, the history limit and the listeners.
import { describe, expect, test } from "bun:test";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { SongError, type Song, type SongErrorCode } from "../../src/song/model.ts";
import { createSongStore, type SongStore } from "../../src/song/store.ts";
import { deepFreeze, expectValidSong } from "./songRules.ts";
import { trackWith } from "./build.ts";

const HISTORY_LIMIT = 200;
const DRAG = { gesture: "drag-1" };

/** A command that always raises "not-found". */
const FAILING: SongCommand = { type: "removeTrack", trackId: "missing" };
/** The placement is already at this bar, so the result is the same song object. */
const NO_CHANGE: SongCommand = { type: "movePlacement", placementId: "verse-1", bar: 0 };

function title(text: string): SongCommand {
  return { type: "setTitle", title: text };
}

function tempo(value: number): SongCommand {
  return { type: "setTempo", tempo: value };
}

/** Add the note "n1". It raises if the song already has this note. */
function addNote(pitch: number): SongCommand {
  const note = { id: "n1", pitch, start: 200, length: 10, velocity: 0.5 };
  return { type: "addNotes", trackId: "lead", notes: [note] };
}

/** Make a frozen song with the title "start", one track and one section in bar 0. */
function makeSong(): Song {
  const commands: SongCommand[] = [
    ...trackWith("lead", PRESETS[0]!.id),
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["lead"],
      bar: 0,
      bars: 1,
    },
  ];
  const song = commands.reduce(applyCommand, createSong({ title: "start" }));
  expectValidSong(song);
  return deepFreeze(song);
}

/** Make a store and do one step for each title. */
function storeWithSteps(...titles: string[]): SongStore {
  const store = createSongStore(makeSong());
  for (const text of titles) store.dispatch(title(text));
  return store;
}

function repeat(times: number, action: () => void): void {
  for (let count = 0; count < times; count++) action();
}

function expectSongError(action: () => void, code: SongErrorCode): void {
  let error: unknown;
  try {
    action();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(SongError);
  expect((error as SongError).code).toBe(code);
}

/** Subscribe and return the list that collects the song of each call. */
function recordSongs(store: SongStore): Song[] {
  const songs: Song[] = [];
  store.subscribe((song) => songs.push(song));
  return songs;
}

describe("a new store", () => {
  test("holds the initial song and has no steps", () => {
    const song = makeSong();
    const store = createSongStore(song);
    expect(store.getSong()).toBe(song);
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
  });

  test("does nothing on undo and redo", () => {
    const song = makeSong();
    const store = createSongStore(song);
    const heard = recordSongs(store);
    store.undo();
    store.redo();
    expect(store.getSong()).toBe(song);
    expect(heard).toEqual([]);
  });

  test("has functions that work without `this`", () => {
    const { getSong, dispatch, undo, redo, canUndo, canRedo, replaceSong, subscribe } =
      createSongStore(makeSong());
    const heard: string[] = [];
    const unsubscribe = subscribe((song) => heard.push(song.title));
    dispatch(title("a"));
    expect(canUndo()).toBe(true);
    undo();
    expect(canRedo()).toBe(true);
    redo();
    replaceSong(createSong({ title: "loaded" }));
    unsubscribe();
    expect(getSong().title).toBe("loaded");
    expect(heard).toEqual(["a", "start", "a", "loaded"]);
  });
});

describe("dispatch", () => {
  test("applies one command as one step", () => {
    const song = makeSong();
    const store = createSongStore(song);
    store.dispatch(title("a"));
    expect(store.getSong()).toEqual({ ...song, title: "a" });
    expect(store.canUndo()).toBe(true);
    store.undo();
    expect(store.getSong()).toBe(song);
    expect(store.canUndo()).toBe(false);
  });

  test("applies a list in order as one step", () => {
    const song = makeSong();
    const store = createSongStore(song);
    // The second command needs the note of the first one.
    store.dispatch([
      addNote(60),
      { type: "updateNotes", changes: [{ noteId: "n1", placementId: null, pitch: 72 }] },
      title("a"),
      title("b"),
    ]);
    expect(store.getSong().title).toBe("b");
    expect(store.getSong().tracks[0]!.notes.map(({ pitch }) => pitch)).toEqual([72]);
    store.undo();
    expect(store.getSong()).toBe(song);
    expect(store.canUndo()).toBe(false);
  });

  test("passes the error on and changes nothing if one command of a list raises", () => {
    const store = storeWithSteps("a", "b");
    store.undo();
    const before = store.getSong();
    const heard = recordSongs(store);
    expectSongError(() => store.dispatch([title("c"), FAILING, title("d")]), "not-found");
    expect(store.getSong()).toBe(before);
    expect(heard).toEqual([]);
    store.redo();
    expect(store.getSong().title).toBe("b");
    repeat(2, store.undo);
    expect(store.getSong().title).toBe("start");
    expect(store.canUndo()).toBe(false);
  });

  test.each<[string, SongCommand[]]>([
    ["an empty list", []],
    ["a result that is the same object", [NO_CHANGE]],
  ])("adds no step, keeps redo and calls no listener for %s", (_name, commands) => {
    const store = storeWithSteps("a");
    store.undo();
    const before = store.getSong();
    const heard = recordSongs(store);
    store.dispatch(commands);
    expect(store.getSong()).toBe(before);
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(true);
    expect(heard).toEqual([]);
  });
});

describe("undo and redo", () => {
  test("go through the steps one at a time, to the same song objects", () => {
    const store = createSongStore(makeSong());
    const songs = [store.getSong()];
    for (const text of ["a", "b", "c"]) {
      store.dispatch(title(text));
      songs.push(store.getSong());
    }
    for (const song of songs.slice(0, -1).reverse()) {
      store.undo();
      expect(store.getSong()).toBe(song);
      expect(store.canRedo()).toBe(true);
    }
    expect(store.canUndo()).toBe(false);
    for (const song of songs.slice(1)) {
      store.redo();
      expect(store.getSong()).toBe(song);
      expect(store.canUndo()).toBe(true);
    }
    expect(store.canRedo()).toBe(false);
  });

  test("a new step clears redo", () => {
    const store = storeWithSteps("a", "b");
    store.undo();
    store.dispatch(title("c"));
    expect(store.canRedo()).toBe(false);
    store.redo();
    expect(store.getSong().title).toBe("c");
    store.undo();
    expect(store.getSong().title).toBe("a");
  });

  test("the history keeps exactly the last 200 steps", () => {
    const titles = Array.from({ length: HISTORY_LIMIT + 1 }, (_, index) => `step ${index + 1}`);
    const store = storeWithSteps(...titles);
    repeat(HISTORY_LIMIT - 1, store.undo);
    expect(store.getSong().title).toBe("step 2");
    expect(store.canUndo()).toBe(true);
    store.undo();
    expect(store.getSong().title).toBe("step 1");
    expect(store.canUndo()).toBe(false);
    repeat(HISTORY_LIMIT, store.redo);
    expect(store.getSong().title).toBe(`step ${HISTORY_LIMIT + 1}`);
    expect(store.canRedo()).toBe(false);
  });
});

describe("a gesture", () => {
  test("applies each call to the song before the drag, as one step", () => {
    const store = storeWithSteps("a");
    const before = store.getSong();
    store.dispatch([addNote(60), tempo(90)], DRAG);
    // This raises if the note of the first call is still there.
    store.dispatch(addNote(61), DRAG);
    store.dispatch(addNote(62), DRAG);
    expect(store.getSong()).toEqual(applyCommand(before, addNote(62)));
    const dragged = store.getSong();
    store.undo();
    expect(store.getSong()).toBe(before);
    store.redo();
    expect(store.getSong()).toBe(dragged);
    repeat(2, store.undo);
    expect(store.getSong().title).toBe("start");
    expect(store.canUndo()).toBe(false);
  });

  test.each<[string, { gesture: string } | undefined]>([
    ["another key", { gesture: "drag-2" }],
    ["no key", undefined],
  ])("a call with %s adds a step, and the first key then starts a new drag", (_name, options) => {
    const store = createSongStore(makeSong());
    store.dispatch(title("a"), DRAG);
    store.dispatch(tempo(90), options);
    store.dispatch(title("b"), DRAG);
    expect(store.getSong()).toMatchObject({ title: "b", tempo: 90 });
    store.undo();
    expect(store.getSong()).toMatchObject({ title: "a", tempo: 90 });
    store.undo();
    expect(store.getSong()).toMatchObject({ title: "a", tempo: 110 });
    store.undo();
    expect(store.getSong().title).toBe("start");
    expect(store.canUndo()).toBe(false);
  });

  test("adds a new step after an undo, also if the newest step has the same key", () => {
    const store = createSongStore(makeSong());
    store.dispatch(title("a"), DRAG);
    store.dispatch(title("b"));
    store.undo();
    store.dispatch(tempo(90), DRAG);
    expect(store.getSong()).toMatchObject({ title: "a", tempo: 90 });
    expect(store.canRedo()).toBe(false);
    store.undo();
    expect(store.getSong()).toMatchObject({ title: "a", tempo: 110 });
    expect(store.canUndo()).toBe(true);
  });

  test("adds a new step after an undo and a redo of its step", () => {
    const store = createSongStore(makeSong());
    store.dispatch(title("a"), DRAG);
    store.undo();
    store.redo();
    store.dispatch(tempo(90), DRAG);
    expect(store.getSong()).toMatchObject({ title: "a", tempo: 90 });
    store.undo();
    expect(store.getSong()).toMatchObject({ title: "a", tempo: 110 });
    expect(store.canUndo()).toBe(true);
  });

  test("keeps the song and the step if a call raises, and the drag can continue", () => {
    const song = makeSong();
    const store = createSongStore(song);
    store.dispatch(title("a"), DRAG);
    const dragged = store.getSong();
    const heard = recordSongs(store);
    expectSongError(() => store.dispatch([tempo(90), FAILING], DRAG), "not-found");
    expect(store.getSong()).toBe(dragged);
    expect(heard).toEqual([]);
    store.undo();
    expect(store.getSong()).toBe(song);
    store.redo();
    expect(store.getSong()).toBe(dragged);

    store.dispatch(title("b"), { gesture: "drag-2" });
    expectSongError(() => store.dispatch(FAILING, { gesture: "drag-2" }), "not-found");
    store.dispatch(tempo(80), { gesture: "drag-2" });
    expect(store.getSong()).toMatchObject({ title: "a", tempo: 80 });
    store.undo();
    expect(store.getSong()).toBe(dragged);
  });

  test("an empty list removes the step", () => {
    const store = storeWithSteps("a");
    const before = store.getSong();
    store.dispatch(title("b"), DRAG);
    const heard = recordSongs(store);
    store.dispatch([], DRAG);
    expect(store.getSong()).toBe(before);
    expect(heard).toEqual([before]);
    expect(store.canRedo()).toBe(false);
    store.undo();
    expect(store.getSong().title).toBe("start");
    expect(store.canUndo()).toBe(false);
  });

  test("an empty list does nothing if the newest step has another key", () => {
    const store = createSongStore(makeSong());
    store.dispatch(title("a"), DRAG);
    const before = store.getSong();
    store.dispatch([], { gesture: "drag-2" });
    expect(store.getSong()).toBe(before);
    expect(store.canUndo()).toBe(true);
  });

  test("a drag back to the start gives the song from before the drag", () => {
    const song = makeSong();
    const store = createSongStore(song);
    store.dispatch({ type: "movePlacement", placementId: "verse-1", bar: 3 }, DRAG);
    const heard = recordSongs(store);
    store.dispatch(NO_CHANGE, DRAG);
    expect(store.getSong()).toBe(song);
    expect(heard).toEqual([song]);
  });

  test("uses only one step of a full history", () => {
    const titles = Array.from({ length: HISTORY_LIMIT - 1 }, (_, index) => `step ${index + 1}`);
    const store = storeWithSteps(...titles);
    for (const value of [90, 91, 92]) store.dispatch(tempo(value), DRAG);
    repeat(HISTORY_LIMIT, store.undo);
    expect(store.getSong().title).toBe("start");
  });
});

describe("replaceSong", () => {
  test("loads the song and clears undo and redo", () => {
    const store = storeWithSteps("a", "b");
    store.undo();
    const loaded = deepFreeze(createSong({ title: "loaded" }));
    store.replaceSong(loaded);
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(false);
    store.undo();
    store.redo();
    expect(store.getSong()).toBe(loaded);
  });

  test("clears the history but calls no listener for the same song object", () => {
    const store = storeWithSteps("a");
    const heard = recordSongs(store);
    store.replaceSong(store.getSong());
    expect(store.canUndo()).toBe(false);
    expect(heard).toEqual([]);
  });
});

describe("subscribe", () => {
  test("calls the listener once after each change, with the new song", () => {
    const store = createSongStore(makeSong());
    const heard: string[] = [];
    store.subscribe((song) => {
      expect(store.getSong()).toBe(song);
      heard.push(song.title);
    });
    store.dispatch([title("x"), title("a")]);
    store.dispatch(title("b"), DRAG);
    store.dispatch(title("c"), DRAG);
    store.undo();
    store.redo();
    store.replaceSong(createSong({ title: "loaded" }));
    expect(heard).toEqual(["a", "b", "c", "a", "c", "loaded"]);
  });

  test("calls the listeners in subscribe order, until each one stops", () => {
    const store = createSongStore(makeSong());
    const calls: string[] = [];
    store.subscribe(() => calls.push("first"));
    const stopSecond = store.subscribe(() => calls.push("second"));
    store.subscribe(() => calls.push("third"));
    store.dispatch(title("a"));
    expect(calls).toEqual(["first", "second", "third"]);
    calls.length = 0;
    stopSecond();
    store.dispatch(title("b"));
    expect(calls).toEqual(["first", "third"]);
  });

  test("a second call of unsubscribe does not stop a later subscription", () => {
    const store = createSongStore(makeSong());
    const heard: string[] = [];
    const listener = (song: Song) => void heard.push(song.title);
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    store.subscribe(listener);
    unsubscribe();
    store.dispatch(title("a"));
    expect(heard).toEqual(["a"]);
  });
});
