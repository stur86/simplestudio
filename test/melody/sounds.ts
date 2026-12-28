// Made sounds and a simple sound input, for the tests of the melody guesser.
import type { Sound } from "../../src/melody/pitchTrack.ts";
import type { SoundInput } from "../../src/melody/soundInput.ts";

/** A sung note: a MIDI number (null for silence) and a time in seconds. */
export type SungNote = readonly [pitch: number | null, seconds: number];

const SAMPLE_RATE = 16000;

/** Make a sound like a voice: each note has overtones. Different notes
 * are sung in one breath. At a silence and between equal notes, the start and the end are soft. */
export function sing(notes: readonly SungNote[], vibrato = 0): Sound {
  const samples: number[] = [];
  let phase = 0;
  for (const [place, [pitch, seconds]] of notes.entries()) {
    const [before, after] = [notes[place - 1]?.[0] ?? null, notes[place + 1]?.[0] ?? null];
    const isSoftStart = before === null || before === pitch;
    const isSoftEnd = after === null || after === pitch;
    const count = Math.round(seconds * SAMPLE_RATE);
    for (let index = 0; index < count; index++) {
      const time = index / SAMPLE_RATE;
      const now = (pitch ?? 0) + vibrato * Math.sin(2 * Math.PI * 5.5 * time);
      phase += (2 * Math.PI * 440 * 2 ** ((now - 69) / 12)) / SAMPLE_RATE;
      const level = pitch === null ? 0 : 0.3 * Math.min(1, isSoftStart ? time / 0.02 : 1, isSoftEnd ? (seconds - time) / 0.03 : 1);
      samples.push(level * (Math.sin(phase) + 0.6 * Math.sin(2 * phase) + 0.3 * Math.sin(3 * phase)));
    }
  }
  // The search looks a little past each moment.
  samples.push(...new Array<number>(SAMPLE_RATE / 10).fill(0));
  return { samples: Float32Array.from(samples), sampleRate: SAMPLE_RATE };
}

/** An input without a microphone, which cannot read files. */
export const noSoundInput: SoundInput = {
  canRecord: false,
  record: () => Promise.reject(new Error("There is no microphone.")),
  read: () => Promise.reject(new Error("There are no files.")),
};
