// The current song and its history. It is the only part of the song code with state.

import { applyCommand, type SongCommand } from "./commands.ts";
import type { Song } from "./model.ts";

/** The number of steps that undo can go back. */
const MAX_STEPS = 200;

/** One change that undo can take back. */
interface Step {
  /** The song before the change. */
  before: Song;
  /** The key of the drag that made the step, while the drag can still replace it. */
  gesture?: string;
}

/** Holds one song. The functions work without `this`. */
export interface SongStore {
  /** The current song. Each change makes a new object. */
  getSong(): Song;
  /**
   * Apply commands in order, as one undo step. If one raises, nothing changes.
   *
   * @param options.gesture - A key for one drag. While the newest step has the same
   *   key, the call replaces that step: the commands are the whole change since the
   *   drag began. An empty list then removes the step.
   * @throws SongError or InstrumentError from the commands.
   */
  dispatch(commands: SongCommand | SongCommand[], options?: { gesture?: string }): void;
  /** Go back one step, if there is one. */
  undo(): void;
  /** Do the last undone step again, if there is one. */
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Load another song. This clears the history. */
  replaceSong(song: Song): void;
  /** Call a function after each change of the song. Returns a function that stops this. */
  subscribe(listener: (song: Song) => void): () => void;
}

/** Make a store that starts with a valid song. */
export function createSongStore(initial: Song): SongStore {
  let song = initial;
  /** The steps that undo can take back, the newest last. */
  let past: Step[] = [];
  /** The songs that redo can bring back, the next one last. */
  let future: Song[] = [];
  let subscriptions: { listener: (song: Song) => void }[] = [];

  /** Make a song the current one. Tell the listeners if it is a different object. */
  function changeSong(next: Song): void {
    if (next === song) return;
    song = next;
    // Each change of the list makes a new array, so a listener can safely subscribe or
    // unsubscribe here. A listener can also change the song: the others then get the
    // newest song, not an old one.
    for (const { listener } of subscriptions) listener(song);
  }

  /** Apply commands as one step, or replace the step of the same drag. */
  function dispatch(
    commands: SongCommand | SongCommand[],
    options: { gesture?: string } = {},
  ): void {
    const { gesture } = options;
    const newest = past.at(-1);
    const replaced = gesture !== undefined && newest?.gesture === gesture ? newest : undefined;
    const before = replaced ? replaced.before : song;

    // The commands can raise, so they come before all changes of the state.
    const next = applyAll(before, commands);

    if (replaced) past = past.slice(0, -1);
    if (next !== before) {
      past = [...past, { before, gesture }].slice(-MAX_STEPS);
      future = [];
    }
    changeSong(next);
  }

  /** Go back one step. */
  function undo(): void {
    const step = past.at(-1);
    if (!step) return;
    // After an undo, a drag must not replace an older step: all steps lose their key.
    past = past.slice(0, -1).map(({ before }) => ({ before }));
    future = [...future, song];
    changeSong(step.before);
  }

  /** Do the last undone step again. */
  function redo(): void {
    const next = future.at(-1);
    if (!next) return;
    future = future.slice(0, -1);
    past = [...past, { before: song }];
    changeSong(next);
  }

  /** Load a song and forget the history. */
  function replaceSong(loaded: Song): void {
    past = [];
    future = [];
    changeSong(loaded);
  }

  /** Add a listener and return the function that removes it. */
  function subscribe(listener: (song: Song) => void): () => void {
    // The new object identifies this subscription, also if the same function subscribes twice.
    const subscription = { listener };
    subscriptions = [...subscriptions, subscription];
    return () => {
      subscriptions = subscriptions.filter((other) => other !== subscription);
    };
  }

  return {
    getSong: () => song,
    dispatch,
    undo,
    redo,
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    replaceSong,
    subscribe,
  };
}

/** Apply one command, or a list of commands in order. */
function applyAll(song: Song, commands: SongCommand | SongCommand[]): Song {
  const list = Array.isArray(commands) ? commands : [commands];
  return list.reduce(applyCommand, song);
}
