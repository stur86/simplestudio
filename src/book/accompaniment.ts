// Ways to play the chords, bass lines that follow them, and simple melodies on them. Pure
// functions only.

import type { BarRange } from "../editor/geometry.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song, TrackScale } from "../song/model.ts";
import {
  bassPitch,
  chordsOfScale,
  chordSteps,
  FIRST_SCALE,
  readChords,
  readerScale,
  scaleTypeOf,
  voicing,
} from "./harmony.ts";
import type { KeyChord } from "./harmony.ts";
import { fillBars, notesIn, toNotes } from "./writing.ts";
import type { ShortNote } from "./writing.ts";

/** One bar to write. */
interface BarFacts {
  chord: KeyChord;
  beats: number;
  /** Counts from 0 in the bars that are written together. */
  index: number;
  isLast: boolean;
  scale: TrackScale;
}

/** A way to write one bar on its chord. The starts count from the start of the bar. */
export interface PartIdea {
  readonly id: string;
  /** The style and the mood, for the list on the screen. */
  readonly name: string;
  readonly write: (bar: BarFacts) => ShortNote[];
}

/** Make a list from a function of the index. */
function times<T>(count: number, make: (index: number) => T): T[] {
  return Array.from({ length: count }, (_, index) => make(index));
}

/** The order of the notes of a broken chord, for each half beat. */
const BROKEN_ORDER = { even: [0, 1, 2, 1], three: [0, 1, 2, 1, 2, 1] };

/** Ways to play the chords. */
export const CHORD_PATTERNS: readonly PartIdea[] = [
  {
    id: "held",
    name: "Held: calm, spacious",
    write: ({ chord, beats }) => voicing(chord).map((pitch) => [0, beats, pitch]),
  },
  {
    id: "on-beat",
    name: "On the beat: steady, determined",
    write: ({ chord, beats }) =>
      times(beats, (beat) => voicing(chord).map((pitch): ShortNote => [beat, 0.75, pitch])).flat(),
  },
  {
    id: "off-beat",
    name: "Between the beats: playful, bouncy",
    write: ({ chord, beats }) =>
      times(beats, (beat) => voicing(chord).map((pitch): ShortNote => [beat + 0.5, 0.25, pitch])).flat(),
  },
  {
    id: "broken",
    name: "Broken: flowing, dreamy",
    write: ({ chord, beats }) => {
      const voices = voicing(chord);
      const order = beats === 3 ? BROKEN_ORDER.three : BROKEN_ORDER.even;
      return times(2 * beats, (step) => [step / 2, 0.5, voices[order[step % order.length]!]!]);
    },
  },
];

/** Bass lines, which need only the chords. */
export const BASS_IDEAS: readonly PartIdea[] = [
  {
    id: "held",
    name: "One long note: calm",
    write: ({ chord, beats }) => [[0, beats, bassPitch(chord)]],
  },
  {
    id: "beats",
    name: "On every beat: steady",
    write: ({ chord, beats }) => times(beats, (beat) => [beat, 0.75, bassPitch(chord)]),
  },
  {
    id: "driving",
    name: "On every half beat: battle, chase",
    write: ({ chord, beats }) => times(2 * beats, (step) => [step / 2, 0.5, bassPitch(chord)]),
  },
  {
    id: "fifth",
    name: "Root and fifth: folk, march",
    write: ({ chord, beats }) => {
      const root = bassPitch(chord);
      const change = Math.ceil(beats / 2);
      return [
        [0, change, root],
        [change, beats - change, root + chord.chord.steps[2]!],
      ];
    },
  },
  {
    id: "octaves",
    name: "Root and octave: dance, races",
    write: ({ chord, beats }) =>
      times(2 * beats, (step) => [step / 2, 0.5, bassPitch(chord) + (step % 2) * 12]),
  },
];

/** The lowest note of a melody idea: a little above the chords. */
const LOWEST_MELODY_NOTE = 67;

/** Give the notes of a chord for a melody, from low to high. Those of the scale come first. */
function melodyTones({ chord, scale }: BarFacts): number[] {
  const inScale = scaleTypeOf(scale).steps.map((step) => (step + scale.root) % 12);
  const all = chordSteps(chord);
  // A small scale does not have all the notes of the chord.
  const fitting = all.filter((step) => inScale.includes(step));
  return (fitting.length > 0 ? fitting : all)
    .map((step) => LOWEST_MELODY_NOTE + ((step - LOWEST_MELODY_NOTE + 120) % 12))
    .sort((a, b) => a - b);
}

/** Give one note of a list that can have fewer than three. */
function toneAt(tones: readonly number[], index: number): number {
  return tones[Math.min(index, tones.length - 1)]!;
}

/** Melodies to change: two bars that repeat, on the notes of each chord. */
export const MELODY_IDEAS: readonly PartIdea[] = [
  {
    id: "sparse",
    name: "Few notes: calm, night",
    write: (bar) => {
      const tones = melodyTones(bar);
      if (bar.index % 2 === 0) return [[0, bar.beats - 0.5, toneAt(tones, 2)]];
      return [[1, bar.beats - 1.5, toneAt(tones, 1)]];
    },
  },
  {
    id: "rise",
    name: "Up, then an answer: adventure",
    write: (bar) => {
      const tones = melodyTones(bar);
      const { beats } = bar;
      if (bar.isLast) return [[0, beats - 1, toneAt(tones, 0)]];
      if (bar.index % 2 === 1) return [[0, 1, toneAt(tones, 2)], [1, beats - 1.5, toneAt(tones, 1)]];
      return [
        [0, 0.5, toneAt(tones, 0)],
        [0.5, 0.5, toneAt(tones, 1)],
        [1, beats - 1, toneAt(tones, 2)],
      ];
    },
  },
  {
    id: "busy",
    name: "Short notes: action, chase",
    write: (bar) => {
      const tones = melodyTones(bar);
      if (bar.isLast) return [[0, 0.5, toneAt(tones, 2)], [0.5, 0.5, toneAt(tones, 1)], [1, 0.5, toneAt(tones, 0)]];
      const run = [0, 2, 1, 2, 0, 1, 2].slice(0, 2 * bar.beats - 1);
      return run.map((tone, step) => [step / 2, 0.5, toneAt(tones, tone)]);
    },
  },
];

/** Write an idea on some chords, one for each bar. A bar without a chord stays empty. */
export function writeIdea(
  idea: PartIdea,
  chords: readonly (KeyChord | null)[],
  beats: number,
  scale: TrackScale,
): ShortNote[] {
  return chords.flatMap((chord, index) =>
    chord === null
      ? []
      : idea
          .write({ chord, beats, index, isLast: index === chords.length - 1, scale })
          .map(([start, length, pitch]): ShortNote => [start + index * beats, length, pitch]),
  );
}

/** Give the chord to write on for each bar. Where the reader has none, it is the home chord. */
function chordsToFollow(song: Song, { from, to }: BarRange): KeyChord[] {
  const home = chordsOfScale(readerScale(song) ?? FIRST_SCALE)[0]!;
  return readChords(song)
    .slice(from, to)
    .map((bar) => bar?.chord ?? home);
}

/** Write a bass or melody idea on the chords of the reader. */
export function ideaNotes(song: Song, idea: PartIdea, bars: BarRange): ShortNote[] {
  const scale = readerScale(song) ?? FIRST_SCALE;
  return writeIdea(idea, chordsToFollow(song, bars), song.beatsPerBar, scale);
}

/** Tell how the reader plays the chords in some bars. Without chords, it is the first way. */
export function patternOf(song: Song, bars: BarRange): PartIdea {
  const chords = readChords(song);
  const bar = chords.findIndex((chord, index) => index >= bars.from && index < bars.to && chord?.chord);
  const chord = chords[bar]?.chord;
  if (!chord) return CHORD_PATTERNS[0]!;
  const keys = (notes: readonly { start: number; pitch: number; length: number }[]) =>
    notes.map(({ start, pitch, length }) => `${start}/${pitch}/${length}`).sort().join(" ");
  const present = keys(notesIn(song, "chords", { from: bar, to: bar + 1 }));
  const scale = readerScale(song) ?? FIRST_SCALE;
  const found = CHORD_PATTERNS.find(
    (idea) => keys(toNotes(song, writeIdea(idea, [chord], song.beatsPerBar, scale), () => "", bar)) === present,
  );
  return found ?? CHORD_PATTERNS[0]!;
}

/** Make the commands that write chords in some bars, one for each bar. */
export function writeChords(
  song: Song,
  bars: BarRange,
  chords: readonly (KeyChord | null)[],
  pattern: PartIdea,
  newId: () => string,
): SongCommand[] {
  const scale = readerScale(song) ?? FIRST_SCALE;
  return fillBars(song, "chords", bars, writeIdea(pattern, chords, song.beatsPerBar, scale), newId);
}
