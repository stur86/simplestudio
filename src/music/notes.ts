// Pitch arithmetic. A pitch is a MIDI number: 60 = C4, 69 = A4 = 440 Hz.

const A4_PITCH = 69;
const A4_FREQ = 440;
const MIN_PITCH = 0;
const MAX_PITCH = 127;
const SEMITONES_PER_OCTAVE = 12;
/** The names of the 12 notes of an octave, from C up. */
export const NOTE_NAMES: readonly string[] = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

/**
 * Convert a pitch to a frequency (equal temperament, A4 = 440 Hz).
 *
 * @param pitch - MIDI number; any finite number, fractions are permitted.
 * @returns The frequency in Hz.
 */
export function midiToFreq(pitch: number): number {
  return A4_FREQ * 2 ** ((pitch - A4_PITCH) / SEMITONES_PER_OCTAVE);
}

/**
 * Name a pitch for display, for example "C4" or "C♯4". Black keys always use
 * the sharp name.
 *
 * @param pitch - MIDI number; integer 0..127.
 * @returns The note name followed by the octave (60 is in octave 4).
 * @throws RangeError if pitch is not an integer in 0..127.
 */
export function noteName(pitch: number): string {
  if (!Number.isInteger(pitch) || pitch < MIN_PITCH || pitch > MAX_PITCH) {
    throw new RangeError(
      `Pitch must be an integer from ${MIN_PITCH} to ${MAX_PITCH}, but it is ${pitch}.`,
    );
  }
  const name = NOTE_NAMES[pitch % SEMITONES_PER_OCTAVE];
  // MIDI pitch 0 is C in octave -1.
  const octave = Math.floor(pitch / SEMITONES_PER_OCTAVE) - 1;
  return `${name}${octave}`;
}
