// Test helper: a library of saved songs in memory.
import type { SongLibrary } from "../../src/song/library.ts";
import { SongError } from "../../src/song/model.ts";
import type { Song } from "../../src/song/model.ts";

/** Make a library with some songs. The map lets a test see and change its content. */
export function createMemoryLibrary(songs = new Map<string, Song>()): SongLibrary & { songs: Map<string, Song> } {
  return {
    songs,
    list: async () => [...songs.keys()].map((name) => ({ name, savedAt: 0 })),
    load: async (name) => {
      const song = songs.get(name);
      if (!song) throw new SongError("not-found", `There is no song ${name}.`);
      return song;
    },
    save: async (name, song) => void songs.set(name, song),
    remove: async (name) => void songs.delete(name),
    measure: async () => ({
      used: 100 * songs.size + 50,
      limit: 1000,
      songs: [...songs.keys()].map((name) => ({ name, size: 100 })),
    }),
  };
}
