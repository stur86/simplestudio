// The examples that compare two or more versions of the same music.

import type { Song, TrackScale } from "../song/model.ts";
import { BASS_IDEAS, CHORD_PATTERNS, writeIdea } from "./accompaniment.ts";
import { createExample } from "./createExample.ts";
import { hitsOf } from "./drumPatterns.ts";
import type { Hit } from "./drumPatterns.ts";
import { createBookExample } from "./exampleSong.ts";
import { chordsOfScale, FIRST_SCALE } from "./harmony.ts";
import type { PartId } from "./parts.ts";
import type { ShortNote } from "./writing.ts";

/** One version of an example. */
export interface Variant {
  readonly name: string;
  /** What to listen for. */
  readonly text: string;
  readonly createSong: () => Song;
}

/** An example with versions. */
export interface VariantExample {
  readonly title: string;
  /** The parts to show, from the top down. */
  readonly parts: readonly PartId[];
  readonly variants: readonly Variant[];
}

const BEATS = 4;

/** Write some chords of a scale, by their places in it, one for each bar. */
function chordNotes(degrees: readonly number[], pattern = "held", scale: TrackScale = FIRST_SCALE): ShortNote[] {
  const chords = chordsOfScale(scale);
  const idea = CHORD_PATTERNS.find(({ id }) => id === pattern)!;
  return writeIdea(idea, degrees.map((degree) => chords[degree]!), BEATS, scale);
}

/** Write a bass line on some chords. */
function bassNotes(degrees: readonly number[], pattern: string, scale: TrackScale = FIRST_SCALE): ShortNote[] {
  const chords = chordsOfScale(scale);
  const idea = BASS_IDEAS.find(({ id }) => id === pattern)!;
  return writeIdea(idea, degrees.map((degree) => chords[degree]!), BEATS, scale);
}

/** Write notes one after the other from [length, pitch]; a null pitch is a rest. */
function line(...notes: readonly (readonly [length: number, pitch: number | null])[]): ShortNote[] {
  let start = 0;
  return notes.flatMap(([length, pitch]): ShortNote[] => {
    const note: ShortNote[] = pitch === null ? [] : [[start, length, pitch]];
    start += length;
    return note;
  });
}

/** Move notes to a later bar. */
function atBar(bar: number, notes: readonly ShortNote[]): ShortNote[] {
  return notes.map(([start, length, pitch]) => [start + bar * BEATS, length, pitch]);
}

/** The same tune in both scales: only the third, sixth and seventh notes are different. */
function tuneIn(type: "major" | "minor"): Song {
  const steps = type === "major" ? [0, 2, 4, 5, 7, 9, 11, 12] : [0, 2, 3, 5, 7, 8, 10, 12];
  const at = (index: number) => 69 + steps[index]!;
  const scale = { root: 9, type };
  return createExample({
    bars: 4,
    tempo: 100,
    chords: chordNotes([0, 3, 4, 0], "held", scale),
    melody: line(
      [1, at(0)], [1, at(1)], [2, at(2)],
      [1, at(5)], [1, at(4)], [2, at(3)],
      [1, at(4)], [1, at(6) - 12], [2, at(1)],
      [1, at(2)], [1, at(1)], [2, at(0)],
    ),
  });
}

/** Major against minor. */
export const MAJOR_OR_MINOR: VariantExample = {
  title: "One tune, two scales",
  parts: ["melody", "chords"],
  variants: [
    { name: "Major", text: "A major. Bright and settled.", createSong: () => tuneIn("major") },
    { name: "Minor", text: "A minor. Three of the seven notes are one step lower, and the light goes out.", createSong: () => tuneIn("minor") },
  ],
};

/** The same up and down, with notes of the scale and with others. */
function wandering(pitches: readonly number[]): Song {
  return createExample({
    bars: 2,
    tempo: 100,
    chords: [[0, 8, 57], [0, 8, 64]],
    melody: pitches.map((pitch, index): ShortNote => [index, 1, pitch]),
  });
}

/** Notes from a scale against any notes. */
export const IN_OR_OUT: VariantExample = {
  title: "Eight notes without a plan",
  parts: ["melody"],
  variants: [
    { name: "From one scale", text: "All eight notes belong to A minor. It's no masterpiece, but it hangs together.", createSong: () => wandering([69, 74, 72, 76, 71, 67, 72, 69]) },
    { name: "From all twelve", text: "The same ups and downs, with notes from anywhere on the keyboard.", createSong: () => wandering([69, 75, 73, 76, 70, 66, 72, 68]) },
  ],
};

/** The chords of the example song: Am, F, C, G. */
const LOOP = [0, 5, 2, 6];

/** Make an example with a melody on the usual chords. */
function melodyOnLoop(melody: ShortNote[]): Song {
  return createExample({ bars: 4, tempo: 105, chords: chordNotes(LOOP), melody });
}

/** A melody that becomes better in three steps. */
export const MELODY_STEPS: VariantExample = {
  title: "A melody in three steps",
  parts: ["melody", "chords"],
  variants: [
    {
      name: "1. Chord notes",
      text: "Each bar uses only the three notes of its chord. Safe, but it sounds like an exercise.",
      createSong: () =>
        melodyOnLoop(
          line(
            [1, 69], [1, 72], [2, 76],
            [1, 77], [1, 72], [2, 69],
            [1, 72], [1, 76], [2, 79],
            [1, 74], [1, 71], [2, 74],
          ),
        ),
    },
    {
      name: "2. Steps between",
      text: "Neighbouring notes of the scale fill the jumps, so the line begins to flow.",
      createSong: () =>
        melodyOnLoop(
          line(
            [1, 69], [0.5, 71], [0.5, 72], [2, 76],
            [1, 77], [0.5, 76], [0.5, 74], [2, 72],
            [1, 72], [0.5, 74], [0.5, 76], [2, 79],
            [1, 74], [0.5, 72], [0.5, 71], [2, 74],
          ),
        ),
    },
    {
      name: "3. An idea and a gap",
      text: "One short idea comes back with a different ending each time, and every bar stops to breathe.",
      createSong: () =>
        melodyOnLoop(
          line(
            [0.5, 69], [0.5, 71], [1, 72], [1.5, 76], [0.5, null],
            [0.5, 69], [0.5, 71], [1, 72], [1.5, 77], [0.5, null],
            [0.5, 72], [0.5, 74], [1, 76], [1.5, 79], [0.5, null],
            [1, 74], [1.5, 71], [1.5, null],
          ),
        ),
    },
  ],
};

/** The same chords, played in each way that the book offers. */
export const FOUR_PATTERNS: VariantExample = {
  title: "The same chords, four ways",
  parts: ["chords"],
  variants: [
    ["held", "Held", "Each chord lasts for the whole bar. It leaves the most room for everything else."],
    ["on-beat", "On the beat", "The chord repeats on every beat and pushes the music forward."],
    ["off-beat", "Between the beats", "Short chords in the gaps. The music starts to bounce."],
    ["broken", "Broken", "The notes come one at a time, like a guitar or a harp."],
  ].map(([id, name, text]) => ({
    name: name!,
    text: text!,
    createSong: () =>
      createExample({ bars: 4, tempo: 105, chords: chordNotes(LOOP, id), bass: bassNotes(LOOP, "held") }),
  })),
};

/** Section A of the example with a form: four bars. */
const A = {
  drums: { kick: "x...x...", snare: "..x...x.", closedHat: "xxxxxxxx" },
  chords: chordNotes(LOOP, "on-beat"),
  bass: bassNotes(LOOP, "beats"),
  melody: line(
    [0.5, 69], [0.5, 71], [1, 72], [1.5, 76], [0.5, null],
    [0.5, 69], [0.5, 71], [1, 72], [1.5, 77], [0.5, null],
    [0.5, 72], [0.5, 74], [1, 76], [1.5, 79], [0.5, null],
    [1, 74], [1.5, 71], [1.5, null],
  ),
};

/** Section B: other chords that do not begin at home, fewer drums, longer and higher notes. */
const B = {
  drums: { kick: "x.......", closedHat: "x.x.x.x." },
  chords: chordNotes([5, 6, 0, 6], "broken"),
  bass: bassNotes([5, 6, 0, 6], "held"),
  melody: line([3, 81], [1, 79], [3, 79], [1, 77], [3, 76], [1, 74], [3, 74], [1, null]),
};

/** Put sections of four bars one after the other. */
function songOfSections(sections: readonly (typeof A | typeof B)[]): Song {
  const all = (part: "chords" | "bass" | "melody") =>
    sections.flatMap((section, index) => atBar(4 * index, section[part]));
  const drums = sections.flatMap((section, index): Hit[] =>
    hitsOf(section.drums, BEATS, 4).map(({ row, start }) => ({ row, start: start + index * 4 * 96 })),
  );
  return createExample({
    bars: 4 * sections.length,
    tempo: 120,
    drums,
    chords: all("chords"),
    bass: all("bass"),
    melody: all("melody"),
  });
}

/** One section four times, and the same with a contrast. */
export const LOOP_OR_FORM: VariantExample = {
  title: "A loop, and a piece",
  parts: ["drums", "chords", "bass", "melody"],
  variants: [
    { name: "A A A A", text: "Four bars, four times. By the third time you've stopped listening.", createSong: () => songOfSections([A, A, A, A]) },
    { name: "A A B A", text: "The third section is different: new chords, fewer drums, longer notes. When A returns, it feels like coming home.", createSong: () => songOfSections([A, A, B, A]) },
  ],
};

/** Sounds that go together. The drums have the same sound in each set. */
export interface SoundSet {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly presets: Readonly<Record<"chords" | "bass" | "melody", string>>;
}

/** The sets that the book offers. */
export const SOUND_SETS: readonly SoundSet[] = [
  { id: "band", name: "Small band", text: "Electric piano, round bass and flute: the sounds this book started you with.", presets: { chords: "electric-piano", bass: "round-bass", melody: "flute" } },
  { id: "chip", name: "Old console", text: "Simple waves, like an 8-bit game. Everything is clear, even on small speakers.", presets: { chords: "8-bit-pulse", bass: "8-bit-triangle", melody: "8-bit-square" } },
  { id: "orchestra", name: "Orchestra", text: "Strings, plucked bass and brass. The same notes, but now they're on a mountain top.", presets: { chords: "string-section", bass: "plucked-bass", melody: "brass-section" } },
  { id: "dream", name: "Dream", text: "A soft pad and a music box. The loop turns into a lullaby.", presets: { chords: "warm-pad", bass: "sub-bass", melody: "music-box" } },
  { id: "synth", name: "Night drive", text: "Synthesizers all round. Give it neon lights and a car chase.", presets: { chords: "glass-pad", bass: "synth-bass", melody: "saw-lead" } },
];

/** The example song with different sounds. */
export const SAME_SONG_OTHER_SOUNDS: VariantExample = {
  title: "Same notes, different sounds",
  parts: ["melody", "chords", "bass", "drums"],
  variants: SOUND_SETS.map(({ name, text, presets }) => ({
    name,
    text,
    createSong: () => createBookExample(presets),
  })),
};
