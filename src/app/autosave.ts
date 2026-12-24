// Keeps a song in the browser, so that a closed page loses nothing.

import { parseSong, serialiseSong } from "../song/file.ts";
import type { Song } from "../song/model.ts";
import type { SongStore } from "../song/store.ts";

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

/** Write a song at once. */
export function saveNow(storage: SongStorage, song: Song, key = STUDIO_KEY): void {
  try {
    storage.setItem(key, serialiseSong(song));
  } catch (error) {
    console.error("The song was not saved.", error);
  }
}

/**
 * Write the song 0.5 s after its last change, and when the page closes.
 *
 * @returns A function that saves a waiting change and then ends this.
 */
export function startAutosave(
  store: Pick<SongStore, "getSong" | "subscribe">,
  storage: SongStorage,
  key = STUDIO_KEY,
): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;

  /** Write the song now, if a change waits. */
  function flush(): void {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
    saveNow(storage, store.getSong(), key);
  }

  const unsubscribe = store.subscribe(() => {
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
