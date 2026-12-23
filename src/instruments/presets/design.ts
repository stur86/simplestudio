// Helpers that keep the preset data short. They hold no sounds themselves.

import type { CategoryId, Controls, Filter, Oscillator, Preset } from "../model.ts";

/** Controls of a plain sustained sound. Each design gives only its differences. */
const BASE_CONTROLS: Controls = {
  attack: 0.005,
  decay: 0.3,
  sustain: 1,
  release: 0.15,
  brightness: 0,
  vibratoDepth: 0,
  vibratoRate: 5,
  vibratoDelay: 0.4,
  arpeggio: "off",
  arpeggioRate: 12,
};

/** A preset without its category, and with only the controls that differ from the base. */
export interface PresetDesign extends Omit<Preset, "category" | "controls"> {
  controls: Partial<Controls>;
}

/** Complete the designs of one category. */
export function definePresets(category: CategoryId, designs: PresetDesign[]): Preset[] {
  return designs.map((design) => ({
    ...design,
    category,
    controls: { ...BASE_CONTROLS, ...design.controls },
  }));
}

/** Make sine partials from pairs of [semitones above the note, level]. */
export function sines(...partials: [semitones: number, level: number][]): Oscillator[] {
  return partials.map(([semitones, level]) => ({ wave: "sine", semitones, level }));
}

/**
 * Make one saw wave in tune and a weaker one for each detune value in cents.
 *
 * Waves of equal level would cancel each other again and again, and the volume
 * would pump. Uneven detune values also help: the beats do not occur together.
 */
export function detunedSaws(centre: number, side: number, ...detunes: number[]): Oscillator[] {
  return [
    { wave: "saw", level: centre },
    ...detunes.map((cents): Oscillator => ({ wave: "saw", cents, level: side })),
  ];
}

/** Make a lowpass. Without a given `q` it has no peak at the cutoff. */
export function lowpass(
  cutoff: number,
  keyTrack: number,
  options: Partial<Pick<Filter, "q" | "envOctaves" | "envDecay">> = {},
): Filter {
  return { type: "lowpass", cutoff, keyTrack, q: 0.7, ...options };
}
