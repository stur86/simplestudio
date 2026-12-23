// The player with the settings that a web page needs.

import type { Engine } from "../engine/engine.ts";
import { createPlayer } from "../player/player.ts";
import type { Player } from "../player/player.ts";
import type { SongStore } from "../song/store.ts";

/** Seconds of notes to schedule while the page is visible: short, so edits are heard soon. */
const VISIBLE_LOOK_AHEAD = 0.15;

/** The same for a hidden page, where browsers run timers only about once each second. */
const HIDDEN_LOOK_AHEAD = 1.5;

/** Make a player that continues to play when the user goes to another tab. */
export function createPagePlayer(engine: Engine, store: SongStore): Player {
  return createPlayer({
    engine,
    store,
    lookAhead: () => (document.hidden ? HIDDEN_LOOK_AHEAD : VISIBLE_LOOK_AHEAD),
  });
}
