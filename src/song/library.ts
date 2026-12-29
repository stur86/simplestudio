// The place where the user keeps songs under names. Only the interface is here: a web page keeps
// the songs in the browser, and a desktop program can keep them in files.

import type { Song } from "./model.ts";

/** One song in the list of saved songs. */
export interface SavedSong {
  /** Identifies the song in the library. It can be different from the title. */
  readonly name: string;
  /** Time of the last save, in milliseconds since 1970; null if it is not known. */
  readonly savedAt: number | null;
}

/** How full the place of the songs is. All sizes are in characters, because browsers count these. */
export interface StorageUse {
  /** All that is in the place, also what is not a saved song. */
  readonly used: number;
  /** About how much the place can hold. No browser tells this exactly. */
  readonly limit: number;
  /** The size of each saved song, the largest first. */
  readonly songs: readonly { readonly name: string; readonly size: number }[];
}

/**
 * Keeps songs under names. All functions are asynchronous, because not each place is as quick
 * as the storage of a browser. A failure is a `SongError` with a message for the user.
 */
export interface SongLibrary {
  /** List the saved songs, the newest first. */
  list(): Promise<SavedSong[]>;
  /** Read a song. It raises if there is none with this name, or if it is damaged. */
  load(name: string): Promise<Song>;
  /** Write a song. It replaces the one with the same name. */
  save(name: string, song: Song): Promise<void>;
  /** Delete a song. Without a song of this name, nothing happens. */
  remove(name: string): Promise<void>;
  /** Measure how full the place is. */
  measure(): Promise<StorageUse>;
}
