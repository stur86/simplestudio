// Tests for the instrument operations. Arguments are deep-frozen, so a function that changes one fails.
import { describe, expect, test } from "bun:test";
import { getPreset, PRESETS } from "../../src/instruments/catalogue.ts";
import {
  changeControls,
  changePreset,
  createInstrument,
  isCustomised,
  parseInstrument,
  resetControls,
  resolvePatch,
  serialiseInstrument,
} from "../../src/instruments/instrument.ts";
import {
  ARPEGGIOS,
  CONTROL_LIMITS,
  InstrumentError,
  type ArpeggioName,
  type Controls,
  type Instrument,
  type InstrumentErrorCode,
  type NumericControl,
} from "../../src/instruments/model.ts";

const PRESET = getPreset("electric-piano");
const OTHER = getPreset("8-bit-square");
const NUMERIC = Object.keys(CONTROL_LIMITS) as NumericControl[];
const CONTROLS = Object.keys(PRESET.controls) as (keyof Controls)[];

/** Permitted controls that all differ from those of both presets. */
const CUSTOM: Controls = {
  attack: 1.23,
  decay: 2.34,
  sustain: 0.456,
  release: 3.21,
  brightness: -0.765,
  vibratoDepth: 1.11,
  vibratoRate: 9.87,
  vibratoDelay: 2.22,
  arpeggio: "sus4",
  arpeggioRate: 33,
};

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/** A frozen instrument as made from PRESET, with some fields replaced. */
const makeInstrument = (fields: Partial<Instrument> = {}): Instrument =>
  deepFreeze(
    structuredClone({
      id: "one",
      presetId: PRESET.id,
      name: PRESET.name,
      controls: PRESET.controls,
      ...fields,
    }),
  );

const customised = () => makeInstrument({ name: "My sound", controls: CUSTOM });
const orphan = () => makeInstrument({ presetId: "no-such-preset" });

/** Check that the action raises an InstrumentError with this code. */
function expectCode(code: InstrumentErrorCode, action: () => unknown): void {
  let error: unknown;
  try {
    action();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(InstrumentError);
  expect((error as InstrumentError).code).toBe(code);
}

/** Change the controls of a result, then check that the preset is the same as before. */
function expectSeparateFromPreset(make: () => Instrument): void {
  const before = structuredClone(PRESET.controls);
  const { controls } = make();
  try {
    controls.attack = CUSTOM.attack;
    expect(PRESET.controls).toEqual(before);
  } finally {
    // Other tests share the catalogue.
    Object.assign(PRESET.controls, before);
  }
}

test("the custom controls differ from both presets", () => {
  // Guards the fixture. The call makes sure that this unit exists.
  expect(isCustomised(customised())).toBe(true);
  for (const key of CONTROLS) {
    expect(CUSTOM[key]).not.toBe(PRESET.controls[key]);
    expect(CUSTOM[key]).not.toBe(OTHER.controls[key]);
  }
});

describe("createInstrument", () => {
  test("takes the name and the controls from the preset", () => {
    expect(createInstrument("one", PRESET.id)).toStrictEqual({
      id: "one",
      presetId: PRESET.id,
      name: PRESET.name,
      controls: PRESET.controls,
    });
  });

  test("gives controls that are separate from the preset", () => {
    expectSeparateFromPreset(() => createInstrument("one", PRESET.id));
  });

  test("rejects an empty id", () => {
    expectCode("invalid-data", () => createInstrument("", PRESET.id));
  });

  test("rejects an unknown preset", () => {
    expectCode("unknown-preset", () => createInstrument("one", "no-such-preset"));
  });
});

describe("changePreset", () => {
  test("keeps the id, replaces the controls and updates an automatic name", () => {
    expect(changePreset(makeInstrument({ controls: CUSTOM }), OTHER.id)).toStrictEqual({
      id: "one",
      presetId: OTHER.id,
      name: OTHER.name,
      controls: OTHER.controls,
    });
  });

  test.each(["My sound", ""])("keeps the user name %p", (name) => {
    expect(changePreset(makeInstrument({ name }), OTHER.id).name).toBe(name);
  });

  test("resets the controls when the preset is the same", () => {
    expect(changePreset(customised(), PRESET.id)).toStrictEqual({
      id: "one",
      presetId: PRESET.id,
      name: "My sound",
      controls: PRESET.controls,
    });
  });

  test("gives controls that are separate from the preset", () => {
    expectSeparateFromPreset(() => changePreset(makeInstrument({ presetId: OTHER.id }), PRESET.id));
  });

  test("rejects an unknown preset", () => {
    expectCode("unknown-preset", () => changePreset(makeInstrument(), "no-such-preset"));
  });
});

describe("changeControls", () => {
  const change = (changes: object) =>
    changeControls(makeInstrument(), deepFreeze(changes) as Partial<Controls>);

  test("changes one control and keeps all else", () => {
    expect(change({ attack: 1.23 })).toStrictEqual({
      ...makeInstrument(),
      controls: { ...PRESET.controls, attack: 1.23 },
    });
  });

  test("changes several controls", () => {
    expect(change({ sustain: 0.456, arpeggio: "sus4", arpeggioRate: 33 }).controls).toStrictEqual({
      ...PRESET.controls,
      sustain: 0.456,
      arpeggio: "sus4",
      arpeggioRate: 33,
    });
  });

  test("gives an equal instrument for no changes", () => {
    expect(changeControls(customised(), deepFreeze({}))).toStrictEqual(customised());
  });

  test.each(NUMERIC)("accepts both ends of the range of %s", (key) => {
    const { min, max } = CONTROL_LIMITS[key];
    expect(change({ [key]: min }).controls[key]).toBe(min);
    expect(change({ [key]: max }).controls[key]).toBe(max);
  });

  test.each(NUMERIC)("rejects %s immediately outside its range", (key) => {
    const { min, max } = CONTROL_LIMITS[key];
    expectCode("invalid-data", () => change({ [key]: min - 1e-6 }));
    expectCode("invalid-data", () => change({ [key]: max + 1e-6 }));
  });

  test.each(Object.keys(ARPEGGIOS) as ArpeggioName[])("accepts the arpeggio %s", (arpeggio) => {
    expect(change({ arpeggio }).controls.arpeggio).toBe(arpeggio);
  });

  test.each<[string, object]>([
    ["an unknown key", { volume: 0.5 }],
    ["an unknown key that all objects inherit", { toString: 0.5 }],
    ["NaN", { attack: NaN }],
    ["infinity", { attack: Infinity }],
    ["a number as text", { attack: "1" }],
    ["null", { sustain: null }],
    ["undefined for a number", { attack: undefined }],
    ["undefined for the arpeggio", { arpeggio: undefined }],
    ["an unknown arpeggio", { arpeggio: "diminished" }],
    ["an arpeggio name that all objects inherit", { arpeggio: "toString" }],
    ["one bad value among good values", { decay: 1, attack: 99 }],
  ])("rejects %s", (_, changes) => {
    expectCode("invalid-data", () => change(changes));
  });
});

describe("resetControls", () => {
  test("restores the controls and keeps the id and the name", () => {
    expect(resetControls(customised())).toStrictEqual(makeInstrument({ name: "My sound" }));
  });

  test("gives controls that are separate from the preset", () => {
    expectSeparateFromPreset(() => resetControls(customised()));
  });

  test("rejects an unknown preset", () => {
    expectCode("unknown-preset", () => resetControls(orphan()));
  });
});

describe("isCustomised", () => {
  test("is false for a new instrument", () => {
    expect(isCustomised(makeInstrument())).toBe(false);
  });

  test.each(CONTROLS)("is true when only %s differs", (key) => {
    const controls = { ...PRESET.controls, [key]: CUSTOM[key] };
    expect(isCustomised(makeInstrument({ controls }))).toBe(true);
  });

  test("is true for a very small difference", () => {
    const controls = { ...PRESET.controls, decay: PRESET.controls.decay + 1e-9 };
    expect(isCustomised(makeInstrument({ controls }))).toBe(true);
  });

  test("is false when a control is changed back", () => {
    const changed = deepFreeze(changeControls(makeInstrument(), { attack: 1.23 }));
    const restored = deepFreeze(changeControls(changed, { attack: PRESET.controls.attack }));
    expect(isCustomised(restored)).toBe(false);
  });

  test("ignores the order of the controls", () => {
    const controls = Object.fromEntries(Object.entries(PRESET.controls).reverse()) as unknown as Controls;
    expect(isCustomised(makeInstrument({ controls }))).toBe(false);
  });

  test("ignores the name", () => {
    expect(isCustomised(makeInstrument({ name: "My sound" }))).toBe(false);
  });

  test("rejects an unknown preset", () => {
    expectCode("unknown-preset", () => isCustomised(orphan()));
  });
});

describe("resolvePatch", () => {
  test("joins the sound and trim of the preset with the controls of the instrument", () => {
    expect(resolvePatch(customised())).toStrictEqual({
      sound: PRESET.sound,
      trimDb: PRESET.trimDb,
      controls: CUSTOM,
    });
  });

  test("rejects an unknown preset", () => {
    expectCode("unknown-preset", () => resolvePatch(orphan()));
  });
});

describe("serialiseInstrument", () => {
  test("gives JSON with version 1 and all fields", () => {
    expect(JSON.parse(serialiseInstrument(customised()))).toStrictEqual({
      version: 1,
      id: "one",
      presetId: PRESET.id,
      name: "My sound",
      controls: CUSTOM,
    });
  });

  test.each(PRESETS.map(({ id }) => id))("parseInstrument restores an instrument of %s", (presetId) => {
    const { name, controls } = getPreset(presetId);
    const instrument = makeInstrument({ presetId, name, controls });
    expect(parseInstrument(serialiseInstrument(instrument))).toStrictEqual(instrument);
  });
});

describe("parseInstrument", () => {
  /** Saved text with some fields replaced. A field set to undefined is absent. */
  const saved = (fields: object = {}) => JSON.stringify({ version: 1, ...customised(), ...fields });

  test("reads the fields, without the version and extra fields", () => {
    expect(parseInstrument(saved({ colour: "red" }))).toStrictEqual(customised());
  });

  test("accepts an empty name", () => {
    expect(parseInstrument(saved({ name: "" })).name).toBe("");
  });

  test.each<[string, string]>([
    ["empty text", ""],
    ["text that is not JSON", "{ version: 1"],
    ["null", "null"],
    ["a number", "1"],
    ["a string", '"text"'],
    ["an array", "[]"],
    ["no version", saved({ version: undefined })],
    ["a different version", saved({ version: 2 })],
    ["a version that is text", saved({ version: "1" })],
    ["no id", saved({ id: undefined })],
    ["an empty id", saved({ id: "" })],
    ["an id that is not a string", saved({ id: 5 })],
    ["no name", saved({ name: undefined })],
    ["a name that is not a string", saved({ name: 5 })],
    ["no controls", saved({ controls: undefined })],
    ["controls that are null", saved({ controls: null })],
    ["controls that are not an object", saved({ controls: "text" })],
    ["an unknown control", saved({ controls: { ...CUSTOM, volume: 0.5 } })],
    ["a control out of range", saved({ controls: { ...CUSTOM, attack: 99 } })],
    ["a control that is not a number", saved({ controls: { ...CUSTOM, sustain: null } })],
    ["an unknown arpeggio", saved({ controls: { ...CUSTOM, arpeggio: "diminished" } })],
  ])("rejects %s", (_, text) => {
    expectCode("invalid-data", () => parseInstrument(text));
  });

  test.each(CONTROLS)("rejects controls without %s", (key) => {
    const controls = { ...CUSTOM, [key]: undefined };
    expectCode("invalid-data", () => parseInstrument(saved({ controls })));
  });

  test("rejects an unknown preset", () => {
    expectCode("unknown-preset", () => parseInstrument(saved({ presetId: "no-such-preset" })));
  });
});
