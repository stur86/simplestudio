// What all applets of one page share: the reader's song, and one place that lets only one
// applet play at a time.

import type { Engine } from "../engine/engine.ts";
import type { Player } from "../player/player.ts";
import { createSession } from "../session/session.ts";
import type { Session } from "../session/session.ts";
import type { Song } from "../song/model.ts";
import { songTicks } from "../song/query.ts";
import { createSongStore } from "../song/store.ts";
import type { SongStore } from "../song/store.ts";

/** An example with its own song. It never changes the song of the reader. */
export interface Demo {
  store: SongStore;
  /** Repeats the whole song. */
  player: Player;
}

/** What the applets of one page use. */
export interface Book {
  /** The reader's song, which is the same one in all chapters. */
  session: Session;
  /** Plays the reader's song. */
  player: Player;
  /** Make an example. Call it once for each applet, not in a render. */
  createDemo(song: Song): Demo;
  /** Show a copy of the reader's song in the studio. */
  openInStudio(): void;
}

/** What a book needs. */
export interface BookOptions {
  engine: Engine;
  /** The reader's song at the start. */
  song: Song;
  createPlayer: (store: SongStore) => Player;
  openInStudio: (song: Song) => void;
}

/** Make the book for one page, with the store of the reader's song. */
export function createBook(options: BookOptions): { book: Book; store: SongStore } {
  const { engine, createPlayer, openInStudio } = options;
  const players: Player[] = [];

  /** Make a player that stops all the others when it starts. */
  function addPlayer(store: SongStore): Player {
    const player = createPlayer(store);
    player.subscribe(() => {
      if (!player.isPlaying()) return;
      for (const other of players) if (other !== player) other.stop();
    });
    players.push(player);
    return player;
  }

  const store = createSongStore(options.song);
  const player = addPlayer(store);
  const session = createSession({ store, player, engine });

  const book: Book = {
    session,
    player,
    createDemo(song) {
      const demoStore = createSongStore(song);
      const demoPlayer = addPlayer(demoStore);
      demoPlayer.setLoop({ from: 0, to: songTicks(song) });
      return { store: demoStore, player: demoPlayer };
    },
    openInStudio() {
      player.stop();
      openInStudio(session.getSong());
    },
  };
  return { book, store };
}
