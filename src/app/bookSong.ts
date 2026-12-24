// Keeps the reader's song in the browser, for all chapters. Each chapter is its own page, so
// an old page must not write its old song over a newer one.

import type { Session } from "../session/session.ts";
import { serialiseSong } from "../song/file.ts";
import type { Song } from "../song/model.ts";
import type { SongStore } from "../song/store.ts";
import { loadAutosave, startAutosave } from "./autosave.ts";
import type { SongStorage } from "./autosave.ts";

/** Not the key of the studio, so the book never changes the song there. */
const BOOK_KEY = "simplestudio.book";

/** Read the reader's song. Null for a new reader. */
export function loadBookSong(storage: SongStorage): Song | null {
  return loadAutosave(storage, BOOK_KEY);
}

/**
 * Save each change, and take the changes that other pages of the book save.
 *
 * @returns A function that ends this.
 */
export function keepBookSong(
  session: Pick<Session, "replaceSong">,
  store: Pick<SongStore, "getSong" | "subscribe">,
  storage: SongStorage,
): () => void {
  const stopSaving = startAutosave(store, storage, BOOK_KEY);

  /** Show the saved song, if it is different. */
  function takeSaved(): void {
    const saved = loadBookSong(storage);
    if (saved && serialiseSong(saved) !== serialiseSong(store.getSong())) {
      session.replaceSong(saved);
    }
  }

  /** Another tab saved a song. */
  function handleStorage(event: StorageEvent): void {
    if (event.key === BOOK_KEY) takeSaved();
  }

  /** The Back button can show a page as it was, with the song of that time. */
  function handlePageShow(event: PageTransitionEvent): void {
    if (event.persisted) takeSaved();
  }

  window.addEventListener("storage", handleStorage);
  window.addEventListener("pageshow", handlePageShow);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener("pageshow", handlePageShow);
    stopSaving();
  };
}
