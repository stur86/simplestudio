// Tests the schedule of an export, and the WAV file. A browser check makes the real sound.
import { describe, expect, test } from "bun:test";
import { addSound, groupNotes } from "../../src/player/noteSounds.ts";
import { blendEnd, endOfLoop, timedNotes } from "../../src/player/renderSong.ts";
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

describe("groupNotes", () => {
  /** The notes at the start of each bar, on a track with this instrument. */
  const groupsOf = (presetId: string, notes: ReturnType<typeof note>[], ...more: SongCommand[]) => {
    const commands: SongCommand[] = [...trackWith("t", presetId), { type: "addNotes", trackId: "t", notes }, ...more];
    // At this tempo, a beat is not a whole number of samples.
    const song = commands.reduce<Song>(applyCommand, createSong({ bars: 12, tempo: 113 }));
    return groupNotes(timedNotes(song, { from: 0, to: 12 }, 0), 44100);
  };
  const repeated = (count: number) => Array.from({ length: count }, (_, bar) => note(`n${bar}`, 60, bar * 96));

  test("equal notes are one note with many places", () => {
    const groups = groupsOf("electric-piano", repeated(12));
    expect(groups).toHaveLength(1);
    expect(groups[0]!.places).toHaveLength(12);
    expect(groups[0]!.places[1]!.frame).toBe(Math.round((4 * 60 * 44100) / 113));
  });

  test("another pitch, length or velocity is another note", () => {
    const other = { ...note("d", 60, 288), velocity: 0.6 };
    expect(groupsOf("electric-piano", [note("a", 60, 0), note("b", 61, 96), note("c", 60, 192, 12), other])).toHaveLength(4);
  });

  test("tracks with the same instrument and other volumes share a note", () => {
    const groups = groupsOf(
      "electric-piano",
      repeated(1),
      { type: "addTrack", trackId: "u", instrumentId: "t" },
      { type: "addNotes", trackId: "u", notes: [note("u1", 60, 0)] },
      { type: "setMix", trackId: "t", volume: 0.8 },
      { type: "setMix", trackId: "u", volume: 0.4 },
    );
    expect(groups).toHaveLength(1);
    const [first, second] = groups[0]!.places;
    expect(first!.gain / second!.gain).toBeCloseTo(2);
  });

  test("a sound with noise has a few versions, which take turns", () => {
    const groups = groupsOf("snare", repeated(12));
    expect(groups.map(({ places }) => places.length)).toEqual([3, 3, 3, 3]);
  });
});

describe("addSound", () => {
  const sound = new Float32Array([1, 2, 3, 4, 5]);
  const mixed = (length: number, isLoop: boolean, frame: number) => {
    const samples = new Float32Array(length).fill(10);
    addSound({ samples, isLoop }, sound, { frame, gain: 2 });
    return [...samples];
  };

  test("adds to what is there, and leaves out what passes the end", () => {
    expect(mixed(7, false, 1)).toEqual([10, 12, 14, 16, 18, 20, 10]);
    expect(mixed(4, false, 2)).toEqual([10, 10, 12, 14]);
  });

  test("in a loop, the rest goes to the start, also more than once", () => {
    expect(mixed(4, true, 2)).toEqual([16, 18, 10 + 2 + 10, 14]);
    expect(mixed(2, true, 1)).toEqual([10 + 4 + 8, 10 + 2 + 6 + 10]);
  });
});

test("the sound before a loop is its end, also for a very short loop", () => {
  const loop = new Float32Array([1, 2, 3]);
  expect([...endOfLoop(loop, 2)]).toEqual([2, 3]);
  expect([...endOfLoop(loop, 7)]).toEqual([3, 1, 2, 3, 1, 2, 3]);
});

test("the end of a sound becomes the sound before the loop", () => {
  const samples = new Float32Array(1000).fill(0.5);
  blendEnd(samples, new Float32Array(100).fill(-0.25));
  expect(samples.at(-1)).toBeCloseTo(-0.25);
  expect(samples[949]).toBeCloseTo(0.125);
  expect(samples[899]).toBe(0.5);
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
