// Tests groupPresets: the presets to show for a query and a list of allowed ids.
import { describe, expect, test } from "bun:test";
import { CATEGORIES, PRESETS } from "../../src/instruments/catalogue.ts";
import { groupPresets } from "../../src/instruments/search.ts";

/** The result as [category id, preset ids] pairs, in the order returned. */
function idsOf(query?: string, allowed?: readonly string[]): [string, string[]][] {
  return groupPresets(query, allowed).map(({ category, presets }) => [
    category.id,
    presets.map((preset) => preset.id),
  ]);
}

/** The full catalogue in the same form as `idsOf`. */
const ALL: [string, string[]][] = CATEGORIES.map(({ id }) => [
  id,
  PRESETS.filter((preset) => preset.category === id).map((preset) => preset.id),
]);

describe("groupPresets without limits", () => {
  test("no arguments list all 48 presets in catalogue order", () => {
    const groups = groupPresets();
    expect(groups.map((group) => group.category)).toEqual([...CATEGORIES]);
    expect(groups.flatMap((group) => group.presets)).toEqual([...PRESETS]);
    expect(groups.flatMap((group) => group.presets)).toHaveLength(48);
  });

  test.each(["", " \t\n "])("the blank query %j lists all presets", (query) => {
    expect(idsOf(query)).toEqual(ALL);
  });
});

describe("groupPresets with a query", () => {
  test("upper and lower case are equal", () => {
    const pianos: [string, string[]][] = [
      ["keys", ["electric-piano", "bright-electric-piano", "soft-keys", "toy-piano"]],
    ];
    expect(idsOf("PIANO")).toEqual(pianos);
    expect(idsOf("piano")).toEqual(pianos);
  });

  test("a word that is only in a name finds the preset", () => {
    expect(idsOf("nylon")).toEqual([["plucked", ["nylon-guitar"]]]);
  });

  test("a category name lists all its presets", () => {
    expect(idsOf("Mallets")).toEqual([
      ["mallets", ["music-box", "vibraphone", "marimba", "glockenspiel", "tubular-bells"]],
    ]);
  });

  test("a keyword finds presets in many categories, in catalogue order", () => {
    expect(idsOf("jazz")).toEqual([
      ["keys", ["electric-piano"]],
      ["organ", ["drawbar-organ"]],
      ["mallets", ["vibraphone"]],
      ["winds", ["clarinet"]],
    ]);
  });

  test("a word matches in the middle of a name or a keyword", () => {
    // "Vibraphone" is a name, "xylophone" is a keyword of Marimba.
    expect(idsOf("phon")).toEqual([["mallets", ["vibraphone", "marimba"]]]);
  });

  test("the words can be in different fields, in any order", () => {
    // Keyword "whistle", category "Synth leads", name "Soft Lead".
    expect(idsOf("whistle leads soft")).toEqual([["leads", ["soft-lead"]]]);
  });

  test("words are split at each run of white space", () => {
    expect(idsOf("  soft \t\n horn ")).toEqual([["winds", ["soft-horn"]]]);
  });

  test("a preset that matches only some of the words is absent", () => {
    expect(idsOf("flute piano")).toEqual([]);
  });

  test("a word cannot continue from one field into the next", () => {
    expect(idsOf("kickdrum")).toEqual([]);
    expect(idsOf("kickdrums")).toEqual([]);
  });

  test.each(["zzz", ".*"])("the query %j, which is in no field, gives an empty list", (query) => {
    expect(idsOf(query)).toEqual([]);
  });
});

describe("groupPresets with allowed ids", () => {
  test("only allowed presets are listed, in catalogue order and not in allowed order", () => {
    expect(idsOf("", ["tom", "harp", "kick", "electric-piano"])).toEqual([
      ["keys", ["electric-piano"]],
      ["plucked", ["harp"]],
      ["drums", ["kick", "tom"]],
    ]);
  });

  test("a preset must be allowed and also match the query", () => {
    expect(idsOf("piano", ["toy-piano", "kick", "electric-piano"])).toEqual([
      ["keys", ["electric-piano", "toy-piano"]],
    ]);
  });

  test("an empty allowed list gives an empty list", () => {
    expect(idsOf("", [])).toEqual([]);
    expect(idsOf("piano", [])).toEqual([]);
  });

  test("unknown ids are ignored", () => {
    expect(idsOf("", ["no-such-preset", "kick"])).toEqual([["drums", ["kick"]]]);
    expect(idsOf("", ["no-such-preset"])).toEqual([]);
  });
});

describe("groupPresets and shared data", () => {
  test("a frozen allowed list is accepted", () => {
    expect(idsOf("", Object.freeze(["tom", "kick"]))).toEqual([["drums", ["kick", "tom"]]]);
  });

  test("a change to a returned list does not change the next result", () => {
    const groups = groupPresets();
    for (const group of groups) group.presets.length = 0;
    groups.length = 0;
    expect(idsOf()).toEqual(ALL);
  });
});
