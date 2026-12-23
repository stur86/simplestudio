// Operations on one instrument: a preset plus the user's control values.
// Every function returns new data and leaves its arguments unchanged.

import { getPreset } from "./catalogue.ts";
import { ARPEGGIOS, CONTROL_LIMITS, InstrumentError } from "./model.ts";
import type { Controls, Instrument, NumericControl, Patch } from "./model.ts";

/** Version of the saved format. */
const FORMAT_VERSION = 1;

/** The name of every control. A complete set of controls has all of them. */
const CONTROL_NAMES = [...Object.keys(CONTROL_LIMITS), "arpeggio"];

/**
 * Make an instrument from a preset, with the preset's name and controls.
 *
 * @param id - Non-empty id, chosen by the caller.
 * @throws InstrumentError "invalid-data" if id is empty; "unknown-preset".
 */
export function createInstrument(id: string, presetId: string): Instrument {
  if (id === "") throw invalidData("The instrument id is empty.");
  const preset = getPreset(presetId);
  return { id, presetId, name: preset.name, controls: { ...preset.controls } };
}

/**
 * Give an instrument a different preset, with that preset's controls. The name
 * follows only if the user has not changed it.
 *
 * @throws InstrumentError "unknown-preset".
 */
export function changePreset(instrument: Instrument, presetId: string): Instrument {
  const oldPreset = getPreset(instrument.presetId);
  const newPreset = getPreset(presetId);
  const hasAutomaticName = instrument.name === oldPreset.name;
  return {
    id: instrument.id,
    presetId,
    name: hasAutomaticName ? newPreset.name : instrument.name,
    controls: { ...newPreset.controls },
  };
}

/**
 * Change some control values. Values are never clamped.
 *
 * @param changes - The controls to change; absent keys stay unchanged.
 * @throws InstrumentError "invalid-data" for an unknown key or a value that is
 *   not permitted (see CONTROL_LIMITS and ARPEGGIOS).
 */
export function changeControls(instrument: Instrument, changes: Partial<Controls>): Instrument {
  checkControlValues(changes);
  return { ...instrument, controls: { ...instrument.controls, ...changes } };
}

/**
 * Restore the preset's control values. The id and the name stay.
 *
 * @throws InstrumentError "unknown-preset".
 */
export function resetControls(instrument: Instrument): Instrument {
  return { ...instrument, controls: { ...getPreset(instrument.presetId).controls } };
}

/**
 * Tell if any control differs from the preset. The name does not count.
 *
 * @throws InstrumentError "unknown-preset".
 */
export function isCustomised(instrument: Instrument): boolean {
  const original = getPreset(instrument.presetId).controls;
  const names = Object.keys(original) as (keyof Controls)[];
  return names.some((name) => instrument.controls[name] !== original[name]);
}

/**
 * Give an engine all that it needs to play an instrument.
 *
 * @throws InstrumentError "unknown-preset".
 */
export function resolvePatch(instrument: Instrument): Patch {
  const { sound, trimDb } = getPreset(instrument.presetId);
  // The copy protects the catalogue from a caller that changes the patch.
  return { sound: structuredClone(sound), trimDb, controls: { ...instrument.controls } };
}

/** Save an instrument as JSON text. `parseInstrument` reads it. */
export function serialiseInstrument(instrument: Instrument): string {
  const { id, presetId, name, controls } = instrument;
  return JSON.stringify({ version: FORMAT_VERSION, id, presetId, name, controls });
}

/**
 * Load an instrument from JSON text. Extra top-level fields are ignored.
 *
 * @throws InstrumentError "invalid-data" if the text is not a valid
 *   instrument of version 1; "unknown-preset" for an unknown preset id.
 */
export function parseInstrument(text: string): Instrument {
  const data = parseJson(text);
  if (!isRecord(data)) throw invalidData("The instrument data is not an object.");

  const { version, id, presetId, name, controls } = data;
  if (version !== FORMAT_VERSION) throw invalidData("The instrument data has an unknown version.");
  if (typeof id !== "string" || id === "") throw invalidData("The instrument has no valid id.");
  if (typeof name !== "string") throw invalidData("The instrument has no valid name.");
  checkCompleteControls(controls);

  // A value that is not a string cannot match a preset, so the lookup rejects it.
  const preset = getPreset(presetId as string);
  return { id, presetId: preset.id, name, controls };
}

/** Make the error for data that is not permitted. */
function invalidData(message: string): InstrumentError {
  return new InstrumentError("invalid-data", message);
}

/** Read JSON text, with our own error type for text that is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw invalidData("The instrument data is not valid JSON.");
  }
}

/** Tell if a value is an object with named fields. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Make sure that untrusted data has every control, each with a permitted value. */
function checkCompleteControls(controls: unknown): asserts controls is Controls {
  if (!isRecord(controls)) throw invalidData("The instrument has no controls.");
  const missing = CONTROL_NAMES.find((name) => !Object.hasOwn(controls, name));
  if (missing !== undefined) throw invalidData(`The control "${missing}" is missing.`);
  checkControlValues(controls);
}

/** Make sure that each given control exists and has a permitted value. */
function checkControlValues(values: object): void {
  for (const [name, value] of Object.entries(values)) {
    if (name === "arpeggio") checkArpeggio(value);
    else if (isNumericControl(name)) checkNumber(name, value);
    else throw invalidData(`There is no control with the name "${name}".`);
  }
}

/** Tell if a name is that of a control with a numeric range. */
function isNumericControl(name: string): name is NumericControl {
  // `in` would also accept inherited names, such as "toString".
  return Object.hasOwn(CONTROL_LIMITS, name);
}

/** Make sure that a value is the name of an arpeggio. */
function checkArpeggio(value: unknown): void {
  // Without the type check, the lookup would change ["major"] to "major".
  if (typeof value !== "string" || !Object.hasOwn(ARPEGGIOS, value)) {
    throw invalidData("The arpeggio name is unknown.");
  }
}

/** Make sure that a value is a number in the range of its control. */
function checkNumber(name: NumericControl, value: unknown): void {
  const { min, max } = CONTROL_LIMITS[name];
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw invalidData(`The control "${name}" must be a number from ${min} to ${max}.`);
  }
}
