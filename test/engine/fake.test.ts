// Tests createFakeEngine: the record of calls, and the Engine contract that the record can show.
import { describe, expect, test } from "bun:test";
import { EngineClosedError } from "../../src/engine/engine.ts";
import { createFakeEngine, type FakeEngine } from "../../src/engine/fake.ts";
import type { Patch, PluckSound } from "../../src/instruments/model.ts";

const NOTE = { pitch: 60, velocity: 0.5 };

function makePatch(): Patch & { sound: PluckSound } {
  return {
    sound: { type: "pluck", ring: 2, tone: 0.5 },
    trimDb: -3,
    controls: {
      attack: 0.01,
      decay: 0.1,
      sustain: 0.8,
      release: 0.2,
      brightness: 0,
      vibratoDepth: 0,
      vibratoRate: 5,
      vibratoDelay: 0,
      arpeggio: "off",
      arpeggioRate: 12,
    },
  };
}

/** An engine with its clock at the given time. */
function engineAt(seconds: number): FakeEngine {
  const engine = createFakeEngine();
  engine.advance(seconds);
  return engine;
}

const starts = (engine: FakeEngine) => engine.notes.map((n) => n.start);
const releases = (engine: FakeEngine) => engine.notes.map((n) => n.released);

test("a new engine is open, has no record, and has volume 0.8", () => {
  const engine = createFakeEngine();
  expect(engine.now()).toBe(0);
  expect(engine.notes).toHaveLength(0);
  expect(engine.resumed).toBe(0);
  expect(engine.volume).toBe(0.8);
  expect(engine.closed).toBe(false);
});

describe("advance", () => {
  test("adds each step to the clock, and accepts 0", () => {
    const engine = createFakeEngine();
    engine.advance(1.5);
    engine.advance(0);
    engine.advance(0.25);
    expect(engine.now()).toBe(1.75);
  });

  test.each([-0.1, NaN, Infinity, -Infinity])(
    "throws RangeError for %p and does not move the clock",
    (seconds) => {
      const engine = engineAt(1);
      expect(() => engine.advance(seconds)).toThrow(RangeError);
      expect(engine.now()).toBe(1);
    },
  );
});

test("resume counts each call and does not move the clock", async () => {
  const engine = createFakeEngine();
  await engine.resume();
  await engine.resume();
  expect(engine.resumed).toBe(2);
  expect(engine.now()).toBe(0);
});

describe("play", () => {
  test("records the patch and the note, held, before any resume", () => {
    const engine = createFakeEngine();
    engine.play(makePatch(), NOTE);
    expect(engine.notes).toEqual([{ patch: makePatch(), note: NOTE, start: 0, released: null }]);
  });

  test("keeps the order of the calls, not the order of the start times", () => {
    const engine = createFakeEngine();
    engine.play(makePatch(), { ...NOTE, pitch: 72 }, 5);
    engine.play(makePatch(), { ...NOTE, pitch: 48 }, 1);
    expect(engine.notes.map((n) => n.note.pitch)).toEqual([72, 48]);
  });

  test("starts now by default, at a future time as given, and now for a past time", () => {
    const engine = engineAt(2);
    engine.play(makePatch(), NOTE);
    engine.play(makePatch(), NOTE, 3.5);
    engine.play(makePatch(), NOTE, 1);
    engine.play(makePatch(), NOTE, -1);
    expect(starts(engine)).toEqual([2, 3.5, 2, 2]);
  });

  test("ignores changes to the patch after the call, also in nested data", () => {
    const engine = createFakeEngine();
    const patch = makePatch();
    engine.play(patch, NOTE);
    patch.trimDb = 6;
    patch.controls.attack = 3;
    patch.sound.tone = 1;
    expect(engine.notes[0]?.patch).toEqual(makePatch());
  });

  test.each([
    ["pitch", { pitch: 128, velocity: 0.5 }, undefined],
    ["velocity", { pitch: 60, velocity: 1.1 }, undefined],
    ["time", NOTE, NaN],
  ])("throws RangeError for an invalid %s and records nothing", (_name, note, when) => {
    const engine = createFakeEngine();
    expect(() => engine.play(makePatch(), note, when)).toThrow(RangeError);
    expect(engine.notes).toHaveLength(0);
  });
});

describe("release", () => {
  test("releases now by default, and only its own note", () => {
    const engine = createFakeEngine();
    engine.play(makePatch(), NOTE);
    const second = engine.play(makePatch(), NOTE);
    engine.advance(2);
    second.release();
    expect(releases(engine)).toEqual([null, 2]);
  });

  test("accepts a future time", () => {
    const engine = createFakeEngine();
    engine.play(makePatch(), NOTE).release(4);
    expect(releases(engine)).toEqual([4]);
  });

  test("is never before the start of the note", () => {
    const engine = createFakeEngine();
    engine.play(makePatch(), NOTE, 3).release();
    engine.play(makePatch(), NOTE, 3).release(1);
    expect(releases(engine)).toEqual([3, 3]);
  });

  test("has an effect only on the first call", () => {
    const engine = createFakeEngine();
    const handle = engine.play(makePatch(), NOTE);
    handle.release(1);
    handle.release(2);
    handle.release(0.5);
    expect(releases(engine)).toEqual([1]);
  });

  test("does nothing after stopAll", () => {
    const engine = createFakeEngine();
    const handle = engine.play(makePatch(), NOTE);
    engine.advance(1);
    engine.stopAll();
    engine.advance(1);
    handle.release();
    expect(releases(engine)).toEqual([1]);
  });

  test("does nothing after close", async () => {
    const engine = createFakeEngine();
    const handle = engine.play(makePatch(), NOTE);
    engine.advance(1);
    await engine.close();
    handle.release(5);
    expect(releases(engine)).toEqual([1]);
  });
});

/** Plays a released, a held and a future note, with the clock at 2 at the end. */
function engineWithThreeNotes(): FakeEngine {
  const engine = createFakeEngine();
  engine.play(makePatch(), NOTE).release(1);
  engine.play(makePatch(), NOTE);
  engine.play(makePatch(), NOTE, 6);
  engine.advance(2);
  return engine;
}

describe("cut", () => {
  test("ends only its own note: now, or at the start of a future note", () => {
    const engine = createFakeEngine();
    const held = engine.play(makePatch(), NOTE);
    engine.play(makePatch(), NOTE);
    const future = engine.play(makePatch(), NOTE, 6);
    engine.advance(2);
    held.cut();
    future.cut();
    expect(releases(engine)).toEqual([2, null, 6]);
  });

  test("replaces a future release, and keeps an earlier one", () => {
    const engine = createFakeEngine();
    const early = engine.play(makePatch(), NOTE);
    const late = engine.play(makePatch(), NOTE);
    early.release(1);
    late.release(5);
    engine.advance(2);
    early.cut();
    late.cut();
    late.cut();
    expect(releases(engine)).toEqual([1, 2]);
  });

  test("makes a later release do nothing", () => {
    const engine = createFakeEngine();
    const handle = engine.play(makePatch(), NOTE);
    handle.cut();
    handle.release(4);
    expect(releases(engine)).toEqual([0]);
  });

  test("is safe after close", async () => {
    const engine = createFakeEngine();
    const handle = engine.play(makePatch(), NOTE);
    await engine.close();
    handle.cut();
    expect(releases(engine)).toEqual([0]);
  });
});

describe("stopAll", () => {
  test("releases held notes now and future notes at their start, and keeps earlier releases", () => {
    const engine = engineWithThreeNotes();
    engine.stopAll();
    expect(releases(engine)).toEqual([1, 2, 6]);
  });

  test("leaves the engine open for new notes", () => {
    const engine = createFakeEngine();
    engine.stopAll();
    engine.play(makePatch(), NOTE);
    expect(engine.closed).toBe(false);
    expect(releases(engine)).toEqual([null]);
  });
});

describe("setVolume", () => {
  test.each([
    [0, 0],
    [0.3, 0.3],
    [1, 1],
    [-0.5, 0],
    [1.5, 1],
    [-Infinity, 0],
    [Infinity, 1],
  ])("changes %p to the level %p", (volume, expected) => {
    const engine = createFakeEngine();
    engine.setVolume(volume);
    expect(engine.volume).toBe(expected);
  });

  test("ignores NaN and keeps the last level", () => {
    const engine = createFakeEngine();
    engine.setVolume(0.3);
    engine.setVolume(NaN);
    expect(engine.volume).toBe(0.3);
  });
});

describe("close", () => {
  test("closes the engine and releases notes as stopAll does", async () => {
    const engine = engineWithThreeNotes();
    await engine.close();
    expect(engine.closed).toBe(true);
    expect(releases(engine)).toEqual([1, 2, 6]);
  });

  test("does nothing on the second call", async () => {
    const engine = engineWithThreeNotes();
    await engine.close();
    engine.advance(1);
    await engine.close();
    expect(engine.closed).toBe(true);
    expect(releases(engine)).toEqual([1, 2, 6]);
  });

  test("makes play throw EngineClosedError and record nothing", async () => {
    const engine = createFakeEngine();
    await engine.close();
    expect(() => engine.play(makePatch(), NOTE)).toThrow(EngineClosedError);
    expect(engine.notes).toHaveLength(0);
  });

  test("makes resume reject with EngineClosedError, not throw", async () => {
    const engine = createFakeEngine();
    await engine.close();
    const result = engine.resume();
    // The assertion is awaited through a catch, so a synchronous throw fails above.
    expect(await result.catch((error: unknown) => error)).toBeInstanceOf(EngineClosedError);
  });
});

describe("release times that are not simple", () => {
  test("a release time in the past means now", () => {
    const engine = createFakeEngine();
    const handle = engine.play(makePatch(), NOTE);
    engine.advance(3);
    handle.release(1);
    expect(releases(engine)).toEqual([3]);
  });

  test("stopAll cuts a note whose release is still in the future", () => {
    const engine = createFakeEngine();
    engine.play(makePatch(), NOTE).release(10);
    engine.advance(1);
    engine.stopAll();
    expect(releases(engine)).toEqual([1]);
  });
});
