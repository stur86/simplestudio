// Tests the change of the beats in a song that has notes, and the songs of the examples.
import { describe, expect, test } from "bun:test";
import { BEATS_CHOICES, changeBeats, createCountSong } from "../../src/book/beats.ts";
import { createBookExample } from "../../src/book/exampleSong.ts";
import { PARTS } from "../../src/book/parts.ts";
import { applyCommand } from "../../src/song/commands.ts";
import { barTicks } from "../../src/song/query.ts";
import { expectValidSong } from "../song/songRules.ts";

let count = 0;
const newId = () => `n${++count}`;

describe("the example songs", () => {
  test("are valid, and the example has notes on each part", () => {
    for (const beats of BEATS_CHOICES) expectValidSong(createCountSong(beats, 100));
    const song = createBookExample();
    expectValidSong(song);
    expect(song.tracks.map(({ id }) => id)).toEqual(PARTS.map(({ id }) => id));
    for (const { notes } of song.tracks) expect(notes.length).toBeGreaterThan(0);
  });
});

describe("a change of the beats", () => {
  const song = createBookExample();
  const places = (bars: typeof song, trackId: string) =>
    bars.tracks
      .find(({ id }) => id === trackId)!
      .notes.map(({ start }) => [Math.floor(start / barTicks(bars)), start % barTicks(bars)]);

  test("keeps each note in its bar, and counts the lost ones", () => {
    const { commands, lostNotes } = changeBeats(song, 3, newId);
    const changed = commands.reduce(applyCommand, song);
    expectValidSong(changed);
    for (const { id } of PARTS) {
      expect(places(changed, id)).toEqual(places(song, id).filter(([, offset]) => offset! < 72));
    }
    const total = (all: typeof song) => all.tracks.reduce((sum, { notes }) => sum + notes.length, 0);
    expect(total(song) - total(changed)).toBe(lostNotes);
  });

  test("to longer bars loses nothing", () => {
    const short = changeBeats(song, 3, newId).commands.reduce(applyCommand, song);
    const { commands, lostNotes } = changeBeats(short, 4, newId);
    expect(lostNotes).toBe(0);
    expectValidSong(commands.reduce(applyCommand, short));
  });
});
