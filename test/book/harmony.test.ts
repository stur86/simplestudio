// Tests the chords, the ideas and the texts for each scale of the studio.
import { describe, expect, test } from "bun:test";
import {
  BASS_IDEAS,
  CHORD_PATTERNS,
  ideaNotes,
  MELODY_IDEAS,
  patternOf,
  writeChords,
} from "../../src/book/accompaniment.ts";
import { CHORD_GUIDES, SCALE_GUIDES } from "../../src/music/guides.ts";
import {
  chordName,
  chordsOfScale,
  chordSource,
  chordSteps,
  homeChord,
  readChords,
  setReaderScale,
  voicing,
} from "../../src/book/harmony.ts";
import { createReaderSong } from "../../src/book/parts.ts";
import { chordsOfIdea, isTense, PROGRESSIONS, progressionsFor } from "../../src/book/progressions.ts";
import * as variants from "../../src/book/variants.ts";
import { fillBars, wholeSong } from "../../src/book/writing.ts";
import { CHORD_GROUPS } from "../../src/music/chords.ts";
import { SCALE_GROUPS } from "../../src/music/scales.ts";
import { applyCommand } from "../../src/song/commands.ts";
import type { SongCommand } from "../../src/song/commands.ts";
import type { BeatsPerBar, Song } from "../../src/song/model.ts";
import { expectValidSong } from "../song/songRules.ts";

const SCALES = SCALE_GROUPS.flatMap(({ scales }) => scales);
const CHORDS = CHORD_GROUPS.flatMap(({ chords }) => chords);

let count = 0;
const newId = () => `n${++count}`;
const run = (song: Song, commands: SongCommand[]) => commands.reduce(applyCommand, song);

/** A song of the reader with a scale and without notes. */
function songIn(type: string, root: number, beatsPerBar: BeatsPerBar = 4): Song {
  const song = run(createReaderSong(), [{ type: "setBeatsPerBar", beatsPerBar }]);
  return run(song, setReaderScale(song, { root, type }, newId));
}

describe("the texts", () => {
  test("there is one for each scale and chord, and no other", () => {
    expect(Object.keys(SCALE_GUIDES).sort()).toEqual(SCALES.map(({ id }) => id).sort());
    expect(Object.keys(CHORD_GUIDES).sort()).toEqual(CHORDS.map(({ id }) => id).sort());
  });
});

describe("the chords of a scale", () => {
  test("have the usual names in A minor and C major", () => {
    const names = (root: number, type: string) => chordsOfScale({ root, type }).map(chordName);
    expect(names(9, "minor")).toEqual(["Am", "B dim", "C", "Dm", "Em", "F", "G"]);
    expect(names(0, "major")).toEqual(["C", "Dm", "Em", "F", "G", "Am", "B dim"]);
    expect(names(9, "harmonic-minor")[4]).toBe("E");
  });

  test("come from a scale with seven notes that contains the small one", () => {
    for (const type of SCALES) {
      const source = chordSource(type);
      expect(source.steps).toHaveLength(7);
      // The extra note of the blues scale is in no usual scale.
      const steps = type.id === "blues" ? type.steps.filter((step) => step !== 6) : type.steps;
      expect(source.steps).toEqual(expect.arrayContaining([...steps]));
    }
  });

  test("are near each other in the accompaniment", () => {
    for (const chord of chordsOfScale({ root: 9, type: "minor" })) {
      const pitches = voicing(chord);
      expect(pitches.map((pitch) => pitch % 12).sort()).toEqual(chordSteps(chord).sort());
      expect(pitches[0]).toBeGreaterThanOrEqual(55);
      expect(pitches.at(-1)).toBeLessThan(67);
    }
  });

  test("the home chord of a scale has only its notes", () => {
    const names = Object.fromEntries(SCALES.map((type) => [type.id, homeChord(type)?.id ?? null]));
    expect(names).toMatchObject({ major: "major", minor: "minor", in: "sus4", locrian: "diminished" });
    expect(Object.keys(names).filter((id) => names[id] === null)).toEqual(["man-gong", "iwato"]);
  });
});

describe("ideas", () => {
  test("each scale has a progression that starts at home, without chords that surprise", () => {
    for (const { id: type } of SCALES) {
      const ideas = progressionsFor({ root: 2, type });
      expect(ideas.length).toBeGreaterThan(0);
      for (const idea of ideas) {
        expect(idea.degrees[0]).toBe(0);
        if (idea.id !== "dread") expect(chordsOfIdea(idea, { root: 2, type }).some(isTense)).toBe(false);
      }
    }
    const shown = new Set(SCALES.flatMap(({ id }) => progressionsFor({ root: 0, type: id })));
    expect(shown.size).toBe(PROGRESSIONS.length);
  });

  test("all patterns and lines make valid songs, in each scale and with 2, 3 and 4 beats", () => {
    for (const beats of [2, 3, 4] as const) {
      for (const { id: type } of SCALES) {
        const empty = songIn(type, 1, beats);
        const all = wholeSong(empty);
        const four = chordsOfIdea(progressionsFor({ root: 1, type })[0]!, { root: 1, type });
        const chords = [...four, ...four];
        for (const pattern of CHORD_PATTERNS) {
          const song = run(empty, writeChords(empty, all, chords, pattern, newId));
          expectValidSong(song);
          expect(readChords(song).map((bar) => chordName(bar!.chord!))).toEqual(chords.map(chordName));
          expect(patternOf(song, all)).toBe(pattern);
        }
        const song = run(empty, writeChords(empty, all, chords, CHORD_PATTERNS[0]!, newId));
        for (const [part, ideas] of [["bass", BASS_IDEAS], ["melody", MELODY_IDEAS]] as const) {
          for (const idea of ideas) {
            const notes = ideaNotes(song, idea, all);
            expect(notes.every(([, length]) => length > 0)).toBe(true);
            expectValidSong(run(song, fillBars(song, part, all, notes, newId)));
          }
        }
      }
    }
  });

  test("the examples with versions are valid, and all versions have the same length", () => {
    const examples = Object.values(variants).filter((value) => "variants" in value);
    expect(examples).toHaveLength(6);
    for (const { parts, variants: versions } of examples) {
      const songs = versions.map(({ createSong }) => createSong());
      for (const song of songs) {
        expectValidSong(song);
        for (const id of parts) expect(song.tracks.find((track) => track.id === id)!.notes).not.toEqual([]);
      }
      expect(new Set(songs.map(({ bars }) => bars)).size).toBe(1);
    }
  });
});
