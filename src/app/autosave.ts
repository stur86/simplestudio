// Keeps a song in the browser, so that a closed page loses nothing.

import { parseSong, serialiseSong } from "../song/file.ts";
import type { Song } from "../song/model.ts";

/** The place of the song of the studio. Other songs have other keys. */
const STUDIO_KEY = "simplestudio.song";

/** Time without a change before the song is written, in milliseconds. */
const SAVE_DELAY = 500;

/** The part of `localStorage` that the automatic save uses. */
export type SongStorage = Pick<Storage, "getItem" | "setItem">;

/** Read the saved song. Null if there is none, or if it cannot be used. */
export function loadAutosave(storage: SongStorage, key = STUDIO_KEY): Song | null {
  try {
    const text = storage.getItem(key);
    return text === null ? null : parseSong(text);
  } catch (error) {
    // A browser can refuse access, and an old or damaged song must not stop the page.
    console.error("The saved song was not loaded.", error);
    return null;
  }
}

/** Read the name that the saved song of the studio has in the library. Null if it has none. */
export function loadSavedName(storage: SongStorage): string | null {
  try {
    const name: unknown = JSON.parse(storage.getItem(STUDIO_KEY) ?? "null")?.savedName;
    return typeof name === "string" ? name : null;
  } catch {
    // `loadAutosave` reports the same problem.
    return null;
  }
}

/**
 * Write a song at once.
 *
 * @param savedName - Its name in the library. It is in the same text as the song, so that a
 *   second tab can never give the name to a different song. The song parser ignores it.
 */
export function saveNow(
  storage: SongStorage,
  song: Song,
  key = STUDIO_KEY,
  savedName: string | null = null,
): void {
  try {
    const text = serialiseSong(song);
    storage.setItem(key, savedName === null ? text : JSON.stringify({ ...JSON.parse(text), savedName }));
  } catch (error) {
    console.error("The song was not saved.", error);
  }
}

/** What the automatic save follows: a store, or a session with the name of its song. */
export interface AutosaveSource {
  getSong(): Song;
  /** Give the name of the song in the library; null if it has none. */
  getSavedName?(): string | null;
  /** Call a function after each change. It can also be a change of something else. */
  subscribe(listener: () => void): () => void;
}

/**
 * Write the song 0.5 s after its last change, and when the page closes.
 *
 * @returns A function that saves a waiting change and then ends this.
 */
export function startAutosave(
  source: AutosaveSource,
  storage: SongStorage,
  key = STUDIO_KEY,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const getName = () => source.getSavedName?.() ?? null;
  let song = source.getSong();
  let name = getName();

  /** Write the song now, if a change waits. */
  function flush(): void {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    saveNow(storage, song, key, name);
  }

  const unsubscribe = source.subscribe(() => {
    // A session also reports each change of the view.
    if (source.getSong() === song && getName() === name) return;
    song = source.getSong();
    name = getName();
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(flush, SAVE_DELAY);
  });
  // Phones often close a page without `beforeunload`, but `pagehide` always comes.
  window.addEventListener("pagehide", flush);
  return () => {
    flush();
    unsubscribe();
    window.removeEventListener("pagehide", flush);
  };
}
