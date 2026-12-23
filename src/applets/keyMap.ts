// Lets the computer keyboard play notes, in the usual two-row piano layout.

/** Keys of the lower row. The index is the offset from the base, in semitones. */
const LOWER_ROW = [
  "KeyZ", "KeyS", "KeyX", "KeyD", "KeyC", "KeyV", "KeyG",
  "KeyB", "KeyH", "KeyN", "KeyJ", "KeyM", "Comma",
];

/** Keys of the upper row. The index is the offset from UPPER_ROW_START. */
const UPPER_ROW = [
  "KeyQ", "Digit2", "KeyW", "Digit3", "KeyE", "KeyR", "Digit5",
  "KeyT", "Digit6", "KeyY", "Digit7", "KeyU", "KeyI",
];

/** Offset of the first upper key, which plays the same C as the last lower key. */
const UPPER_ROW_START = 12;

const HIGHEST_PITCH = 127;

/** Find the offset of a key from the base pitch, or null if it plays no note. */
function offsetForKey(code: string): number | null {
  const lower = LOWER_ROW.indexOf(code);
  if (lower !== -1) return lower;
  const upper = UPPER_ROW.indexOf(code);
  if (upper !== -1) return UPPER_ROW_START + upper;
  return null;
}

/**
 * Convert a computer key to a pitch.
 *
 * The lower letter row plays from `basePitch`, the upper row from one octave
 * above it. The row above each holds the black keys.
 *
 * @param code - `KeyboardEvent.code`: the physical key, so that the layout is
 *   the same on every language's keyboard.
 * @param basePitch - Pitch of the lowest C.
 * @returns The pitch, or null for other keys and for a result outside 0..127.
 */
export function pitchForKey(code: string, basePitch: number): number | null {
  const offset = offsetForKey(code);
  if (offset === null) return null;
  const pitch = basePitch + offset;
  return pitch >= 0 && pitch <= HIGHEST_PITCH ? pitch : null;
}
