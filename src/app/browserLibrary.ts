// The library of saved songs in the storage of the browser.

import { parseSong, serialiseSong } from "../song/file.ts";
import type { SavedSong, SongLibrary, StorageUse } from "../song/library.ts";
import { SongError } from "../song/model.ts";

/** The start of the key of each saved song. The name of the song follows it. */
const KEY_START = "simplestudio.songs/";

/** About how many characters a browser permits for one website: 5 MB in the usual browsers. */
const STORAGE_LIMIT = 5 * 1024 * 1024;

/** The part of `localStorage` that the library uses. */
export type LibraryStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

/**
 * Make a library in a storage. Each song has its own key, so that a save writes only one song.
 *
 * @param now - Gives the time in milliseconds since 1970.
 */
export function createBrowserLibrary(storage: LibraryStorage, now: () => number = Date.now): SongLibrary {
  /** List the saved songs, the newest first. */
  function list(): SavedSong[] {
    const songs: SavedSong[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(KEY_START)) continue;
      // A damaged song is also in the list, so that the user can delete it.
      const { savedAt } = readEntry(storage.getItem(key));
      songs.push({ name: key.slice(KEY_START.length), savedAt: typeof savedAt === "number" ? savedAt : null });
    }
    return songs.sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0) || a.name.localeCompare(b.name));
  }

  /** Add the sizes of all entries. The automatic save and the book use the same space. */
  function measure(): StorageUse {
    let used = 0;
    const songs: { name: string; size: number }[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key === null) continue;
      const size = key.length + (storage.getItem(key)?.length ?? 0);
      used += size;
      if (key.startsWith(KEY_START)) songs.push({ name: key.slice(KEY_START.length), size });
    }
    return { used, limit: STORAGE_LIMIT, songs: songs.sort((a, b) => b.size - a.size) };
  }

  return {
    list: async () => attempt(list),
    load: async (name) => {
      const text = attempt(() => storage.getItem(KEY_START + name));
      if (text === null) throw new SongError("not-found", `There is no saved song "${name}".`);
      // The parser checks all of the song. An entry without a song gives "null", which it refuses.
      return parseSong(JSON.stringify(readEntry(text).song ?? null));
    },
    save: async (name, song) => {
      const text = `{"savedAt":${now()},"song":${serialiseSong(song)}}`;
      attempt(() => storage.setItem(KEY_START + name, text));
    },
    remove: async (name) => attempt(() => storage.removeItem(KEY_START + name)),
    measure: async () => attempt(measure),
  };
}

/** Read the text of an entry. A damaged text gives an entry without fields. */
function readEntry(text: string | null): { savedAt?: unknown; song?: unknown } {
  try {
    return JSON.parse(text ?? "null") ?? {};
  } catch {
    return {};
  }
}

/** Use the storage. Turn its errors into errors that the user can read. */
function attempt<T>(action: () => T): T {
  try {
    return action();
  } catch (error) {
    const isFull = error instanceof DOMException && error.name === "QuotaExceededError";
    throw new SongError(
      "storage",
      isFull
        ? "The browser has no more space for songs. Delete a saved song, or use \"Download file\" in the File menu."
        : "The browser did not permit the use of its storage. Use \"Download file\" in the File menu to keep the song.",
    );
  }
}
