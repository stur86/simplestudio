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

/** Semitones of the white keys above C. */
const WHITE_KEYS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * Read the name of a note without an octave, for example "C", "F#", "F♯" or "Bb".
 *
 * @returns Semitones above C, 0..11; null if it is not a name.
 */
export function parseNoteName(text: string): number | null {
  const [, letter = "", sign = ""] = /^([A-G])([#♯b♭]?)$/i.exec(text) ?? [];
  const white = WHITE_KEYS[letter.toUpperCase()];
  if (white === undefined) return null;
  const step = sign === "" ? 0 : sign === "#" || sign === "♯" ? 1 : -1;
  return (white + step + SEMITONES_PER_OCTAVE) % SEMITONES_PER_OCTAVE;
}

/**
 * Read the name of a pitch, for example "C4", "F#3" or "Bb2".
 *
 * @returns The MIDI number; null if it is not a name, or not in 0..127.
 */
export function parsePitch(text: string): number | null {
  const [, name = "", octave = ""] = /^(\D[#♯b♭]?)(-?\d)$/.exec(text.trim()) ?? [];
  const step = parseNoteName(name);
  if (step === null) return null;
  // The octave belongs to the letter: Cb4 is below C4, and B#4 is above B4.
  const first = name.charAt(0).toUpperCase();
  const shift = first === "C" && step === 11 ? -1 : first === "B" && step === 0 ? 1 : 0;
  const pitch = (Number(octave) + 1 + shift) * SEMITONES_PER_OCTAVE + step;
  return pitch >= MIN_PITCH && pitch <= MAX_PITCH ? pitch : null;
}
