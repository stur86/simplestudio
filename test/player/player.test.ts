// Tests song playback with a silent engine and a timer that the tests step by hand.
import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { createInstrument } from "../../src/instruments/instrument.ts";
import { createPlayer, type Loop, type Player } from "../../src/player/player.ts";
import { trackPatch } from "../../src/player/timing.ts";
import { applyCommand, createSong, type NewNote, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { flattenSong, songTicks } from "../../src/song/query.ts";
import { createSongStore } from "../../src/song/store.ts";
import { trackWith } from "../song/build.ts";

/** At this tempo one second is exactly 50 ticks. */
const TEMPO = 125;
const TICKS_PER_SECOND = 50;
/** Seconds between `play` and the first tick. */
const START_DELAY = 0.05;
const LOOK_AHEAD = 0.15;
const TIMER_STEP = 0.025;
/** Ticks in one bar of 4 beats. */
const BAR = 96;
/** Decimal places for the comparison of times and positions. */
const DIGITS = 6;

/** Engine time of a tick when playback started at time 0 from the tick `from`. */
function timeOf(tick: number, from = 0): number {
  return START_DELAY + (tick - from) / TICKS_PER_SECOND;
}

/** A note. The tests find it again by its pitch, so each note has its own pitch. */
function note(pitch: number, start: number, length = 6): NewNote {
  return { id: `n${pitch}`, pitch, start, length, velocity: 0.5 };
}

function addNotes(...notes: NewNote[]): SongCommand {
  return { type: "addNotes", trackId: "lead", notes };
}

/** An 8-bar song with the track "lead", changed by commands. */
function makeSong(...commands: SongCommand[]): Song {
  const addTrack = trackWith("lead", PRESETS[0]!.id);
  return [...addTrack, ...commands].reduce(applyCommand, createSong({ bars: 8, tempo: TEMPO }));
}

/** A replacement for `setInterval` that runs its tasks only on `fire`. */
function createManualTimer() {
  const tasks = new Map<symbol, () => void>();
  const intervals: number[] = [];
  return {
    intervals,
    activeCount: () => tasks.size,
    every(task: () => void, ms: number): () => void {
      const key = Symbol();
      tasks.set(key, task);
      intervals.push(ms);
      return () => void tasks.delete(key);
    },
    fire(): void {
      for (const task of [...tasks.values()]) task();
    },
  };
}

const openPlayers: Player[] = [];

afterEach(() => {
  for (const player of openPlayers.splice(0)) player.dispose();
});

function setUp(song: Song, options: { lookAhead?: () => number } = {}) {
  const engine = createFakeEngine();
  const store = createSongStore(song);
  const timer = createManualTimer();
  const player = createPlayer({ engine, store, every: timer.every, ...options });
  openPlayers.push(player);

  /** Move the clock, then run the timer. `check` runs between the two. */
  function step(seconds: number, check?: () => void): void {
    engine.advance(seconds);
    check?.();
    timer.fire();
  }

  return {
    engine,
    store,
    timer,
    player,
    step,
    /** Play for some seconds with regular timer steps. */
    run(seconds: number, check?: () => void): void {
      const count = Math.round(seconds / TIMER_STEP);
      for (let index = 0; index < count; index += 1) step(TIMER_STEP, check);
    },
    /** All starts of the notes with a pitch. */
    given: (pitch: number) => engine.notes.filter((record) => record.note.pitch === pitch),
    pitches: () => engine.notes.map((record) => record.note.pitch),
  };
}

function expectTimes(actual: (number | null)[], expected: number[]): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((time, index) => expect(actual[index]).toBeCloseTo(time, DIGITS));
}

describe("start", () => {
  test("play resumes the engine and starts the first tick after 0.05 s", () => {
    const { engine, player, given } = setUp(makeSong(addNotes(note(60, 0))));
    engine.advance(3);
    player.play();
    expect(engine.resumed).toBe(1);
    expect(player.isPlaying()).toBe(true);
    expectTimes(given(60).map(({ start }) => start), [3 + START_DELAY]);
  });

  test("play from a tick leaves out the notes before it", () => {
    const song = makeSong(addNotes(note(60, 47, 48), note(61, 48), note(62, 72)));
    const { player, run, pitches, given } = setUp(song);
    player.play(48);
    run(1);
    expect(pitches()).toEqual([61, 62]);
    expectTimes([given(61)[0]!.start, given(62)[0]!.start], [timeOf(48, 48), timeOf(72, 48)]);
  });

  test.each([-1, 8 * BAR + 1])("play from tick %p, outside the song, starts at 0", (from) => {
    const { player } = setUp(makeSong());
    player.play(from);
    expect(player.position()).toBe(0);
  });

  test.each([
    ["before the loop", 47, 48],
    ["at the end of the loop", 96, 48],
    ["in the loop", 60, 60],
  ])("play from a tick %s", (_name, from, expected) => {
    const { player } = setUp(makeSong());
    player.setLoop({ from: 48, to: 96 });
    player.play(from);
    expect(player.position()).toBe(expected);
  });

  test("a rejected resume is reported with console.error and does not raise", async () => {
    const { engine, player } = setUp(makeSong());
    const failure = new Error("no sound device");
    engine.resume = () => Promise.reject(failure);
    const report = spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() => player.play()).not.toThrow();
      await Bun.sleep(0);
      expect(report.mock.calls.flat()).toContain(failure);
    } finally {
      report.mockRestore();
    }
  });
});

describe("schedule", () => {
  test("play gives the notes in the default look-ahead of 0.15 s at once", () => {
    // Tick 4 is at 0.13 s and tick 6 is at 0.17 s.
    const { player, timer, step, pitches } = setUp(makeSong(addNotes(note(60, 4), note(61, 6))));
    player.play();
    expect(pitches()).toEqual([60]);
    expect(timer.intervals).toEqual([25]);
    step(TIMER_STEP);
    expect(pitches()).toEqual([60, 61]);
  });

  test("each step reads the look-ahead again", () => {
    let lookAhead = 0.5;
    const song = makeSong(addNotes(note(60, 20), note(61, 30), note(62, 60), note(63, 90)));
    const { player, step, pitches } = setUp(song, { lookAhead: () => lookAhead });
    player.play();
    expect(pitches()).toEqual([60]);
    lookAhead = 1.5;
    step(TIMER_STEP);
    expect(pitches()).toEqual([60, 61, 62]);
  });

  test("a note has its velocity, the sound of its track, and exact start and release times", () => {
    const song = makeSong(
      { type: "setMix", trackId: "lead", volume: 0.5 },
      addNotes({ ...note(60, 31, 17), velocity: 0.7 }),
    );
    const { player, run, engine } = setUp(song);
    player.play();
    run(1.5);
    expect(engine.notes).toHaveLength(1);
    const [record] = engine.notes;
    expect(record!.note).toEqual({ pitch: 60, velocity: 0.7 });
    expect(record!.patch).toEqual(trackPatch(song, song.tracks[0]!, 60));
    expectTimes([record!.start, record!.released], [timeOf(31), timeOf(48)]);
  });

  test("a late timer step still gives each note exactly once", () => {
    const { player, step, run, pitches } = setUp(
      makeSong(addNotes(note(60, 0), note(61, 20), note(62, 40), note(63, 60))),
    );
    player.play();
    step(1);
    run(1);
    expect(pitches()).toEqual([60, 61, 62, 63]);
  });

  test("without the option `every`, the player uses a real timer", async () => {
    const engine = createFakeEngine();
    const store = createSongStore(makeSong(addNotes(note(60, 20))));
    const player = createPlayer({ engine, store });
    openPlayers.push(player);
    player.play();
    expect(engine.notes).toHaveLength(0);
    engine.advance(0.4);
    await Bun.sleep(150);
    expect(engine.notes).toHaveLength(1);
  });

  test("a song without tracks plays silently to its end", () => {
    const { player, run, engine } = setUp(createSong({ bars: 1, tempo: TEMPO }));
    player.play();
    run(1);
    expect(player.position()).toBeCloseTo(47.5, DIGITS);
    run(1);
    expect(player.isPlaying()).toBe(false);
    expect(engine.notes).toHaveLength(0);
  });
});

// In these tests the change occurs at 1 s. The player has then calculated all ticks
// before 1.15 s, which is tick 55.
describe("changes of the song during playback", () => {
  const CALCULATED_TIME = 1 + LOOK_AHEAD;
  const CALCULATED_TICK = 55;

  function playOneSecond(song: Song) {
    const context = setUp(song);
    context.player.play();
    context.run(1);
    return context;
  }

  test("added, moved and removed notes apply", () => {
    const { store, run, given } = playOneSecond(makeSong(addNotes(note(60, 70), note(61, 72))));
    store.dispatch([
      addNotes(note(62, 80)),
      { type: "updateNotes", changes: [{ noteId: "n60", placementId: null, start: 90 }] },
      { type: "removeNotes", noteIds: ["n61"] },
    ]);
    run(1);
    expectTimes(given(60).map(({ start }) => start), [timeOf(90)]);
    expect(given(61)).toHaveLength(0);
    expectTimes(given(62).map(({ start }) => start), [timeOf(80)]);
  });

  test("mute applies to notes that are not yet given", () => {
    const { store, run, given, pitches } = playOneSecond(
      makeSong(addNotes(note(60, 0, 96), note(61, 72))),
    );
    store.dispatch({ type: "setMix", trackId: "lead", muted: true });
    run(1.5);
    expect(pitches()).toEqual([60]);
    expect(given(60)[0]!.released).toBeCloseTo(timeOf(96), DIGITS);
  });

  test("a new instrument applies to the next note", () => {
    const { store, run, given } = playOneSecond(makeSong(addNotes(note(60, 0), note(61, 72))));
    const before = trackPatch(store.getSong(), store.getSong().tracks[0]!, 60);
    const instrument = createInstrument("lead", PRESETS[1]!.id);
    store.dispatch({ type: "updateInstrument", instrument });
    run(1);
    expect(given(60)[0]!.patch).toEqual(before);
    expect(given(61)[0]!.patch).toEqual(trackPatch(store.getSong(), store.getSong().tracks[0]!, 60));
    expect(given(61)[0]!.patch).not.toEqual(before);
  });

  test("an edit of a note that sounds does not change it", () => {
    const { store, run, given } = playOneSecond(makeSong(addNotes(note(60, 0, 96))));
    store.dispatch({
      type: "updateNotes",
      changes: [{ noteId: "n60", placementId: null, length: 70 }],
    });
    run(1.5);
    expectTimes(given(60).map(({ released }) => released), [timeOf(96)]);
  });

  test("a new tempo applies from the last calculated tick, also to a note that sounds", () => {
    const { store, run, given } = playOneSecond(
      makeSong(addNotes(note(60, 0, 96), note(61, 80, 10))),
    );
    // Half the tempo: 25 ticks in one second.
    store.dispatch({ type: "setTempo", tempo: TEMPO / 2 });
    run(2.5);
    const newTimeOf = (tick: number) => CALCULATED_TIME + (tick - CALCULATED_TICK) / 25;
    expectTimes([given(61)[0]!.start, given(61)[0]!.released], [newTimeOf(80), newTimeOf(90)]);
    expectTimes(given(60).map(({ released }) => released), [newTimeOf(96)]);
  });

  test("the position does not jump by more than the look-ahead at a new tempo", () => {
    const { store, timer, player, run } = playOneSecond(makeSong());
    const before = player.position()!;
    const limit = LOOK_AHEAD * TICKS_PER_SECOND + 1e-6;
    store.dispatch({ type: "setTempo", tempo: TEMPO / 2 });
    expect(Math.abs(player.position()! - before)).toBeLessThanOrEqual(limit);
    timer.fire();
    expect(Math.abs(player.position()! - before)).toBeLessThanOrEqual(limit);
    run(1);
    expect(player.position()).toBeCloseTo(CALCULATED_TICK + (2 - CALCULATED_TIME) * 25, DIGITS);
  });

  test("a new loop around the position repeats at its end", () => {
    const { player, run, given } = playOneSecond(makeSong(addNotes(note(60, 24), note(61, 72))));
    player.setLoop({ from: 24, to: 72 });
    run(1);
    expectTimes(given(60).map(({ start }) => start), [timeOf(24), timeOf(72)]);
    expect(given(61)).toHaveLength(0);
  });

  test.each<[string, Loop]>([
    ["before", { from: 12, to: 48 }],
    ["after", { from: 96, to: 192 }],
  ])("a new loop %s the next tick makes playback go to its start", (_name, loop) => {
    // The note is at the start of the loop, so it shows the time of the jump.
    const { player, run, given } = playOneSecond(makeSong(addNotes(note(60, loop.from))));
    player.setLoop(loop);
    run(0.5);
    expect(given(60).at(-1)!.start).toBeCloseTo(CALCULATED_TIME, DIGITS);
    expect(player.position()).toBeCloseTo(
      loop.from + (1.5 - CALCULATED_TIME) * TICKS_PER_SECOND,
      DIGITS,
    );
  });

  test("a new loop releases a note that sounds over its end", () => {
    const { player, run, given } = playOneSecond(makeSong(addNotes(note(60, 12, 96))));
    player.setLoop({ from: 24, to: 72 });
    run(1.5);
    expectTimes(given(60).map(({ released }) => released), [timeOf(72)]);
  });

  test("without the loop, playback continues and a note keeps its full length", () => {
    const { player, run, given } = setUp(makeSong(addNotes(note(60, 24, 60), note(61, 78))));
    player.setLoop({ from: 0, to: 72 });
    player.play();
    run(1);
    player.setLoop(null);
    run(1);
    expectTimes(given(60).map(({ released }) => released), [timeOf(84)]);
    expectTimes(given(61).map(({ start }) => start), [timeOf(78)]);
  });
});

describe("loop", () => {
  test("playback repeats without a gap and releases notes at the end of the loop", () => {
    const song = makeSong(addNotes(note(59, 40, 20), note(60, 48), note(61, 84, 48), note(62, 96)));
    const { player, run, given, pitches } = setUp(song);
    player.setLoop({ from: 48, to: 96 });
    player.play(48);
    run(2.5);
    const passes = [0, 1, 2].map((pass) => START_DELAY + (pass * 48) / TICKS_PER_SECOND);
    expectTimes(given(60).map(({ start }) => start), passes);
    const sounding = given(61).slice(0, 2);
    expectTimes(sounding.map(({ start }) => start), passes.slice(0, 2).map((time) => time + 0.72));
    expectTimes(sounding.map(({ released }) => released), passes.slice(1));
    expect(pitches()).not.toContain(59);
    expect(pitches()).not.toContain(62);
  });

  test("a loop shorter than the look-ahead plays each pass", () => {
    // One pass is 0.06 s.
    const { player, run, engine, given } = setUp(makeSong(addNotes(note(60, 0, 3))));
    player.setLoop({ from: 0, to: 3 });
    player.play();
    run(1, () => {
      expect(player.position()).toBeGreaterThanOrEqual(0);
      expect(player.position()).toBeLessThan(3);
    });
    const starts = given(60).map(({ start }) => start).filter((start) => start < engine.now());
    expectTimes(starts, Array.from({ length: 16 }, (_, pass) => START_DELAY + pass * 0.06));
  });

  test("a loop to the end of the song does not stop", () => {
    const { player, run } = setUp(makeSong({ type: "setBars", bars: 1 }));
    player.setLoop({ from: 0, to: BAR });
    player.play();
    run(5);
    expect(player.isPlaying()).toBe(true);
  });

  test("a long playback with irregular steps starts each due note once and on time", () => {
    const song = makeSong(
      // This tempo gives times without an exact binary value.
      { type: "setTempo", tempo: 137 },
      ...trackWith("bass", PRESETS[0]!.id),
      addNotes(...Array.from({ length: 16 }, (_, index) => note(40 + index, index * 12, 12))),
      {
        type: "addNotes",
        trackId: "bass",
        notes: [note(70, 0, 40), note(71, 47), note(72, 48), note(73, 101, 7)],
      },
      {
        type: "createSection",
        sectionId: "section",
        placementId: "first",
        trackIds: ["lead", "bass"],
        bar: 0,
        bars: 2,
      },
      { type: "placeSection", placementId: "second", sectionId: "section", bar: 2 },
      addNotes(note(80, 384)),
    );
    const { player, engine, step } = setUp(song);
    const loop = { from: 48, to: 384 };
    const ticksPerSecond = (137 * 24) / 60;
    const passSeconds = (loop.to - loop.from) / ticksPerSecond;

    player.setLoop(loop);
    player.play(loop.from);
    // Each step is from 1 ms to 120 ms, which is less than the look-ahead.
    let state = 1;
    while (engine.now() < 120) {
      state = (state * 48271) % 2147483647;
      step(0.001 + (state % 120) / 1000, () => {
        const position = player.position()!;
        expect(position).toBeGreaterThanOrEqual(loop.from);
        expect(position).toBeLessThan(loop.to);
      });
    }

    const end = engine.now();
    const inLoop = flattenSong(song).filter(({ start }) => start >= loop.from && start < loop.to);
    const byTime = (a: { start: number; pitch: number }, b: { start: number; pitch: number }) =>
      Math.abs(a.start - b.start) > 1e-6 ? a.start - b.start : a.pitch - b.pitch;
    const expected = Array.from({ length: Math.ceil(end / passSeconds) }, (_, pass) => {
      const timeInPass = (tick: number) =>
        START_DELAY + pass * passSeconds + (tick - loop.from) / ticksPerSecond;
      return inLoop.map(({ pitch, start, length }) => ({
        pitch,
        start: timeInPass(start),
        released: timeInPass(Math.min(start + length, loop.to)),
      }));
    })
      .flat()
      .filter(({ released }) => released < end)
      .sort(byTime);
    const actual = engine.notes
      .map(({ note: { pitch }, start, released }) => ({ pitch, start, released }))
      .filter(({ released }) => released !== null && released < end)
      .sort(byTime);

    expect(expected.length).toBeGreaterThan(500);
    expect(actual.map(({ pitch }) => pitch)).toEqual(expected.map(({ pitch }) => pitch));
    expectTimes(actual.map(({ start }) => start), expected.map(({ start }) => start));
    expectTimes(actual.map(({ released }) => released), expected.map(({ released }) => released));
  });
});

describe("position", () => {
  test("the position is null before play and after stop", () => {
    const { player, run } = setUp(makeSong());
    expect(player.position()).toBeNull();
    expect(player.isPlaying()).toBe(false);
    player.play();
    run(0.5);
    player.stop();
    expect(player.position()).toBeNull();
    expect(player.isPlaying()).toBe(false);
  });

  test("the position stays at the start until the first tick, then follows the clock", () => {
    const { player, engine } = setUp(makeSong());
    player.play(10);
    expect(player.position()).toBe(10);
    engine.advance(0.04);
    expect(player.position()).toBe(10);
    // No timer step occurs, so only the clock can move the position.
    engine.advance(0.05);
    expect(player.position()).toBeCloseTo(12, DIGITS);
  });

  test("the position goes back to the start of the loop when the clock is at its end", () => {
    const { player, run } = setUp(makeSong());
    player.setLoop({ from: 48, to: 96 });
    player.play(48);
    // The end of the loop is at 1.01 s. At 1 s the look-ahead is already after it.
    run(1);
    expect(player.position()).toBeCloseTo(95.5, DIGITS);
    run(0.05);
    expect(player.position()).toBeCloseTo(50, DIGITS);
  });
});

describe("stop", () => {
  test("playback stops by itself at the end of the song", () => {
    const song = makeSong({ type: "setBars", bars: 1 }, addNotes(note(60, 48, 48)));
    const { player, run, given } = setUp(song);
    player.play();
    // The end of the song is at 1.97 s.
    run(1.95);
    expect(player.isPlaying()).toBe(true);
    expect(player.position()).toBeCloseTo(songTicks(song) - 1, DIGITS);
    run(0.05);
    expect(player.isPlaying()).toBe(false);
    expect(player.position()).toBeNull();
    expectTimes(given(60).map(({ released }) => released), [timeOf(96)]);
  });

  /** At 1 s: 60 has ended, 61 is held, 62 ends at 1.05 s and 63 starts at 1.09 s. */
  const BUSY_SONG = makeSong(
    addNotes(note(60, 0, 10), note(61, 1, 96), note(62, 40, 10), note(63, 52), note(64, 60)),
  );

  function expectAllCut({ given }: Pick<ReturnType<typeof setUp>, "given">): void {
    const released = [60, 61, 62, 63].map((pitch) => given(pitch)[0]!.released);
    expectTimes(released, [timeOf(10), 1, 1, timeOf(52)]);
  }

  test("stop cuts sounding and future notes of this player only", () => {
    const context = setUp(BUSY_SONG);
    const { player, engine, run, pitches } = context;
    const stopAll = spyOn(engine, "stopAll");
    engine.play(trackPatch(BUSY_SONG, BUSY_SONG.tracks[0]!, 100), { pitch: 100, velocity: 1 });
    player.play();
    run(1);
    player.stop();
    expectAllCut(context);
    expect(context.given(100)[0]!.released).toBeNull();
    expect(stopAll).not.toHaveBeenCalled();
    run(1);
    expect(pitches()).toEqual([100, 60, 61, 62, 63]);
  });

  test("play during playback cuts the notes and starts again", () => {
    const context = setUp(BUSY_SONG);
    const { player, run, given, pitches } = context;
    player.play();
    run(1);
    player.play(48);
    expectAllCut(context);
    expect(player.position()).toBe(48);
    run(0.5);
    expect(pitches()).toEqual([60, 61, 62, 63, 63, 64]);
    expectTimes([given(63)[1]!.start, given(64)[0]!.start], [1 + timeOf(52, 48), 1 + timeOf(60, 48)]);
  });

  test("dispose stops playback, frees the timer and makes play do nothing", () => {
    const context = setUp(BUSY_SONG);
    const { player, engine, timer, run } = context;
    player.play();
    run(1);
    player.dispose();
    expectAllCut(context);
    expect(player.isPlaying()).toBe(false);
    expect(timer.activeCount()).toBe(0);

    const count = engine.notes.length;
    player.play();
    run(0.5);
    expect(player.isPlaying()).toBe(false);
    expect(engine.resumed).toBe(1);
    expect(engine.notes).toHaveLength(count);
    expect(timer.activeCount()).toBe(0);
  });
});

describe("subscribe", () => {
  test("listeners hear each change of isPlaying, also the end of the song", () => {
    const { player, run } = setUp(makeSong({ type: "setBars", bars: 1 }));
    const heard: boolean[] = [];
    player.subscribe(() => heard.push(player.isPlaying()));
    player.stop();
    expect(heard).toEqual([]);
    player.play();
    expect(heard).toEqual([true]);
    player.stop();
    expect(heard).toEqual([true, false]);
    player.play();
    run(2.5);
    expect(heard).toEqual([true, false, true, false]);
  });

  test("a listener is not called after it unsubscribes", () => {
    const { player } = setUp(makeSong());
    let calls = 0;
    const unsubscribe = player.subscribe(() => (calls += 1));
    player.play();
    unsubscribe();
    player.stop();
    expect(calls).toBe(1);
  });

  test("the functions work without `this`", () => {
    const { play, stop, isPlaying, position, setLoop, subscribe, dispose } = setUp(makeSong()).player;
    let calls = 0;
    subscribe(() => (calls += 1));
    setLoop({ from: 24, to: 48 });
    play();
    expect(isPlaying()).toBe(true);
    expect(position()).toBe(24);
    stop();
    dispose();
    expect(calls).toBe(2);
  });
});
