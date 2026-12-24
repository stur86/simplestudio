// Playback of the song in a store. At each step it gives the engine the notes that
// are due soon, with exact times, so the timing does not depend on the timer.

import type { Engine, NoteHandle } from "../engine/engine.ts";
import { CONTROL_LIMITS } from "../instruments/model.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { songTicks, soundOfNote } from "../song/query.ts";
import type { SongStore } from "../song/store.ts";
import { dueNotes, trackPatch } from "./timing.ts";

/** A part of the song that repeats, in ticks. */
export interface Loop {
  from: number;
  /** Not included; more than `from`. */
  to: number;
}

/** Plays one song. The functions work without `this`. */
export interface Player {
  /**
   * Start, or start again, from a tick. Call it in a user gesture (a browser rule).
   *
   * @param from - Default 0. A tick outside the song means 0; one outside the loop
   *   means the start of the loop.
   */
  play(from?: number): void;
  /** Silence all notes of this player at once. Other sounds of the engine continue. */
  stop(): void;
  isPlaying(): boolean;
  /** The tick that is heard now, as a fraction; null when stopped. */
  position(): number | null;
  /** Set or remove the loop, also during playback. */
  setLoop(loop: Loop | null): void;
  /** Call a function when `isPlaying` changes. Returns a function that stops this. */
  subscribe(listener: () => void): () => void;
  /** Stop for ever and free the timer. */
  dispose(): void;
}

/** What a player needs. */
export interface PlayerOptions {
  engine: Engine;
  store: Pick<SongStore, "getSong">;
  /** Seconds between the clock and the last scheduled note. Default 0.15. */
  lookAhead?: () => number;
  /** Repeats a task and returns a function that ends this. Default `setInterval`. */
  every?: (task: () => void, ms: number) => () => void;
}

/** Time from `play` to the first note, in seconds, so that the first note is not late. */
const START_DELAY = 0.05;

/** Time between two steps of the player. */
const STEP_MS = 25;

/** Default time between the clock and the last scheduled note, in seconds. */
const DEFAULT_LOOK_AHEAD = 0.15;

/**
 * After this time in seconds, a released note is silent. An engine needs a little
 * more than the release time of the instrument until the sound has gone.
 */
const LONGEST_TAIL = 2 * CONTROL_LIMITS.release.max;

/**
 * A part of the playback without a jump or a change of tempo. All times in it are
 * calculated from its start, so rounding errors do not add up from step to step.
 */
interface Segment {
  readonly startTick: number;
  /** Engine time in seconds. */
  readonly startTime: number;
  readonly ticksPerSecond: number;
  /** The notes before this tick were given to the engine. */
  endTick: number;
  /** Engine time of `endTick`. */
  endTime: number;
}

/** A note that was given to the engine. */
interface Voice {
  handle: NoteHandle;
  /** Engine time in seconds. */
  startTime: number;
  /** The tick where the note ends, if the playback does not jump before that. */
  endTick: number;
  /** Engine time of the release; null while the engine does not know it. */
  releaseTime: number | null;
}

/** Make a player for the song in a store. It does not own the engine. */
export function createPlayer(options: PlayerOptions): Player {
  const { engine, store, lookAhead = () => DEFAULT_LOOK_AHEAD, every = repeat } = options;

  /** The segments that are heard now or later, in order; empty when stopped. */
  let segments: Segment[] = [];
  /** The notes that can still sound. After the end of the song, some can remain. */
  let voices: Voice[] = [];
  let loop: Loop | null = null;
  let cancelTimer: (() => void) | null = null;
  let disposed = false;
  let subscriptions: { listener: () => void }[] = [];

  function isPlaying(): boolean {
    return segments.length > 0;
  }

  /**
   * Do an action, then tell the listeners if it changed `isPlaying`. They are called
   * last, so they can safely call the functions of the player.
   */
  function withNotice(action: () => void): void {
    const before = isPlaying();
    action();
    if (isPlaying() === before) return;
    for (const { listener } of subscriptions) listener();
  }

  /** Start from a tick. An earlier playback stops, but the listeners see no change. */
  function play(from = 0): void {
    if (disposed) return;
    void resumeEngine(engine);
    withNotice(() => {
      silence();
      guard(() => {
        begin(from);
        step();
      });
      // The first step can fail, for example if the engine is closed.
      if (isPlaying()) cancelTimer = every(onTimer, STEP_MS);
    });
  }

  /** Do one step. The song can end here. */
  function onTimer(): void {
    withNotice(() => guard(step));
  }

  /** Do a task. If it fails, report the error and stop, because the timer has no caller. */
  function guard(task: () => void): void {
    try {
      task();
    } catch (error) {
      console.error(error);
      silence();
    }
  }

  /** Make the first segment. It is empty: `step` extends it. */
  function begin(from: number): void {
    const song = store.getSong();
    const startTick = firstTick(from, songTicks(song), usableLoop(loop, song));
    const startTime = engine.now() + START_DELAY;
    segments = [newSegment(startTick, startTime, song)];
  }

  /** Give the engine all that is due before the look-ahead, then stop at the song's end. */
  function step(): void {
    if (!isPlaying()) return;
    const song = store.getSong();
    const now = engine.now();
    schedule(song, now, now + lookAhead());
    forgetPast(now);
    if (hasEnded(song, now)) finish(now);
  }

  /** Start and release the notes that are due before `horizon`, an engine time. */
  function schedule(song: Song, now: number, horizon: number): void {
    const activeLoop = usableLoop(loop, song);
    const limit = activeLoop ? activeLoop.to : songTicks(song);
    let segment = currentSegment();
    if (segment.ticksPerSecond !== ticksPerSecond(song)) {
      segment = addSegment(segment.endTick, song);
    }
    while (segment.endTime < horizon) {
      if (activeLoop && !isInside(segment.endTick, activeLoop)) {
        releaseVoices(voices, segment, now);
        segment = addSegment(activeLoop.from, song);
      }
      if (segment.endTick >= limit) break;
      const from = segment.endTick;
      extend(segment, horizon, limit);
      startNotes(song, segment, from, now);
    }
    const ended = voices.filter(
      ({ endTick }) => endTick <= segment.endTick && timeAt(segment, endTick) < horizon,
    );
    releaseVoices(ended, segment, now);
  }

  /** Give the newest segment. Call it only during playback. */
  function currentSegment(): Segment {
    const segment = segments.at(-1);
    if (!segment) throw new Error("The player is stopped.");
    return segment;
  }

  /** Continue at a tick, from the end of the newest segment and without a gap. */
  function addSegment(tick: number, song: Song): Segment {
    const segment = newSegment(tick, currentSegment().endTime, song);
    segments.push(segment);
    return segment;
  }

  /** Start the notes from a tick to the end of a segment. */
  function startNotes(song: Song, segment: Segment, from: number, now: number): void {
    for (const note of dueNotes(song, from, segment.endTick)) {
      const track = song.tracks.find(({ id }) => id === note.trackId);
      if (!track) continue;
      const { velocity, start, length } = note;
      const { pitch } = soundOfNote(song, track, note.pitch);
      // After a late timer, the time can be in the past.
      const startTime = Math.max(timeAt(segment, start), now);
      const handle = engine.play(trackPatch(song, track, note.pitch), { pitch, velocity }, startTime);
      voices.push({ handle, startTime, endTick: start + length, releaseTime: null });
    }
  }

  /** Remove the segments and notes that are not heard again. */
  function forgetPast(now: number): void {
    const heard = segments.findLastIndex(({ startTime }) => startTime <= now);
    if (heard > 0) segments = segments.slice(heard);
    voices = voices.filter(
      ({ releaseTime }) => releaseTime === null || releaseTime + LONGEST_TAIL > now,
    );
  }

  /** Tell if the end of the song is heard. A song that became shorter can end at once. */
  function hasEnded(song: Song, now: number): boolean {
    return !usableLoop(loop, song) && tickHeard(song, now) >= songTicks(song);
  }

  /** Calculate the tick that is heard at an engine time. Call it only during playback. */
  function tickHeard(song: Song, now: number): number {
    const index = Math.max(0, segments.findLastIndex(({ startTime }) => startTime <= now));
    const segment = segments[index] ?? currentSegment();
    if (now <= segment.startTime) return segment.startTick;
    const tick = tickAt(segment, now);
    if (tick < segment.endTick) return tick;
    // Rounding can give the end of a segment a moment before the next one starts.
    const next = segments[index + 1];
    if (next) return next.startTick;
    return tickAfter(segment, now, song, usableLoop(loop, song));
  }

  /** End the playback at the end of the song. Notes that were released fade normally. */
  function finish(now: number): void {
    const isFading = ({ releaseTime }: Voice) => releaseTime !== null && releaseTime <= now;
    // If the song became shorter, notes after its new end can be scheduled already.
    for (const voice of voices) if (!isFading(voice)) voice.handle.cut();
    voices = voices.filter(isFading);
    halt();
  }

  /** Silence all notes of this player and end the playback. */
  function silence(): void {
    halt();
    const cutVoices = voices;
    voices = [];
    for (const { handle } of cutVoices) handle.cut();
  }

  /** End the playback and free the timer. This does not change the notes. */
  function halt(): void {
    segments = [];
    cancelTimer?.();
    cancelTimer = null;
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

  return {
    play,
    stop: () => withNotice(silence),
    isPlaying,
    position: () => (isPlaying() ? tickHeard(store.getSong(), engine.now()) : null),
    setLoop: (next) => {
      // A copy, because the caller can change its object after this call.
      loop = next && { from: next.from, to: next.to };
    },
    subscribe,
    dispose: () => {
      disposed = true;
      withNotice(silence);
    },
  };
}

/** Repeat a task with the timer of the browser. */
function repeat(task: () => void, ms: number): () => void {
  const timer = setInterval(task, ms);
  return () => clearInterval(timer);
}

/** Permit sound. A failure is only reported, because `play` does not wait for this. */
async function resumeEngine(engine: Engine): Promise<void> {
  try {
    await engine.resume();
  } catch (error) {
    console.error(error);
  }
}

/** Give the speed of a song. */
function ticksPerSecond(song: Song): number {
  return (song.tempo * TICKS_PER_BEAT) / 60;
}

/** Cut a loop at the end of the song. Null if no part of the loop is in the song. */
function usableLoop(loop: Loop | null, song: Song): Loop | null {
  if (!loop) return null;
  const to = Math.min(loop.to, songTicks(song));
  return loop.from < to ? { from: loop.from, to } : null;
}

/** Tell if a tick is in a loop. */
function isInside(tick: number, loop: Loop): boolean {
  return tick >= loop.from && tick < loop.to;
}

/** Find the tick where the playback starts. */
function firstTick(from: number, songEnd: number, loop: Loop | null): number {
  const tick = from >= 0 && from < songEnd ? from : 0;
  return loop && !isInside(tick, loop) ? loop.from : tick;
}

/** Make an empty segment at the tempo of the song. */
function newSegment(tick: number, time: number, song: Song): Segment {
  return {
    startTick: tick,
    startTime: time,
    ticksPerSecond: ticksPerSecond(song),
    endTick: tick,
    endTime: time,
  };
}

/** Convert a tick to an engine time. */
function timeAt(segment: Segment, tick: number): number {
  return segment.startTime + (tick - segment.startTick) / segment.ticksPerSecond;
}

/** Convert an engine time to a tick. */
function tickAt(segment: Segment, time: number): number {
  return segment.startTick + (time - segment.startTime) * segment.ticksPerSecond;
}

/** Move the end of a segment to an engine time, but not after the tick `limit`. */
function extend(segment: Segment, time: number, limit: number): void {
  const tick = tickAt(segment, time);
  if (tick >= limit) {
    // Exactly the limit, so that the next pass of a loop has no rounding error.
    segment.endTick = limit;
    segment.endTime = timeAt(segment, limit);
  } else {
    // Rounding must not move the end back, because a note would then start twice.
    segment.endTick = Math.max(segment.endTick, tick);
    segment.endTime = time;
  }
}

/** Release notes at their end, or at the end of the segment if that is earlier. */
function releaseVoices(voices: Voice[], segment: Segment, now: number): void {
  for (const voice of voices) {
    if (voice.releaseTime !== null) continue;
    const endTime = Math.min(timeAt(segment, voice.endTick), segment.endTime);
    voice.releaseTime = Math.max(endTime, voice.startTime, now);
    voice.handle.release(voice.releaseTime);
  }
}

/**
 * Calculate the tick at a time after the last segment. This is necessary when the
 * timer is late: the position then goes where the next step will continue.
 */
function tickAfter(segment: Segment, time: number, song: Song, loop: Loop | null): number {
  const distance = Math.max(0, time - segment.endTime) * ticksPerSecond(song);
  if (!loop) return Math.min(segment.endTick + distance, songTicks(song));
  const start = isInside(segment.endTick, loop) ? segment.endTick : loop.from;
  const tick = loop.from + ((start - loop.from + distance) % (loop.to - loop.from));
  // Rounding can give exactly the end of the loop, which is not in it.
  return tick < loop.to ? tick : loop.from;
}
