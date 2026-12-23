// The list of available sounds. To add an instrument is to add an entry in
// the file of its category, in `presets/`.

import { InstrumentError } from "./model.ts";
import type { Category, Preset } from "./model.ts";
import { DRUMS } from "./presets/drums.ts";
import { BASS, CHIPTUNE, LEADS } from "./presets/electronic.ts";
import { KEYS, MALLETS, ORGAN } from "./presets/keyboards.ts";
import { PLUCKED, STRINGS, WINDS } from "./presets/orchestral.ts";

/** All categories, in display order. */
export const CATEGORIES: readonly Category[] = [
  { id: "chiptune", name: "Chiptune", color: "#e0679b" },
  { id: "keys", name: "Keys", color: "#5b8def" },
  { id: "organ", name: "Organ", color: "#9a6fe0" },
  { id: "plucked", name: "Plucked strings", color: "#d9943a" },
  { id: "mallets", name: "Mallets & bells", color: "#35b5c4" },
  { id: "bass", name: "Bass", color: "#5a6fc0" },
  { id: "strings", name: "Strings & pads", color: "#c9605a" },
  { id: "winds", name: "Winds & brass", color: "#4fae72" },
  { id: "leads", name: "Synth leads", color: "#c3b035" },
  { id: "drums", name: "Drums", color: "#8b8f9a" },
];

/**
 * All presets, in display order, category by category.
 *
 * An id is never changed or removed after release: saved data refers to it.
 */
export const PRESETS: readonly Preset[] = [
  ...CHIPTUNE,
  ...KEYS,
  ...ORGAN,
  ...PLUCKED,
  ...MALLETS,
  ...BASS,
  ...STRINGS,
  ...WINDS,
  ...LEADS,
  ...DRUMS,
];

/**
 * Find a preset by id.
 *
 * @throws InstrumentError with code "unknown-preset" if there is none.
 */
export function getPreset(id: string): Preset {
  const preset = PRESETS.find((candidate) => candidate.id === id);
  if (!preset) throw new InstrumentError("unknown-preset", `There is no preset with the id "${id}".`);
  return preset;
}
