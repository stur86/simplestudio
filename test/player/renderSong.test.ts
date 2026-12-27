// Tests the schedule of an export, and the WAV file. A browser check makes the real sound.
import { describe, expect, test } from "bun:test";
import { blendLoopEnd, loopedNotes, timedNotes } from "../../src/player/renderSong.ts";
import { encodeWav } from "../../src/player/wav.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { trackWith } from "../song/build.ts";

const note = (id: string, pitch: number, start: number, length = 24) => ({ id, pitch, start, length, velocity: 0.5 });

/** 4 bars of 2 seconds: "lead" in bars 0 and 2, and a drum track that plays pitch 40 in bar 1. */
const SONG = (
  [
    ...trackWith("lead", "electric-piano"),
    { type: "addDrumTrack", trackId: "drums", rows: [{ instrumentId: "lead", pitch: 40 }] },
    { type: "addNotes", trackId: "lead", notes: [note("a", 60, 0), note("b", 62, 192, 192)] },
    { type: "addNotes", trackId: "drums", notes: [note("c", 0, 96)] },
  ] satisfies SongCommand[]
).reduce<Song>(applyCommand, createSong({ bars: 4, tempo: 120 }));

/** List the pitch, the start and the release of each note. */
const times = (song: Song, from: number, to: number) =>
  timedNotes(song, { from, to }, 1).map(({ note, start, release }) => [note.pitch, start, release]);

describe("timedNotes", () => {
  test("gives all notes with their times", () => {
    expect(times(SONG, 0, 4)).toEqual([
      [60, 1, 1.5],
      [40, 3, 3.5],
      [62, 5, 9],
    ]);
  });

  test("a part begins at its first bar, and its notes end with it", () => {
    expect(times(SONG, 1, 3)).toEqual([
      [40, 1, 1.5],
      [62, 3, 5],
    ]);
  });

  test("a muted track has no notes", () => {
    const muted = applyCommand(SONG, { type: "setMix", trackId: "lead", muted: true });
    expect(times(muted, 0, 4)).toEqual([[40, 3, 3.5]]);
    expect(times(muted, 2, 4)).toEqual([]);
  });
});

describe("loopedNotes", () => {
  /** The song with a release time for its only instrument. */
  const withRelease = (release: number): Song => ({
    ...SONG,
    instruments: SONG.instruments.map((item) => ({ ...item, controls: { ...item.controls, release } })),
  });
  const starts = (song: Song, from: number, to: number) =>
    loopedNotes(song, { from, to }).map(({ note, start }) => [note.pitch, start]);

  test("starts with the notes of the pass before that can still be heard", () => {
    // Bar 3 is empty, so with a short release nothing remains from bar 2 after 2 seconds.
    expect(starts(withRelease(0.1), 0, 3)).toEqual([[62, -2], [60, 0], [40, 2], [62, 4]]);
    expect(starts(withRelease(0.1), 1, 2)).toEqual([[40, 0]]);
  });

  test("a long release can go through more than one pass", () => {
    // Released 0.5 s after its start, and silent 4 s after that. One pass is 2 s.
    expect(starts(withRelease(2), 1, 2)).toEqual([[40, -4], [40, -2], [40, 0]]);
  });

  test("bars without notes give nothing", () => {
    expect(starts(withRelease(2), 3, 4)).toEqual([]);
  });
});

test("the end of a loop becomes the sound before its start", () => {
  const samples = new Float32Array(10_000).fill(0.5);
  samples.fill(-0.25, 0, 2000);
  blendLoopEnd(samples, 2000);
  expect(samples.at(-1)).toBeCloseTo(-0.25);
  expect(samples[10_000 - 441]).toBeCloseTo(0.125, 2);
  expect(samples[10_000 - 900]).toBe(0.5);
  expect(samples[2000]).toBe(0.5);
});

describe("encodeWav", () => {
  test("writes a header and 16-bit samples, cut to the largest value", () => {
    const file = encodeWav({ samples: new Float32Array([0, 0.5, -1, 3]), sampleRate: 44100 });
    const view = new DataView(file);
    const text = (offset: number) => new TextDecoder().decode(file.slice(offset, offset + 4));
    expect([text(0), text(8), text(12), text(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(file.byteLength).toBe(44 + 8);
    expect(view.getUint32(4, true)).toBe(44);
    expect([view.getUint16(22, true), view.getUint32(24, true), view.getUint32(28, true)]).toEqual([1, 44100, 88200]);
    expect(view.getUint32(40, true)).toBe(8);
    expect([0, 1, 2, 3].map((i) => view.getInt16(44 + 2 * i, true))).toEqual([0, 16384, -32767, 32767]);
  });
});
