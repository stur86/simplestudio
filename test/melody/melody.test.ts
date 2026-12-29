// Tests the way from a sound to a melody, with made sounds.
import { describe, expect, test } from "bun:test";
import { cleanMelody, findTuning, guessScale, guessTempo, heardInTicks, tuneNotes } from "../../src/melody/cleanMelody.ts";
import type { CleanOptions } from "../../src/melody/cleanMelody.ts";
import { findNotes } from "../../src/melody/heardNotes.ts";
import type { HeardNote } from "../../src/melody/heardNotes.ts";
import { trackPitch } from "../../src/melody/pitchTrack.ts";
import { sing } from "./sounds.ts";
import type { SungNote } from "./sounds.ts";

const C_MAJOR = { root: 0, type: "major" };
/** At this tempo, a beat is half a second and has 24 ticks. */
const options: CleanOptions = { tempo: 120, scale: null, grid: null, simplify: false };
/** Make notes that follow each other. */
function line(...notes: readonly SungNote[]): HeardNote[] {
  let time = 0;
  return notes.flatMap(([pitch, seconds]) => {
    const start = time;
    time += seconds;
    return pitch === null ? [] : [{ pitch, start, end: time }];
  });
}
const listen = async (notes: readonly SungNote[], vibrato?: number) => findNotes(await trackPitch(sing(notes, vibrato)));
const short = (notes: ReturnType<typeof cleanMelody>) => notes.map(({ pitch, start, length }) => [pitch, start, length]);

describe("the pitch", () => {
  test("is found from low to high notes, with less than a fifth of a semitone of error", async () => {
    for (const pitch of [38, 45.3, 57, 69, 76.5, 88, 95]) {
      const frames = await trackPitch(sing([[pitch, 0.3]]));
      expect(frames[12]!.pitch, String(pitch)).toBeWithin(pitch - 0.2, pitch + 0.2);
    }
  });

  test("is absent in silence and in noise", async () => {
    let seed = 1;
    const noise = Float32Array.from({ length: 8000 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5);
    for (const samples of [new Float32Array(8000), noise]) {
      const frames = await trackPitch({ samples, sampleRate: 16000 });
      expect(frames.length).toBeGreaterThan(20);
      expect(frames.filter(({ pitch }) => pitch !== null).length).toBeLessThan(3);
    }
    expect(await trackPitch({ samples: new Float32Array(10), sampleRate: 16000 })).toEqual([]);
  });
});

describe("the notes", () => {
  test("are divided at a change of pitch, at a silence and at a new start", async () => {
    const notes = await listen([[60, 0.4], [62, 0.4], [62, 0.4], [null, 0.3], [67, 0.5]]);
    expect(notes.map(({ pitch }) => Math.round(pitch))).toEqual([60, 62, 62, 67]);
    for (const [index, start] of [0, 0.4, 0.8, 1.5].entries()) {
      expect(Math.abs(notes[index]!.start - start), String(index)).toBeLessThan(0.05);
    }
  });

  test("a vibrato does not divide a note", async () => {
    const notes = await listen([[64, 1.2]], 0.4);
    expect(notes).toHaveLength(1);
    expect(Math.round(notes[0]!.pitch)).toBe(64);
  });

  /** Make frames of 0.01 seconds with one level. */
  const framesOf = (...pitches: (number | null)[]) => pitches.map((pitch) => ({ pitch, level: pitch === null ? 0 : 0.1 }));
  const hold = (pitch: number | null, count: number) => new Array<number | null>(count).fill(pitch);

  // These two are from a real recording of a hum.
  test("a voice that slides into a note, and goes past it, sings one note", () => {
    const slide = Array.from({ length: 10 }, (_, index) => 56.4 - index * 0.1);
    const notes = findNotes(framesOf(...hold(null, 5), ...hold(56.5, 15), ...slide, ...hold(55.5, 10), ...hold(56.1, 25)));
    expect(notes).toHaveLength(1);
    expect(Math.round(notes[0]!.pitch)).toBe(56);
    expect(notes[0]!.end - notes[0]!.start).toBeCloseTo(0.6);
  });

  test("a wrong octave at the start of a hum is not a note", () => {
    const notes = findNotes(framesOf(...hold(null, 5), ...hold(63, 5), ...hold(50.8, 30)));
    expect(notes.map(({ pitch }) => pitch)).toEqual([50.8]);
  });
});

describe("the corrections", () => {
  test("someone who sings a little too high all the time is corrected", () => {
    const notes = line([60.4, 1], [62.35, 1], [64.45, 1]);
    expect(findTuning(notes)).toBeCloseTo(0.4);
    expect(tuneNotes(notes).map(({ pitch }) => Math.round(pitch))).toEqual([60, 62, 64]);
    expect(findTuning([])).toBe(0);
  });

  test("two short notes, one of them outside the scale, become one longer note", () => {
    const notes = line([60, 0.25], [61, 0.25], [64, 0.5]);
    const all = { ...options, scale: C_MAJOR, grid: 12, simplify: true };
    expect(short(cleanMelody(notes, all))).toEqual([[60, 0, 24], [64, 24, 24]]);
    // Without this step, the scale moves the note, but it stays its own note.
    expect(cleanMelody(notes, { ...all, simplify: false })).toHaveLength(3);
    // Without a scale, nothing tells that one is wrong.
    expect(cleanMelody(notes, { ...all, scale: null })).toHaveLength(3);
  });

  test("an error in the middle of a note does not divide it", () => {
    const notes = line([60, 0.4], [61, 0.1], [60, 0.5]);
    expect(short(cleanMelody(notes, { ...options, simplify: true }))).toEqual([[60, 0, 48]]);
  });

  test("two notes of the scale stay, also a semitone apart, and so do repeated notes", () => {
    const notes = line([64, 0.25], [65, 0.25], [65, 0.25]);
    expect(cleanMelody(notes, { ...options, scale: C_MAJOR, simplify: true })).toHaveLength(3);
  });

  test("notes far apart in time stay two notes", () => {
    const notes = line([60, 0.25], [null, 0.5], [61, 0.25]);
    expect(cleanMelody(notes, { ...options, scale: C_MAJOR, simplify: true })).toHaveLength(2);
  });

  test("the scale moves a note to its nearest note", () => {
    const moved = (pitch: number) => cleanMelody(line([pitch, 1]), { ...options, scale: C_MAJOR })[0]!.pitch;
    expect([60.8, 61.2, 65.9, 66.1].map(moved)).toEqual([60, 62, 65, 67]);
  });

  test("the grid moves starts and ends, and has one note at each place", () => {
    const notes = line([60, 0.27], [62, 0.21], [64, 0.05], [65, 0.5]);
    expect(short(cleanMelody(notes, { ...options, grid: 12 }))).toEqual([[60, 0, 12], [62, 12, 12], [65, 24, 24]]);
  });

  test("the heard notes are in line with the melody, also if its first note was removed", () => {
    const notes = line([50, 0.05], [null, 0.45], [60.2, 0.5]);
    const all = { ...options, simplify: true };
    expect(cleanMelody(notes, all)[0]!.start).toBe(0);
    const heard = heardInTicks(notes, all);
    expect(heard[0]!.start).toBeCloseTo(-24);
    expect(heard[1]).toEqual({ pitch: 60.2, start: 0, length: 24 });
  });

  test("the melody starts at 0, and no notes give no melody", () => {
    expect(cleanMelody(line([null, 3], [60, 0.5]), options)[0]!.start).toBe(0);
    expect(cleanMelody([], options)).toEqual([]);
  });
});

describe("the guesses", () => {
  test("the scale is the key of well-known melodies, also of a part that does not end at home", () => {
    const keyOf = (...list: number[]) => guessScale(line(...list.map((pitch) => [pitch, 0.4] as const)));
    // The start of "Frère Jacques", "Twinkle, Twinkle", "Ode to Joy" and "Greensleeves".
    expect(keyOf(60, 62, 64, 60, 60, 62, 64, 60, 64, 65, 67, 67)).toEqual(C_MAJOR);
    expect(keyOf(60, 60, 67, 67, 69, 69, 67, 67, 65, 65, 64, 64, 62, 62, 60)).toEqual(C_MAJOR);
    expect(keyOf(64, 64, 65, 67, 67, 65, 64, 62, 60, 60, 62, 64, 64, 62, 62)).toEqual(C_MAJOR);
    expect(keyOf(69, 72, 74, 76, 77, 76, 74, 71, 67, 69, 71, 72, 69, 69)).toEqual({ root: 9, type: "minor" });
  });

  test("the scale has the notes and ends at home", () => {
    const pitches = (list: number[]) => line(...list.map((pitch) => [pitch, 0.4] as const));
    expect(guessScale(pitches([60, 62, 64, 65, 67, 69, 71, 72]))).toEqual(C_MAJOR);
    expect(guessScale(pitches([69, 71, 72, 74, 76, 77, 79, 69]))).toEqual({ root: 9, type: "minor" });
    // A short wrong note is less important than the others.
    expect(guessScale(line([60, 0.5], [64, 0.5], [65, 0.5], [71, 0.5], [73, 0.1], [62, 0.5], [60, 0.5]))).toEqual(C_MAJOR);
    expect(guessScale([])).toBeNull();
  });

  test("the tempo puts the starts on half beats, and stays near to that of the song", () => {
    const beat = 60 / 96;
    const notes = line([60, beat], [62, beat / 2], [64, beat / 2], [65, beat], [67, beat * 2], [60, beat]);
    expect(guessTempo(notes, 110)).toBe(96);
    expect(guessTempo(notes.slice(0, 2), 110)).toBe(110);
  });
});

test("a sung melody with errors becomes the melody that the singer meant", async () => {
  // C C E G, a quarter of a semitone too high. The second C begins too high.
  const heard = await listen([[60.25, 0.45], [null, 0.05], [61.2, 0.2], [60.25, 0.3], [64.2, 0.5], [67.3, 1]], 0.15);
  const notes = tuneNotes(heard);
  const melody = cleanMelody(notes, { tempo: 120, scale: C_MAJOR, grid: 12, simplify: true });
  expect(short(melody)).toEqual([[60, 0, 24], [60, 24, 24], [64, 48, 24], [67, 72, 48]]);
});
