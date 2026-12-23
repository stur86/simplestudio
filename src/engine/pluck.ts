// Calculates the sound of a plucked string (Karplus-Strong method): a burst of
// noise circulates in a delay line whose length sets the pitch.

/** Longest sound that is calculated, in seconds. */
const MAX_SECONDS = 6;

/** Length of the fade to silence at the end, in seconds. */
const FADE_SECONDS = 0.005;

/** Side weight of the loop filter at tone 0. At 0.25 the filter stops the highest frequency fully. */
const MAX_SMOOTHING = 0.25;

/**
 * Largest part of the fundamental's loss that the loop filter can cause. The
 * feedback gain causes the rest, so it stays below 1 and the loop is stable.
 */
const MAX_FILTER_LOSS_SHARE = 0.9;

/** Cutoff of the noise burst filter at tone 0, as a multiple of the note frequency. */
const DULL_BURST_CUTOFF = 2.5;

/** How many times higher that cutoff is at tone 1. */
const BURST_CUTOFF_RANGE = 24;

/**
 * Smallest delay of the allpass, in samples; the largest is 1 more. Delays near
 * 1 are best: others move the high partials of high notes out of tune.
 */
const MIN_ALLPASS_DELAY = 0.5;

/** Settings of the feedback loop. */
interface Loop {
  /** Whole samples of delay. */
  delay: number;
  /** Coefficient of the allpass that adds the fractional delay. */
  allpass: number;
  /** Weight of each side sample in the 3-sample loop filter. */
  smoothing: number;
  /** Gain for each trip round the loop. */
  feedback: number;
}

/** What to calculate. */
export interface PluckOptions {
  /** Hz, above 0 and below sampleRate / 4. */
  freq: number;
  /** Seconds until the sound falls by 60 dB, above 0. */
  ring: number;
  /** 0 dull .. 1 bright. */
  tone: number;
  /** Samples per second, above 0. */
  sampleRate: number;
  /** Source of random values 0..1, default Math.random. */
  random?: () => number;
}

/**
 * Calculate the samples of one plucked string.
 *
 * @returns Mono samples: `ceil(min(ring, 6) * sampleRate)` of them, with a
 *   largest absolute value of 1, no constant offset, and a fade to 0 in the last
 *   5 ms. The pitch is within 3 cents of `freq`.
 * @throws RangeError if an option is outside its range.
 */
export function renderPluck(options: PluckOptions): Float32Array {
  checkOptions(options);
  const { freq, ring, tone, sampleRate, random = Math.random } = options;
  const samples = new Float32Array(Math.ceil(Math.min(ring, MAX_SECONDS) * sampleRate));
  writeBurst(samples, freq, tone, sampleRate, random);
  runLoop(samples, designLoop(freq, ring, tone, sampleRate));
  fadeAndCentre(samples, Math.round(FADE_SECONDS * sampleRate));
  normalize(samples);
  return samples;
}

/** Throw a RangeError if an option is outside its range. */
function checkOptions({ freq, ring, tone, sampleRate }: PluckOptions): void {
  // The conditions are written so that NaN also fails.
  if (!(sampleRate > 0 && sampleRate < Infinity)) {
    throw new RangeError(`sampleRate must be above 0: ${sampleRate}`);
  }
  if (!(freq > 0 && freq < sampleRate / 4)) {
    throw new RangeError(`freq must be above 0 and below sampleRate / 4: ${freq}`);
  }
  if (!(ring > 0 && ring < Infinity)) {
    throw new RangeError(`ring must be above 0: ${ring}`);
  }
  if (!(tone >= 0 && tone <= 1)) {
    throw new RangeError(`tone must be 0..1: ${tone}`);
  }
}

/** Write one period of filtered noise, without constant offset, at the start of `samples`. */
function writeBurst(
  samples: Float32Array,
  freq: number,
  tone: number,
  sampleRate: number,
  random: () => number,
): void {
  // A very low note can have a period longer than the sound.
  const burst = samples.subarray(0, Math.min(Math.round(sampleRate / freq), samples.length));
  for (let i = 0; i < burst.length; i++) burst[i] = random() * 2 - 1;

  const cutoff = freq * DULL_BURST_CUTOFF * BURST_CUTOFF_RANGE ** tone;
  smoothAsCycle(burst, Math.exp((-2 * Math.PI * cutoff) / sampleRate));

  // The loop keeps an offset for a long time, so remove it before the loop.
  const mean = burst.reduce((sum, value) => sum + value, 0) / burst.length;
  for (let i = 0; i < burst.length; i++) burst[i]! -= mean;
}

/** Apply a one-pole lowpass to `cycle` as if it repeats, so that its end joins its start. */
function smoothAsCycle(cycle: Float32Array, pole: number): void {
  let state = 0;
  // This first pass only finds the filter state at the end of a cycle.
  for (const value of cycle) state = value + pole * (state - value);
  for (let i = 0; i < cycle.length; i++) {
    state = cycle[i]! + pole * (state - cycle[i]!);
    cycle[i] = state;
  }
}

/** Find the loop settings that give the correct pitch and decay at the fundamental. */
function designLoop(freq: number, ring: number, tone: number, sampleRate: number): Loop {
  const omega = (2 * Math.PI * freq) / sampleRate; // radians per sample
  // The same as 1 - cos(omega), but accurate for low notes.
  const curve = 2 * Math.sin(omega / 2) ** 2;

  // A fall of 60 dB is a factor of 0.001, divided over freq * ring trips.
  const gainPerTrip = 10 ** (-3 / (freq * ring));
  const smoothing = Math.min(
    MAX_SMOOTHING * (1 - tone),
    (MAX_FILTER_LOSS_SHARE * (1 - gainPerTrip)) / (2 * curve),
  );
  const filterGain = 1 - 2 * smoothing * curve;

  // The loop filter is symmetrical: it delays all frequencies by 1 sample.
  const remaining = sampleRate / freq - 1;
  const delay = Math.floor(remaining - MIN_ALLPASS_DELAY);
  const fraction = remaining - delay;
  // This coefficient gives the exact phase delay at the fundamental. The usual
  // (1 - d) / (1 + d) is correct only at 0 Hz and puts high notes out of tune.
  const allpass =
    Math.sin(((1 - fraction) * omega) / 2) / Math.sin(((1 + fraction) * omega) / 2);

  return { delay, allpass, smoothing, feedback: gainPerTrip / filterGain };
}

/** Circulate the burst at the start of `samples` until the end of `samples`. */
function runLoop(samples: Float32Array, { delay, allpass, smoothing, feedback }: Loop): void {
  const centre = 1 - 2 * smoothing;
  let previous = 0;
  let beforePrevious = 0;
  let filteredBefore = 0;
  let delayedBefore = 0;
  // The output is its own delay line: older samples are already in the array.
  for (let i = delay; i < samples.length; i++) {
    const current = samples[i - delay]!;
    const filtered = centre * previous + smoothing * (current + beforePrevious);
    const delayed = allpass * (filtered - delayedBefore) + filteredBefore;
    samples[i]! += feedback * delayed;
    beforePrevious = previous;
    previous = current;
    filteredBefore = filtered;
    delayedBefore = delayed;
  }
}

/** Fade the end to 0, and remove the small offset that a cut in mid-period leaves. */
function fadeAndCentre(samples: Float32Array, fadeLength: number): void {
  const last = samples.length - 1;
  const fadeStart = Math.max(0, last - fadeLength);
  const fadeGain = (i: number) => (last - i) / (last - fadeStart);

  let sum = 0;
  let gainSum = fadeStart;
  for (let i = 0; i < fadeStart; i++) sum += samples[i]!;
  for (let i = fadeStart; i < last; i++) {
    sum += samples[i]! * fadeGain(i);
    gainSum += fadeGain(i);
  }

  // The offset fades too, so the mean becomes 0 and the end stays at 0.
  const offset = gainSum > 0 ? sum / gainSum : 0;
  for (let i = 0; i < fadeStart; i++) samples[i]! -= offset;
  for (let i = fadeStart; i < last; i++) samples[i] = (samples[i]! - offset) * fadeGain(i);
  samples[last] = 0;
}

/** Scale `samples` to a largest absolute value of 1. Silence stays silence. */
function normalize(samples: Float32Array): void {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!));
  if (peak === 0) return;
  for (let i = 0; i < samples.length; i++) samples[i]! /= peak;
}
