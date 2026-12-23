// Tests voicePlan: the envelope level, the pulse wave series and the numbers of one voice.
import { describe, expect, test } from "bun:test";
import type { Note } from "../../src/engine/engine.ts";
import {
  envelopeAt,
  planVoice,
  pulseHarmonics,
  type SourcePlan,
} from "../../src/engine/voicePlan.ts";
import type {
  AnalogSound,
  Controls,
  Filter,
  FmPair,
  Oscillator,
  Patch,
  Sound,
} from "../../src/instruments/model.ts";

/** Freeze an object and all that it contains: the functions must not change their arguments. */
function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

const saw: Oscillator = { wave: "saw", level: 1 };
const lowpass: Filter = { type: "lowpass", cutoff: 1000, keyTrack: 0, q: 2 };
const fmPair: FmPair = {
  carrier: 1,
  modulator: 2,
  index: 3,
  indexDecay: 0.4,
  indexSustain: 0.25,
  level: 1,
};

const analog = (parts: Partial<AnalogSound> = {}): AnalogSound => ({
  type: "analog",
  oscillators: [saw],
  ...parts,
});

const patchOf = (sound: Sound, controls: Partial<Controls> = {}, trimDb = 0): Patch => ({
  sound,
  trimDb,
  controls: {
    attack: 0.01,
    decay: 0.1,
    sustain: 0.5,
    release: 0.1,
    brightness: 0,
    vibratoDepth: 0,
    vibratoRate: 5,
    vibratoDelay: 0.3,
    arpeggio: "off",
    arpeggioRate: 10,
    ...controls,
  },
});

/** Plan a voice. Pitch 69 is 440 Hz. Velocity 0.8 and brightness 0 give a shift of 0. */
const plan = (patch: Patch, note: Partial<Note> = {}) =>
  planVoice(deepFreeze(patch), deepFreeze({ pitch: 69, velocity: 0.8, ...note } as Note));

/** Plan a voice and give its source, which must be of the same type as the sound. */
function sourceOf<S extends Sound>(
  sound: S,
  controls: Partial<Controls> = {},
  note: Partial<Note> = {},
): Extract<SourcePlan, { type: S["type"] }> {
  const { source } = plan(patchOf(sound, controls), note);
  expect(source.type).toBe(sound.type);
  return source as Extract<SourcePlan, { type: S["type"] }>;
}

/** Plan an analog voice at C4 with a filter, and give the filter plan. */
function filterOf(
  parts: Partial<Filter>,
  controls: Partial<Controls> = {},
  note: Partial<Note> = {},
) {
  const { filter } = sourceOf(analog({ filter: { ...lowpass, ...parts } }), controls, {
    pitch: 60,
    ...note,
  });
  if (filter === null) throw new Error("The plan has no filter.");
  return filter;
}

describe("envelopeAt", () => {
  const controls = { attack: 0.2, decay: 0.5, sustain: 0.4 };

  test("is 0 at the start", () => {
    expect(envelopeAt(controls, 0)).toBe(0);
  });

  test("is 0 before the start", () => {
    expect(envelopeAt(controls, -1)).toBe(0);
  });

  test("is 0.5 at half of the attack", () => {
    expect(envelopeAt(controls, 0.1)).toBeCloseTo(0.5, 6);
  });

  test("is 1 at the end of the attack", () => {
    expect(envelopeAt(controls, 0.2)).toBeCloseTo(1, 6);
  });

  test("falls exponentially during the decay", () => {
    // One fifth of the decay: 0.4 + 0.6 / e.
    expect(envelopeAt(controls, 0.3)).toBeCloseTo(0.6207277, 6);
  });

  test("is the sustain level after a long time", () => {
    expect(envelopeAt(controls, 100)).toBeCloseTo(0.4, 6);
  });

  test("stays at 1 after the attack when sustain is 1", () => {
    for (const elapsed of [0.2, 0.3, 0.7, 100]) {
      expect(envelopeAt({ ...controls, sustain: 1 }, elapsed)).toBeCloseTo(1, 6);
    }
  });
});

describe("pulseHarmonics", () => {
  test("gives arrays of length count + 1", () => {
    for (const count of [1, 8]) {
      const { real, imag } = pulseHarmonics(0.3, count);
      expect(real).toBeInstanceOf(Float32Array);
      expect(imag).toBeInstanceOf(Float32Array);
      expect(real).toHaveLength(count + 1);
      expect(imag).toHaveLength(count + 1);
    }
  });

  test("has no constant part", () => {
    const { real, imag } = pulseHarmonics(0.3, 4);
    expect(real[0]).toBe(0);
    expect(imag[0]).toBe(0);
  });

  test("gives only odd sine harmonics for a square wave", () => {
    const { real, imag } = pulseHarmonics(0.5, 3);
    for (const value of real) expect(value).toBeCloseTo(0, 6);
    expect(imag[1]).toBeCloseTo(4 / Math.PI, 6);
    expect(imag[2]).toBeCloseTo(0, 6);
    expect(imag[3]).toBeCloseTo(4 / (3 * Math.PI), 6);
  });

  test("gives sine and cosine parts for width 0.25, and no harmonic 4", () => {
    const { real, imag } = pulseHarmonics(0.25, 4);
    const expectedReal = [0, 2 / Math.PI, 0, -2 / (3 * Math.PI), 0];
    const expectedImag = [0, 2 / Math.PI, 2 / Math.PI, 2 / (3 * Math.PI), 0];
    expectedReal.forEach((value, n) => expect(real[n]).toBeCloseTo(value, 6));
    expectedImag.forEach((value, n) => expect(imag[n]).toBeCloseTo(value, 6));
  });

  test.each([0, 1, -0.1, 1.1, NaN])("refuses width %p", (width) => {
    expect(() => pulseHarmonics(width, 4)).toThrow(RangeError);
  });

  test.each([0, -1, 1.5, NaN, Infinity])("refuses count %p", (count) => {
    expect(() => pulseHarmonics(0.5, count)).toThrow(RangeError);
  });
});

describe("planVoice: note", () => {
  test("gives the frequency of the pitch", () => {
    expect(plan(patchOf(analog()), { pitch: 81 }).freq).toBeCloseTo(880, 6);
  });

  test("calculates the peak from the velocity to the power 1.5", () => {
    expect(plan(patchOf(analog()), { velocity: 0.25 }).peak).toBeCloseTo(0.125, 6);
  });

  test("applies the trim in dB to the peak", () => {
    expect(plan(patchOf(analog(), {}, -20), { velocity: 0.25 }).peak).toBeCloseTo(0.0125, 6);
  });

  test("gives peak 0 for velocity 0", () => {
    expect(plan(patchOf(analog(), {}, 6), { velocity: 0 }).peak).toBe(0);
  });
});

describe("planVoice: vibrato and arpeggio", () => {
  test("has no vibrato when the depth is 0", () => {
    expect(plan(patchOf(analog(), { vibratoDepth: 0 })).vibrato).toBeNull();
  });

  test("gives the vibrato depth in cents, with its rate and delay", () => {
    const { vibrato } = plan(
      patchOf(analog(), { vibratoDepth: 0.5, vibratoRate: 6, vibratoDelay: 0.2 }),
    );
    expect(vibrato).toEqual({ rate: 6, cents: 50, delay: 0.2 });
  });

  test("has no arpeggio when it is off", () => {
    expect(plan(patchOf(analog(), { arpeggio: "off" })).arpeggio).toBeNull();
  });

  test("gives the arpeggio pattern in cents and the time of one step", () => {
    const { arpeggio } = plan(patchOf(analog(), { arpeggio: "minor", arpeggioRate: 20 }));
    expect(arpeggio).toEqual({ cents: [0, 300, 700], stepTime: 0.05 });
  });
});

describe("planVoice: oscillators", () => {
  test("uses the defaults of the optional fields", () => {
    const source = sourceOf(analog({ oscillators: [{ wave: "pulse", level: 0.5 }] }));
    expect(source.oscillators).toHaveLength(1);
    expect(source.oscillators[0]).toMatchObject({ wave: "pulse", width: 0.5, level: 0.5 });
    expect(source.oscillators[0]?.freq).toBeCloseTo(440, 6);
    expect(source.noise).toBe(0);
    expect(source.pitchDrop).toBeNull();
  });

  test("keeps the pulse width", () => {
    const source = sourceOf(analog({ oscillators: [{ wave: "pulse", width: 0.2, level: 1 }] }));
    expect(source.oscillators[0]?.width).toBe(0.2);
  });

  test("offsets the frequency by semitones and cents", () => {
    // 11 semitones + 100 cents = 1 octave.
    const source = sourceOf(
      analog({ oscillators: [{ wave: "sine", semitones: 11, cents: 100, level: 1 }] }),
    );
    expect(source.oscillators[0]?.freq).toBeCloseTo(880, 6);
  });

  test("divides the levels and the noise by their sum when it is more than 1", () => {
    const source = sourceOf(
      analog({
        oscillators: [
          { wave: "saw", level: 1 },
          { wave: "sine", level: 0.5 },
        ],
        noise: 0.5,
      }),
    );
    expect(source.oscillators[0]?.level).toBeCloseTo(0.5, 6);
    expect(source.oscillators[1]?.level).toBeCloseTo(0.25, 6);
    expect(source.noise).toBeCloseTo(0.25, 6);
  });

  test("keeps the levels and the noise when their sum is less than 1", () => {
    const source = sourceOf(analog({ oscillators: [{ wave: "saw", level: 0.5 }], noise: 0.25 }));
    expect(source.oscillators[0]?.level).toBe(0.5);
    expect(source.noise).toBe(0.25);
  });

  test("permits noise without oscillators", () => {
    const source = sourceOf(analog({ oscillators: [], noise: 0.6 }));
    expect(source.oscillators).toEqual([]);
    expect(source.noise).toBe(0.6);
  });

  test("gives the pitch drop in cents", () => {
    const source = sourceOf(analog({ pitchDrop: { semitones: 24, time: 0.05 } }));
    expect(source.pitchDrop).toEqual({ cents: 2400, time: 0.05 });
  });
});

describe("planVoice: filter", () => {
  test("keeps the designed filter at C4 and uses the envelope defaults", () => {
    const filter = filterOf({ type: "bandpass" });
    expect(filter).toMatchObject({ type: "bandpass", q: 2, decay: 0.2 });
    expect(filter.cutoff).toBeCloseTo(1000, 6);
    expect(filter.startCutoff).toBeCloseTo(1000, 6);
  });

  test("moves the cutoff with the note in proportion to keyTrack", () => {
    // Two octaves above C4 at half tracking = 1 octave.
    expect(filterOf({ keyTrack: 0.5 }, {}, { pitch: 84 }).cutoff).toBeCloseTo(2000, 6);
  });

  test("moves the cutoff two octaves for full brightness", () => {
    expect(filterOf({}, { brightness: 1 }).cutoff).toBeCloseTo(4000, 6);
  });

  test("moves the cutoff with the velocity, relative to 0.8", () => {
    // 2 ** -0.5 = 0.70710678.
    expect(filterOf({}, {}, { velocity: 0.3 }).cutoff).toBeCloseTo(707.10678, 4);
  });

  test("starts the sweep envOctaves above the cutoff", () => {
    const filter = filterOf({ envOctaves: 2, envDecay: 0.7 });
    expect(filter.cutoff).toBeCloseTo(1000, 6);
    expect(filter.startCutoff).toBeCloseTo(4000, 6);
    expect(filter.decay).toBe(0.7);
  });

  test("limits the cutoff to 18000 Hz", () => {
    expect(filterOf({ cutoff: 10000 }, { brightness: 1 }).cutoff).toBe(18000);
  });

  test("limits the cutoff to 20 Hz, and starts the sweep from the limited value", () => {
    // 40 Hz two octaves down is 10 Hz.
    const filter = filterOf({ cutoff: 40, envOctaves: 1 }, { brightness: -1 });
    expect(filter.cutoff).toBe(20);
    expect(filter.startCutoff).toBeCloseTo(40, 6);
  });

  test("limits the start of the sweep to 18000 Hz", () => {
    const filter = filterOf({ cutoff: 8000, envOctaves: 2 });
    expect(filter.cutoff).toBeCloseTo(8000, 6);
    expect(filter.startCutoff).toBe(18000);
  });

  test("limits the start of the sweep to 20 Hz", () => {
    expect(filterOf({ cutoff: 40, envOctaves: -2 }).startCutoff).toBe(20);
  });

  test("has no filter when the sound has none and the shift is 0 or more", () => {
    expect(sourceOf(analog()).filter).toBeNull();
    expect(sourceOf(analog(), { brightness: 0.5 }).filter).toBeNull();
  });

  test("adds a lowpass when the sound has no filter and the shift is negative", () => {
    // Shift -1: three octaves below 18000 Hz.
    const { filter } = sourceOf(analog(), { brightness: -0.5 });
    expect(filter).toMatchObject({ type: "lowpass", q: 0.7, decay: 0.2 });
    expect(filter?.cutoff).toBeCloseTo(2250, 6);
    expect(filter?.startCutoff).toBeCloseTo(2250, 6);
  });
});

describe("planVoice: fm", () => {
  test("calculates the frequencies and the deviations in Hz", () => {
    const { pairs } = sourceOf({ type: "fm", pairs: [{ ...fmPair, carrier: 0.5 }] });
    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.carrierFreq).toBeCloseTo(220, 6);
    expect(pairs[0]?.modulatorFreq).toBeCloseTo(880, 6);
    expect(pairs[0]?.startDeviation).toBeCloseTo(2640, 6);
    expect(pairs[0]?.endDeviation).toBeCloseTo(660, 6);
    expect(pairs[0]?.decay).toBe(0.4);
  });

  test("multiplies the deviations by 2 for each octave of shift", () => {
    const { pairs } = sourceOf({ type: "fm", pairs: [fmPair] }, { brightness: 0.5 });
    expect(pairs[0]?.startDeviation).toBeCloseTo(5280, 6);
    expect(pairs[0]?.endDeviation).toBeCloseTo(1320, 6);
  });

  test("divides the pair levels by their sum when it is more than 1", () => {
    const { pairs } = sourceOf({
      type: "fm",
      pairs: [
        { ...fmPair, level: 1 },
        { ...fmPair, level: 0.25 },
      ],
    });
    expect(pairs[0]?.level).toBeCloseTo(0.8, 6);
    expect(pairs[1]?.level).toBeCloseTo(0.2, 6);
  });

  test("keeps the pair levels when their sum is less than 1", () => {
    const { pairs } = sourceOf({ type: "fm", pairs: [{ ...fmPair, level: 0.5 }] });
    expect(pairs[0]?.level).toBe(0.5);
  });
});

describe("planVoice: pluck", () => {
  const pluckOf = (
    ring: number,
    tone: number,
    controls: Partial<Controls> = {},
    pitch = 60,
  ) => sourceOf({ type: "pluck", ring, tone }, controls, { pitch });

  test("keeps the designed ring and tone at C4", () => {
    const source = pluckOf(2, 0.4);
    expect(source.ring).toBeCloseTo(2, 6);
    expect(source.tone).toBeCloseTo(0.4, 6);
  });

  test("halves the ring for each two octaves up", () => {
    expect(pluckOf(2, 0.5, {}, 84).ring).toBeCloseTo(1, 6);
  });

  test("limits the ring to 6 s", () => {
    // Four octaves down: 4 s x 4 = 16 s.
    expect(pluckOf(4, 0.5, {}, 12).ring).toBe(6);
  });

  test("limits the ring to 0.05 s", () => {
    // Four octaves up: 0.1 s / 4 = 0.025 s.
    expect(pluckOf(0.1, 0.5, {}, 108).ring).toBe(0.05);
  });

  test("adds a quarter of the shift to the tone", () => {
    expect(pluckOf(2, 0.5, { brightness: 0.5 }).tone).toBeCloseTo(0.75, 6);
  });

  test("limits the tone to 1", () => {
    expect(pluckOf(2, 0.8, { brightness: 1 }).tone).toBe(1);
  });

  test("limits the tone to 0", () => {
    expect(pluckOf(2, 0.3, { brightness: -1 }).tone).toBe(0);
  });
});
