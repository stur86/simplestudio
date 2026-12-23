// Tests how a name that is not in use is found for a new instrument.
import { describe, expect, test } from "bun:test";
import { uniqueName } from "../../src/song/instrumentNames.ts";

describe("uniqueName", () => {
  const cases: [name: string, wanted: string, used: string[], result: string][] = [
    ["keeps a name if no names are in use", "Piano", [], "Piano"],
    ["keeps a name if only its numbered forms are in use", "Piano", ["Piano 2"], "Piano"],
    ["sees names with different capitals as different", "piano", ["Piano", "PIANO"], "piano"],
    ["adds 2 to a used name", "Piano", ["Flute", "Piano"], "Piano 2"],
    ["adds 3 if 2 is used too", "Piano", ["Piano 2", "Piano"], "Piano 3"],
    ["uses the first free number", "Piano", ["Piano", "Piano 2", "Piano 4"], "Piano 3"],
    ["counts past 9", "P", ["P", ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `P ${n}`)], "P 10"],
    ["adds a number to a used name that ends with one", "Piano 2", ["Piano 2"], "Piano 2 2"],
    ["changes an empty text to Instrument", "", [], "Instrument"],
    ["adds a number to Instrument if it is used", "", ["Instrument"], "Instrument 2"],
    ["sees a text of only spaces as empty", "   ", [], "Instrument"],
    ["removes spaces at the ends but not in the middle", "  Grand Piano ", [], "Grand Piano"],
    ["removes the spaces before it compares", " Piano ", ["Piano"], "Piano 2"],
  ];
  for (const [name, wanted, used, result] of cases) {
    test(name, () => expect(uniqueName(wanted, used)).toBe(result));
  }
});
