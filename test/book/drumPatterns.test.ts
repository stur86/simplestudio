// Tests the drum ideas, and the copies of bars.
import { describe, expect, test } from "bun:test";
import {
  DRUM_IDEAS,
  hasOwnHits,
  ideaCommands,
  repeatBarsCommands,
  writeHits,
} from "../../src/book/drumPatterns.ts";
import { createReaderSong, startPart } from "../../src/book/parts.ts";
import { applyCommand } from "../../src/song/commands.ts";
import type { SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { flattenSong } from "../../src/song/query.ts";
import { expectValidSong } from "../song/songRules.ts";

let count = 0;
const newId = () => `n${++count}`;
const run = (song: Song, commands: SongCommand[]) => commands.reduce(applyCommand, song);
const starts = (song: Song) => flattenSong(song).map(({ start }) => start);

/** A song of the reader with an empty drum line. */
function drumSong(beatsPerBar: 2 | 3 | 4 = 4): Song {
  const song = run(createReaderSong(), [{ type: "setBeatsPerBar", beatsPerBar }]);
  return run(song, startPart(song, "drums", newId));
}

describe("ideas", () => {
  test("there are ideas for 2, 3 and 4 beats, and each pattern fills its bar", () => {
    expect(new Set(DRUM_IDEAS.map(({ beatsPerBar }) => beatsPerBar))).toEqual(new Set([2, 3, 4]));
    for (const { pattern, beatsPerBar } of DRUM_IDEAS) {
      for (const steps of Object.values(pattern)) expect(steps).toMatch(/^[x.]+$/);
      for (const steps of Object.values(pattern)) expect(steps).toHaveLength(2 * beatsPerBar);
    }
  });

  test("each idea makes a valid song, and replaces the one before", () => {
    for (const idea of DRUM_IDEAS) {
      const once = run(drumSong(idea.beatsPerBar), []);
      const song = run(once, ideaCommands(once, "drums", idea, newId));
      expectValidSong(song);
      const again = run(song, ideaCommands(song, "drums", idea, newId));
      expect(starts(again)).toEqual(starts(song));
    }
  });

  test("an idea without a change is not the work of the reader", () => {
    const empty = drumSong();
    expect(hasOwnHits(empty, "drums")).toBe(false);
    const song = run(empty, ideaCommands(empty, "drums", DRUM_IDEAS[0]!, newId));
    expect(hasOwnHits(song, "drums")).toBe(false);
    const changed = run(song, [writeHits("drums", [{ row: 3, start: 6 }], newId)]);
    expect(hasOwnHits(changed, "drums")).toBe(true);
  });
});

describe("copies of bars", () => {
  test("go to all other bars, also before the source, and replace what is there", () => {
    const hits = [{ row: 0, start: 2 * 96 + 12 }, { row: 1, start: 5 * 96 }];
    const song = run(drumSong(), [writeHits("drums", hits, newId)]);
    const copied = run(song, repeatBarsCommands(song, "drums", { from: 2, to: 4 }, newId));
    expectValidSong(copied);
    expect(starts(copied)).toEqual([0, 2, 4, 6].map((bar) => bar * 96 + 12));
  });

  test("stop at the end of a song with an odd number of bars", () => {
    const song = run(drumSong(), [
      { type: "setBars", bars: 3 },
      writeHits("drums", [{ row: 0, start: 0 }, { row: 0, start: 96 }], newId),
    ]);
    const copied = run(song, repeatBarsCommands(song, "drums", { from: 0, to: 2 }, newId));
    expect(starts(copied)).toEqual([0, 96, 192]);
  });
});
