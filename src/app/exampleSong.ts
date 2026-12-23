// The song that a new user finds: short, with linked sections and free notes.

import { createInstrument } from "../instruments/instrument.ts";
import { applyCommand, createSong } from "../song/commands.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";

/** A note as [start in beats, length in beats, pitch]. */
type ShortNote = readonly [start: number, length: number, pitch: number];

/** Write a chord as notes that sound together. */
function chord(start: number, length: number, pitches: readonly number[]): ShortNote[] {
  return pitches.map((pitch) => [start, length, pitch]);
}

const C_MAJOR = [60, 64, 67];
const G_MAJOR = [59, 62, 67];
const F_MAJOR = [57, 60, 65];

/** Bars 1 and 2 of each track become sections. */
const MELODY: ShortNote[] = [
  [0, 1, 72], [1, 1, 74], [2, 2, 76], [4, 1, 74], [5, 1, 72], [6, 2, 67],
  [8, 1.5, 69], [9.5, 0.5, 71], [10, 2, 72], [12, 1, 76], [13, 1, 74], [14, 2, 74],
  [24, 1, 69], [25, 1, 72], [26, 2, 71], [28, 4, 72],
];
const CHORDS: ShortNote[] = [
  ...chord(0, 1.5, C_MAJOR), ...chord(2, 1.5, C_MAJOR),
  ...chord(4, 1.5, G_MAJOR), ...chord(6, 1.5, G_MAJOR),
  ...chord(24, 3.5, F_MAJOR), ...chord(28, 4, C_MAJOR),
];
const BASS: ShortNote[] = [
  [0, 2, 36], [2, 1, 36], [3, 1, 40], [4, 2, 43], [6, 1, 43], [7, 1, 38],
  [24, 4, 41], [28, 4, 36],
];

/** Make the commands that add a track with its own instrument, which has the same id. */
function track(id: string, presetId: string, name: string): SongCommand[] {
  return [
    { type: "addInstrument", instrument: { ...createInstrument(id, presetId), name } },
    { type: "addTrack", trackId: id, instrumentId: id },
  ];
}

/** Make the command that writes notes on a track. */
function write(trackId: string, notes: readonly ShortNote[]): SongCommand {
  const newNotes: NewNote[] = notes.map(([start, length, pitch], index) => ({
    id: `${trackId}-${index}`,
    pitch,
    start: start * TICKS_PER_BEAT,
    length: length * TICKS_PER_BEAT,
    velocity: 0.8,
  }));
  return { type: "addNotes", trackId, notes: newNotes };
}

/** Make a song of 8 bars: section A is the accompaniment, section B the melody. */
export function createExampleSong(): Song {
  const commands: SongCommand[] = [
    ...track("melody", "flute", "Lonely flute"),
    ...track("chords", "electric-piano", "Warm keys"),
    ...track("bass", "round-bass", "Round bass"),
    write("melody", MELODY),
    write("chords", CHORDS),
    write("bass", BASS),
    {
      type: "createSection",
      sectionId: "a",
      placementId: "a-1",
      trackIds: ["chords", "bass"],
      bar: 0,
      bars: 2,
    },
    { type: "createSection", sectionId: "b", placementId: "b-1", trackIds: ["melody"], bar: 0, bars: 2 },
    { type: "placeSection", sectionId: "a", placementId: "a-2", bar: 2 },
    { type: "placeSection", sectionId: "a", placementId: "a-3", bar: 4 },
    { type: "placeSection", sectionId: "b", placementId: "b-2", bar: 4 },
  ];
  return commands.reduce(applyCommand, createSong({ title: "Example", bars: 8 }));
}
