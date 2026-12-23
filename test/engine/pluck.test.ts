// Tests renderPluck: the size, level, pitch, brightness and decay of a plucked string.
import { describe, expect, test } from "bun:test";
import { renderPluck, type PluckOptions } from "../../src/engine/pluck.ts";

const SAMPLE_RATE = 44100;

/** A repeatable source of random values 0..1 (mulberry32). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Render with usual values. The options are frozen, because the function must not change them. */
function pluck(options: Partial<PluckOptions> = {}): Float32Array {
  return renderPluck(
    Object.freeze({
      freq: 440,
      ring: 1,
      tone: 0.5,
      sampleRate: SAMPLE_RATE,
      random: seeded(1),
      ...options,
    }),
  );
}

const peak = (samples: Float32Array) => samples.reduce((max, x) => Math.max(max, Math.abs(x)), 0);
const mean = (samples: Float32Array) => samples.reduce((sum, x) => sum + x, 0) / samples.length;
const rms = (samples: Float32Array) =>
  Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);

/** The part of the samples between two times in seconds. */
const section = (samples: Float32Array, from: number, to: number) =>
  samples.subarray(Math.round(from * SAMPLE_RATE), Math.round(to * SAMPLE_RATE));

/** Amplitude of one frequency, through a Hann window. */
function amplitudeAt(samples: Float32Array, freq: number): number {
  const step = (2 * Math.PI * freq) / SAMPLE_RATE;
  const windowStep = (2 * Math.PI) / samples.length;
  let re = 0;
  let im = 0;
  samples.forEach((x, i) => {
    const weighted = x * (1 - Math.cos(windowStep * i));
    re += weighted * Math.cos(step * i);
    im += weighted * Math.sin(step * i);
  });
  return (2 * Math.hypot(re, im)) / samples.length;
}

/** Distance in cents from `freq` to the strongest frequency within a semitone of it. */
function centsFrom(freq: number, samples: Float32Array): number {
  const level = (cents: number) => amplitudeAt(samples, freq * 2 ** (cents / 1200));
  let best = 0;
  // Each pass searches around the best value of the pass before it.
  for (const [range, step] of [[100, 5], [5, 0.5]] as const) {
    const center = best;
    let bestLevel = -1;
    for (let cents = center - range; cents <= center + range; cents += step) {
      const value = level(cents);
      if (value > bestLevel) [best, bestLevel] = [cents, value];
    }
  }
  const [left, middle, right] = [level(best - 0.5), level(best), level(best + 0.5)];
  return best + (0.25 * (left - right)) / (left - 2 * middle + right);
}

/** A decaying tone with three harmonics, to prove `centsFrom`. */
function syntheticTone(freq: number): Float32Array {
  return Float32Array.from({ length: SAMPLE_RATE / 2 }, (_, i) => {
    const t = i / SAMPLE_RATE;
    const wave = [1, 2, 3].reduce((sum, h) => sum + Math.sin(2 * Math.PI * freq * h * t + h) / h, 0);
    return wave * Math.exp(-3 * t);
  });
}

describe("length", () => {
  test.each([
    [0.5, 44100],
    [1.00001, 44100],
    [1, 48000],
    [6, 44100],
    [0.002, 44100], // shorter than the fade
  ])("a ring of %p s at %p Hz gives ring x sample rate, rounded up", (ring, sampleRate) => {
    expect(pluck({ ring, sampleRate }).length).toBe(Math.ceil(ring * sampleRate));
  });

  test("a ring of 10 s gives 6 s of samples", () => {
    expect(pluck({ ring: 10 }).length).toBe(6 * SAMPLE_RATE);
  });
});

describe("level", () => {
  test.each([
    [110, 0, 2],
    [110, 1, 0.3],
    [440, 0.5, 1],
    [1760, 0, 0.3],
    [1760, 1, 2],
    [11000, 0.5, 0.5], // just below the frequency limit
  ])("at %p Hz, tone %p, ring %p s: the peak is 1 and there is no offset", (freq, tone, ring) => {
    const samples = pluck({ freq, tone, ring });
    expect(samples.every(Number.isFinite)).toBe(true);
    expect(peak(samples)).toBeCloseTo(1, 5);
    expect(Math.abs(mean(samples))).toBeLessThan(0.01);
  });

  test("the last 5 ms fade to 0", () => {
    // The ring is cut at 6 s, so the string still sounds when the fade starts.
    const samples = pluck({ ring: 10 });
    const beforeFade = peak(section(samples, 5.99, 5.995));
    const endOfFade = peak(section(samples, 5.9995, 6));
    expect(beforeFade).toBeGreaterThan(0);
    expect(endOfFade).toBeLessThan(beforeFade / 4);
    expect(Math.abs(samples.at(-1)!)).toBe(0);
  });

  test("the last sample is 0 when the sound is shorter than the fade", () => {
    expect(Math.abs(pluck({ ring: 0.002 }).at(-1)!)).toBe(0);
  });
});

describe("pitch", () => {
  test.each([
    [110, 0],
    [110, 1],
    [440, 0],
    [440, 1],
    [1760, 0],
    [1760, 1],
  ])("at %p Hz, tone %p: the pitch is within 3 cents", (freq, tone) => {
    // Prove the measurement first, with a tone that is 7 cents sharp.
    expect(Math.abs(centsFrom(freq, syntheticTone(freq * 2 ** (7 / 1200))) - 7)).toBeLessThan(0.5);

    const samples = section(pluck({ freq, tone, ring: 3 }), 0.05, 0.55);
    expect(Math.abs(centsFrom(freq, samples))).toBeLessThan(3);
    // A string one octave too low also has a harmonic at `freq`.
    expect(amplitudeAt(samples, freq / 2)).toBeLessThan(amplitudeAt(samples, freq) / 10);
  });
});

describe("decay", () => {
  test("the second half is quieter than the first", () => {
    const samples = pluck();
    const middle = samples.length / 2;
    expect(rms(samples.subarray(middle))).toBeLessThan(rms(samples.subarray(0, middle)));
  });

  test.each([1, 4])("with a ring of %p s, the fundamental falls by 60 dB in that time", (ring) => {
    const samples = pluck({ ring, tone: 1 });
    const levelAt = (part: number) =>
      amplitudeAt(section(samples, part * ring, (part + 0.2) * ring), 440);
    // Half of the ring time must give half of the 60 dB.
    const fall = 20 * Math.log10(levelAt(0.2) / levelAt(0.7));
    expect(fall).toBeGreaterThan(24);
    expect(fall).toBeLessThan(36);
  });
});

test("a higher tone gives more energy above 5 x freq", () => {
  const highEnergy = (tone: number) => {
    const samples = section(pluck({ tone }), 0, 0.2);
    let energy = 0;
    for (let harmonic = 6; harmonic * 440 < SAMPLE_RATE / 2; harmonic++) {
      energy += amplitudeAt(samples, harmonic * 440) ** 2;
    }
    return energy;
  };
  const [dull, medium, bright] = [highEnergy(0), highEnergy(0.5), highEnergy(1)];
  expect(medium).toBeGreaterThan(dull);
  expect(bright).toBeGreaterThan(medium);
});

describe("random values", () => {
  test("the same values give the same result, and other values give another result", () => {
    const first = pluck({ random: seeded(5) });
    expect(pluck({ random: seeded(5) })).toEqual(first);
    expect(pluck({ random: seeded(6) })).not.toEqual(first);
  });

  test("the default source gives a sound", () => {
    const samples = renderPluck({ freq: 440, ring: 0.5, tone: 0.5, sampleRate: SAMPLE_RATE });
    expect(peak(samples)).toBeCloseTo(1, 5);
  });
});

describe("errors", () => {
  test.each<Partial<PluckOptions>>([
    { freq: 0 },
    { freq: -440 },
    { freq: SAMPLE_RATE / 4 },
    { freq: NaN },
    { ring: 0 },
    { ring: -1 },
    { ring: NaN },
    { tone: -0.01 },
    { tone: 1.01 },
    { tone: NaN },
    { sampleRate: 0 },
    { sampleRate: -44100 },
    { sampleRate: NaN },
  ])("throws RangeError for %p", (options) => {
    expect(() => pluck(options)).toThrow(RangeError);
  });
});
