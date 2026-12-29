// Finds the pitch of a voice or an instrument over time, one pitch at each moment. It uses the
// YIN method: it compares the sound with itself a little later, and the shift with the smallest
// difference is the period.

/** A sound with one channel. */
export interface Sound {
  readonly samples: Float32Array;
  /** Samples per second. */
  readonly sampleRate: number;
}

/** What sounds at one moment. */
export interface PitchFrame {
  /** A MIDI number with a fraction; null for silence and for noise. */
  readonly pitch: number | null;
  /** How loud it is: the root mean square of the samples. */
  readonly level: number;
}

/** The time from one frame to the next, in seconds. */
export const FRAME_TIME = 0.01;

/** The time that each frame looks at, in seconds. Two periods of the lowest pitch fit in it. */
const WINDOW_TIME = 0.04;
/** The lowest and the highest frequency to find, in Hz: about C2 to C7. */
const LOWEST = 63;
const HIGHEST = 2100;
/** A difference below this, as a part of the usual difference, is a clear pitch. */
const CLEAR = 0.18;
/** A part of the loudest level. Below it is silence. */
const SILENCE = 0.05;
/** The page can answer the user after each group of so many frames. */
const FRAMES_AT_ONCE = 100;

/**
 * Find the pitch in each frame of a sound.
 *
 * @param pause - Awaited many times, so that the page does not stop.
 */
export async function trackPitch(
  { samples, sampleRate }: Sound,
  pause: () => Promise<void> = async () => {},
): Promise<PitchFrame[]> {
  const window = Math.round(WINDOW_TIME * sampleRate);
  const hop = FRAME_TIME * sampleRate;
  const longest = Math.ceil(sampleRate / LOWEST);
  const count = Math.max(0, Math.floor((samples.length - window - longest) / hop) + 1);
  const starts = Array.from({ length: count }, (_, frame) => Math.round(frame * hop));
  const levels = starts.map((start) => levelOf(samples, start, window));
  const silence = levels.reduce((loudest, level) => Math.max(loudest, level), 0) * SILENCE;

  const pitches: (number | null)[] = [];
  const differences = new Float32Array(longest + 1);
  for (const [frame, start] of starts.entries()) {
    if (frame % FRAMES_AT_ONCE === 0) await pause();
    const isSilent = levels[frame]! <= silence;
    const period = isSilent ? null : findPeriod(samples, start, window, sampleRate / HIGHEST, differences);
    pitches.push(period === null ? null : 69 + 12 * Math.log2(sampleRate / period / 440));
  }
  return pitches.map((_, frame) => ({ pitch: middleOf(pitches, frame), level: levels[frame]! }));
}

/** Give the root mean square of some samples. */
function levelOf(samples: Float32Array, start: number, length: number): number {
  let sum = 0;
  for (let index = start; index < start + length; index++) sum += samples[index]! ** 2;
  return Math.sqrt(sum / length);
}

/** Find the period at a place, in samples; null if there is no clear one. */
function findPeriod(
  samples: Float32Array,
  start: number,
  window: number,
  shortest: number,
  differences: Float32Array,
): number | null {
  // Each difference is divided by the mean of those before it. Without this, a very short shift
  // always has the smallest difference.
  let sum = 0;
  differences[0] = 1;
  for (let shift = 1; shift < differences.length; shift++) {
    let difference = 0;
    for (let index = start; index < start + window; index++) {
      difference += (samples[index]! - samples[index + shift]!) ** 2;
    }
    sum += difference;
    differences[shift] = sum === 0 ? 1 : (difference * shift) / sum;
  }
  // The first clear shift, because two and three periods are clear too.
  let shift = Math.max(2, Math.floor(shortest));
  while (shift < differences.length && differences[shift]! >= CLEAR) shift++;
  while (shift + 1 < differences.length && differences[shift + 1]! < differences[shift]!) shift++;
  if (shift >= differences.length - 1) return null;
  // The exact period is between two samples: at the lowest point of a curve through three of them.
  const [before, at, after] = [differences[shift - 1]!, differences[shift]!, differences[shift + 1]!];
  const curve = before - 2 * at + after;
  return curve <= 0 ? shift : shift + (before - after) / (2 * curve);
}

/** Give the middle value of a frame and the two at each side, to remove single wrong octaves. */
function middleOf(pitches: readonly (number | null)[], frame: number): number | null {
  if (pitches[frame] === null) return null;
  const near = pitches.slice(Math.max(0, frame - 2), frame + 3).filter((pitch) => pitch !== null);
  return near.sort((a, b) => a - b)[Math.floor(near.length / 2)]!;
}
