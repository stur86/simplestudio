// Holds the state of a session. It follows the store and the player, keeps the state
// correct for the song, and tells the listeners about each change.

import type { BarRange } from "../editor/geometry.ts";
import { SINGLE_NOTE } from "../music/chords.ts";
import type { Player } from "../player/player.ts";
import { barTicks } from "../song/query.ts";
import type { SongStore } from "../song/store.ts";
import { fitState, keepEqualParts } from "./fitState.ts";
import type { SessionState } from "./session.ts";

/** The state of a new session. `fitState` then selects the first track and instrument. */
const FIRST_STATE: SessionState = {
  tab: "song",
  tool: "draw",
  grid: "1/8",
  chord: SINGLE_NOTE.id,
  range: { from: 0, to: 8 },
  follow: true,
  isTrackOpen: true,
  trackId: null,
  instrumentId: null,
  notes: [],
  placementId: null,
  startTick: 0,
  loop: null,
  selectedBars: null,
  canPasteBars: false,
  savedName: null,
  canPaste: false,
  canUndo: false,
  canRedo: false,
  isPlaying: false,
  message: null,
};

/** The part of the state that the store and the player own. */
type FollowedKey = "canUndo" | "canRedo" | "isPlaying";

/** Holds the state of one session. The functions work without `this`. */
export interface StateKeeper {
  /** Gives the same object until something in it changes. */
  getState(): SessionState;
  /** Change some fields. The result is made correct for the song. */
  update(changes: Partial<Omit<SessionState, FollowedKey>>): void;
  /** Do several changes; the listeners get one call, after the last one. */
  asOneChange<T>(action: () => T): T;
  /** Give the loop that was on last, also if it is off now; null if there was none. */
  lastLoop(): BarRange | null;
  /** Start again with the first state. Copied notes stay. */
  reset(): void;
  subscribe(listener: () => void): () => void;
  /** Remove the loop of the player and stop following the store and the player. */
  dispose(): void;
}

/** Make the state for the song in a store. */
export function createStateKeeper(store: SongStore, player: Player): StateKeeper {
  let song = store.getSong();
  let state = fitState(withFollowed(FIRST_STATE), song);
  let lastLoop: BarRange | null = null;
  let subscriptions: { listener: () => void }[] = [];
  /** The number of `asOneChange` calls that are not finished. */
  let openChanges = 0;
  let mustNotify = false;

  /** Copy the values that the store and the player own into a state. */
  function withFollowed(other: SessionState): SessionState {
    return {
      ...other,
      canUndo: store.canUndo(),
      canRedo: store.canRedo(),
      isPlaying: player.isPlaying(),
    };
  }

  /** Make the next state, and tell the listeners if it or the song is different. */
  function update(changes: Partial<SessionState>): void {
    const newSong = store.getSong();
    const fitted = fitState(withFollowed({ ...state, ...changes }), newSong);
    const next = keepEqualParts(state, fitted);
    if (next === state && newSong === song) return;
    state = next;
    song = newSong;
    lastLoop = state.loop ?? lastLoop;
    sendLoop();
    mustNotify = true;
    notify();
  }

  /** Give the player the loop in ticks. The length of a bar can change with the song. */
  function sendLoop(): void {
    const { loop } = state;
    const ticks = barTicks(song);
    player.setLoop(loop && { from: loop.from * ticks, to: loop.to * ticks });
  }

  /** Call the listeners if there is a change, but not in the middle of `asOneChange`. */
  function notify(): void {
    if (openChanges > 0 || !mustNotify) return;
    mustNotify = false;
    for (const { listener } of subscriptions) listener();
  }

  /** Do an action and call the listeners after it, also if it raises. */
  function asOneChange<T>(action: () => T): T {
    openChanges += 1;
    try {
      return action();
    } finally {
      openChanges -= 1;
      notify();
    }
  }

  /** Go back to the first state and forget the last loop. */
  function reset(): void {
    update({ ...FIRST_STATE, canPaste: state.canPaste });
    lastLoop = null;
  }

  /** Add a listener and return the function that removes it. */
  function subscribe(listener: () => void): () => void {
    // The new object identifies this subscription, also if the same function subscribes
    // twice. Each change makes a new array, so listeners can subscribe during a call.
    const subscription = { listener };
    subscriptions = [...subscriptions, subscription];
    return () => {
      subscriptions = subscriptions.filter((other) => other !== subscription);
    };
  }

  sendLoop();
  const unsubscribeStore = store.subscribe(() => update({}));
  const unsubscribePlayer = player.subscribe(() => update({}));

  return {
    getState: () => state,
    update,
    asOneChange,
    lastLoop: () => lastLoop,
    reset,
    subscribe,
    dispose: () => {
      unsubscribeStore();
      unsubscribePlayer();
      player.setLoop(null);
    },
  };
}
