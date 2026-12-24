// Tests the form of the reader's song.
import { describe, expect, test } from "bun:test";
import { repeatBarsCommands } from "../../src/book/drumPatterns.ts";
import { createBookExample } from "../../src/book/exampleSong.ts";
import { PARTS } from "../../src/book/parts.ts";
import {
  addSection,
  backToLoop,
  FORMS,
  formCommands,
  isSameIn,
  orderOf,
  removePart,
  setOrder,
  setPlaysIn,
} from "../../src/book/sections.ts";
import { regionAt } from "../../src/book/writing.ts";
import { applyCommand } from "../../src/song/commands.ts";
import type { SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { flattenSong } from "../../src/song/query.ts";
import { expectValidSong } from "../song/songRules.ts";

let count = 0;
const newId = () => `n${++count}`;
const run = (song: Song, commands: SongCommand[]) => commands.reduce(applyCommand, song);
const withForm = (form: string) => {
  const song = createBookExample();
  return run(song, formCommands(song, form, newId));
};
const formOf = (song: Song) =>
  orderOf(song)
    .map((id) => song.sections.find((section) => section.id === id)!.name)
    .join("");
const starts = (song: Song, trackId: string) =>
  flattenSong(song).filter((note) => note.trackId === trackId).map(({ start, pitch }) => `${start}/${pitch}`);

test("each form is a valid song that plays the loop in each place", () => {
  const loop = createBookExample();
  for (const { form } of FORMS) {
    const song = withForm(form);
    expectValidSong(song);
    expect(formOf(song)).toBe(form);
    expect(song.bars).toBe(8 * form.length);
    expect(flattenSong(song)).toHaveLength(flattenSong(loop).length * form.length);
    expect(song.tracks.every(({ notes }) => notes.length === 0)).toBe(true);
  }
});

test("a form can change into another one, and the sections stay", () => {
  const song = withForm("AABA");
  const [a, b] = song.sections.map(({ id }) => id);
  const other = run(song, formCommands(song, "ABA", newId));
  expectValidSong(other);
  expect(orderOf(other)).toEqual([a!, b!, a!]);
  const three = run(other, addSection(other, b!, newId));
  expect(formOf(three)).toBe("ABAC");
  const reversed = run(three, setOrder(three, orderOf(three).toReversed(), newId));
  expectValidSong(reversed);
  expect(formOf(reversed)).toBe("CABA");
});

test("the first section goes back to the loop from before", () => {
  const loop = createBookExample();
  const song = run(loop, formCommands(loop, "AABA", newId));
  const again = run(song, backToLoop(song));
  expectValidSong(again);
  expect(again).toMatchObject({ bars: 8, sections: [], placements: [] });
  for (const { id } of PARTS) expect(starts(again, id)).toEqual(starts(loop, id));
});

describe("one section", () => {
  test("loses a part and gets it back, without an effect on the others", () => {
    const song = withForm("AABA");
    const [a, b] = song.sections.map(({ id }) => id) as [string, string];
    const without = run(song, setPlaysIn(song, b, "drums", false, newId));
    expect(isSameIn(without, a, b, "drums")).toBe(false);
    expect(starts(without, "drums").length).toBe((starts(song, "drums").length * 3) / 4);
    const again = run(without, setPlaysIn(without, b, "drums", true, newId));
    expectValidSong(again);
    expect(starts(again, "drums")).toEqual(starts(song, "drums"));
  });

  test("bars go only to the same section, and not two times into linked copies", () => {
    const song = withForm("AABA");
    expect(regionAt(song, 17)).toEqual({ from: 16, to: 24 });
    const copied = run(song, repeatBarsCommands(song, "drums", { from: 8, to: 10 }, newId));
    expectValidSong(copied);
    const places = starts(copied, "drums");
    expect(new Set(places).size).toBe(places.length);
    const [a, b] = copied.sections;
    expect(b!.parts).toEqual(song.sections[1]!.parts);
    expect(a!.parts[0]!.notes).toHaveLength(4 * a!.parts[0]!.notes.filter(({ start }) => start < 192).length);
  });

  test("a removed part keeps its track, so that it can start again in all sections", () => {
    const song = withForm("AABA");
    const without = run(song, removePart(song, "drums"));
    expectValidSong(without);
    expect(starts(without, "drums")).toEqual([]);
    expect(without.tracks.map(({ id }) => id)).toContain("drums");
  });
});
