// Tests of the automatic save, with a small storage in memory.

import { describe, expect, jest, spyOn, test, beforeEach, afterEach } from "bun:test";
import { loadAutosave, loadSavedName, startAutosave } from "../../src/app/autosave.ts";
import { createExampleSong } from "../../src/studio/exampleSong.ts";
import { createSong } from "../../src/song/commands.ts";
import { createSongStore } from "../../src/song/store.ts";
import { expectValidSong } from "../song/songRules.ts";

beforeEach(() => void jest.useFakeTimers());
afterEach(() => void jest.useRealTimers());

/** Make a storage that counts its writes. */
function makeStorage() {
  const items = new Map<string, string>();
  const counter = { writes: 0 };
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      counter.writes++;
      items.set(key, value);
    },
  };
  return { storage, items, counter };
}

const setTitle = (title: string) => ({ type: "setTitle", title }) as const;

describe("autosave", () => {
  test("without a saved song there is nothing to load", () => {
    expect(loadAutosave(makeStorage().storage)).toBeNull();
  });

  test("writes once, 0.5 s after the last change, and the song can be loaded", () => {
    const { storage, counter } = makeStorage();
    const store = createSongStore(createSong());
    startAutosave(store, storage);
    store.dispatch(setTitle("One"));
    jest.advanceTimersByTime(400);
    store.dispatch(setTitle("Two"));
    jest.advanceTimersByTime(499);
    expect(counter.writes).toBe(0);
    jest.advanceTimersByTime(1);
    expect(counter.writes).toBe(1);
    expect(loadAutosave(storage)).toEqual(store.getSong());
  });

  test("writes at once when the page closes, but only if there is a change", () => {
    const { storage, counter } = makeStorage();
    const store = createSongStore(createSong());
    startAutosave(store, storage);
    window.dispatchEvent(new Event("pagehide"));
    expect(counter.writes).toBe(0);
    store.dispatch(setTitle("One"));
    window.dispatchEvent(new Event("pagehide"));
    jest.advanceTimersByTime(1000);
    expect(counter.writes).toBe(1);
  });

  test("the stop function saves a waiting change and ends the automatic save", () => {
    const { storage, counter } = makeStorage();
    const store = createSongStore(createSong());
    const stop = startAutosave(store, storage);
    store.dispatch(setTitle("One"));
    stop();
    expect(counter.writes).toBe(1);
    store.dispatch(setTitle("Two"));
    jest.advanceTimersByTime(1000);
    window.dispatchEvent(new Event("pagehide"));
    expect(counter.writes).toBe(1);
  });

  test("keeps the name of the saved song with the song, and ignores other changes", () => {
    const { storage, counter } = makeStorage();
    const song = createSong();
    let name: string | null = null;
    const listeners: (() => void)[] = [];
    const source = { getSong: () => song, getSavedName: () => name, subscribe: (l: () => void) => (listeners.push(l), () => {}) };
    startAutosave(source, storage);
    const change = () => {
      for (const listener of listeners) listener();
      jest.advanceTimersByTime(500);
    };
    change();
    expect(counter.writes).toBe(0);
    name = "Mine";
    change();
    expect(loadSavedName(storage)).toBe("Mine");
    expect(loadAutosave(storage)).toEqual(song);
    name = null;
    change();
    expect(loadSavedName(storage)).toBeNull();
    expect(counter.writes).toBe(2);
  });

  test("ignores a damaged song", () => {
    const { storage, items } = makeStorage();
    const store = createSongStore(createSong());
    startAutosave(store, storage)();
    storage.setItem("simplestudio.song", "{ damaged");
    expect(items.size).toBe(1);
    expect(loadAutosave(storage)).toBeNull();
    expect(loadSavedName(storage)).toBeNull();
  });

  test("a storage that refuses access does not stop the application", () => {
    const report = spyOn(console, "error").mockImplementation(() => {});
    const refuse = () => {
      throw new Error("No access");
    };
    const storage = { getItem: refuse, setItem: refuse };
    const store = createSongStore(createSong());
    startAutosave(store, storage);
    store.dispatch(setTitle("One"));
    expect(() => jest.advanceTimersByTime(500)).not.toThrow();
    expect(loadAutosave(storage)).toBeNull();
    expect(report).toHaveBeenCalled();
    report.mockRestore();
  });
});

test("the example is a valid song with a linked section", () => {
  const song = createExampleSong();
  expectValidSong(song);
  const linked = song.sections.filter(
    ({ id }) => song.placements.filter(({ sectionId }) => sectionId === id).length > 1,
  );
  expect(linked.length).toBeGreaterThan(0);
});
