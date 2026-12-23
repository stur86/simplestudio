// Tests for the catalogue. The exact lists also prove unique ids, the order and
// adjacency of presets, and that no category is empty.
import { describe, expect, test } from "bun:test";
import { planVoice } from "../../src/engine/voicePlan.ts";
import { CATEGORIES, getPreset, PRESETS } from "../../src/instruments/catalogue.ts";
import {
  CONTROL_LIMITS,
  InstrumentError,
  type AnalogSound,
  type CategoryId,
  type FmSound,
  type NumericControl,
  type PluckSound,
  type Preset,
} from "../../src/instruments/model.ts";

const EXPECTED: [CategoryId, string, string[]][] = [
  ["chiptune", "Chiptune", ["8-bit Square", "8-bit Pulse", "Thin Pulse", "8-bit Triangle", "8-bit Saw", "Chip Pluck"]],
  ["keys", "Keys", ["Electric Piano", "Bright Electric Piano", "Soft Keys", "Clavinet", "Harpsichord", "Toy Piano"]],
  ["organ", "Organ", ["Drawbar Organ", "Church Organ", "Reed Organ"]],
  ["plucked", "Plucked strings", ["Nylon Guitar", "Steel Guitar", "Harp", "Koto", "Banjo"]],
  ["mallets", "Mallets & bells", ["Music Box", "Vibraphone", "Marimba", "Glockenspiel", "Tubular Bells"]],
  ["bass", "Bass", ["Round Bass", "Sub Bass", "Synth Bass", "Plucked Bass", "FM Bass"]],
  ["strings", "Strings & pads", ["String Section", "Slow Strings", "Warm Pad", "Glass Pad", "Choir Pad"]],
  ["winds", "Winds & brass", ["Flute", "Clarinet", "Brass Section", "Soft Horn"]],
  ["leads", "Synth leads", ["Saw Lead", "Soft Lead", "Detuned Lead"]],
  ["drums", "Drums", ["Kick", "Snare", "Closed Hat", "Open Hat", "Tom", "Cymbal"]],
];

/** The id rule of the contract. */
const idOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

type Rule = [label: string, ok: boolean, value: unknown];

/** Name the rules that are broken, for example "level: 2". */
const broken = (rules: Rule[]) =>
  rules.filter(([, ok]) => !ok).map(([label, , value]) => `${label}: ${value}`);

/** Check all presets and show each fault with its preset. An empty catalogue fails. */
function expectNoFaults(faultsOf: (preset: Preset) => string[]): void {
  expect(PRESETS).not.toBeEmpty();
  expect(PRESETS.flatMap((preset) => faultsOf(preset).map((fault) => `${preset.id}: ${fault}`))).toEqual([]);
}

const within = (value: number, min: number, max: number) => value >= min && value <= max;
const positive = (value: number) => Number.isFinite(value) && value > 0;

function analogFaults({ oscillators, noise = 0, filter, pitchDrop }: AnalogSound): string[] {
  return broken([
    ["no oscillator and no noise", oscillators.length > 0 || noise > 0, noise],
    ["noise", within(noise, 0, 1), noise],
    ...oscillators.flatMap(({ width = 0.5, semitones = 0, cents = 0, level }): Rule[] => [
      ["width", within(width, 0.05, 0.95), width],
      ["semitones", Number.isFinite(semitones), semitones],
      ["cents", Number.isFinite(cents), cents],
      ["level", within(level, 0, 1), level],
    ]),
    ...(filter
      ? ([
          ["cutoff", positive(filter.cutoff), filter.cutoff],
          ["keyTrack", within(filter.keyTrack, 0, 1), filter.keyTrack],
          ["q", within(filter.q, 0.1, 20), filter.q],
          ["envOctaves", Number.isFinite(filter.envOctaves ?? 0), filter.envOctaves],
          ["envDecay", positive(filter.envDecay ?? 0.2), filter.envDecay],
        ] satisfies Rule[])
      : []),
    ...(pitchDrop
      ? ([
          ["pitchDrop semitones", Number.isFinite(pitchDrop.semitones), pitchDrop.semitones],
          ["pitchDrop time", positive(pitchDrop.time), pitchDrop.time],
        ] satisfies Rule[])
      : []),
  ]);
}

function fmFaults({ pairs }: FmSound): string[] {
  return broken([
    ["pairs", pairs.length > 0, pairs.length],
    ...pairs.flatMap((pair): Rule[] => [
      ["carrier", positive(pair.carrier), pair.carrier],
      ["modulator", positive(pair.modulator), pair.modulator],
      ["index", within(pair.index, 0, Number.MAX_VALUE), pair.index],
      ["indexDecay", positive(pair.indexDecay), pair.indexDecay],
      ["indexSustain", within(pair.indexSustain, 0, 1), pair.indexSustain],
      ["level", within(pair.level, 0, 1), pair.level],
    ]),
  ]);
}

function pluckFaults({ ring, tone }: PluckSound): string[] {
  return broken([
    ["ring", positive(ring), ring],
    ["tone", within(tone, 0, 1), tone],
  ]);
}

/** Paths of all numbers in `value` that are not finite, for example "source.filter.cutoff". */
function notFinite(value: unknown, path: string): string[] {
  if (typeof value === "number") return Number.isFinite(value) ? [] : [`${path} = ${value}`];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) => notFinite(item, `${path}.${key}`));
}

describe("CATEGORIES", () => {
  test("has the exact ids and names in order", () => {
    expect(CATEGORIES.map(({ id, name }) => [id, name])).toEqual(EXPECTED.map(([id, name]) => [id, name]));
  });

  test("gives each category its own valid colour", () => {
    // One notation for all, so that "#FFF" and "white" count as the same colour.
    const colors = CATEGORIES.map(({ color }) => Bun.color(color, "hex"));
    expect(colors).toHaveLength(EXPECTED.length);
    expect(colors).not.toContain(null);
    expect(new Set(colors).size).toBe(colors.length);
  });
});

describe("PRESETS", () => {
  test("has the exact 48 names in order, each in its category", () => {
    const expected = EXPECTED.flatMap(([category, , names]) => names.map((name) => [category, name]));
    expect(expected).toHaveLength(48);
    expect(PRESETS.map(({ category, name }) => [category, name])).toEqual(expected);
  });

  test("makes each id from the name", () => {
    expect(PRESETS.map(({ id }) => id)).toEqual(EXPECTED.flatMap(([, , names]) => names.map(idOf)));
  });

  test("has numeric controls within CONTROL_LIMITS", () => {
    const limits = Object.entries(CONTROL_LIMITS) as [NumericControl, { min: number; max: number }][];
    expectNoFaults(({ controls }) =>
      broken(limits.map(([key, { min, max }]) => [key, within(controls[key], min, max), controls[key]])),
    );
  });

  test("has a trim from -24 to 12 dB", () => {
    expectNoFaults(({ trimDb }) => broken([["trimDb", within(trimDb, -24, 12), trimDb]]));
  });

  test("has a valid MIDI number as audition pitch", () => {
    expectNoFaults(({ auditionPitch: pitch }) =>
      broken([["auditionPitch", Number.isInteger(pitch) && within(pitch, 0, 127), pitch]]),
    );
  });

  test("has keywords in lower case", () => {
    expectNoFaults(({ keywords }) => broken(keywords.map((word) => ["keyword", word === word.toLowerCase(), word])));
  });

  test("has valid sound data, with at least one source in each sound", () => {
    expectNoFaults(({ sound }) => {
      switch (sound.type) {
        case "analog":
          return analogFaults(sound);
        case "fm":
          return fmFaults(sound);
        case "pluck":
          return pluckFaults(sound);
      }
    });
  });

  test.each([0, 60, 127])("gives a voice plan of finite numbers at pitch %d", (pitch) => {
    expectNoFaults((preset) => notFinite(planVoice(preset, { pitch, velocity: 0.8 }), "plan"));
  });
});

describe("getPreset", () => {
  test("finds each preset by its id", () => {
    expectNoFaults((preset) => broken([["wrong preset", getPreset(preset.id) === preset, preset.name]]));
  });

  test("finds a preset by a literal id", () => {
    expect(getPreset("8-bit-square").name).toBe("8-bit Square");
  });

  test.each(["no-such-preset", "", "8-bit Square", "constructor"])("rejects the unknown id %p", (id) => {
    let error: unknown;
    try {
      getPreset(id);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(InstrumentError);
    expect(error).toMatchObject({ code: "unknown-preset", message: expect.stringMatching(/\S/) });
  });
});
