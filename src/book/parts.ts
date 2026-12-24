// The reader's song. All chapters work on this one song. Each part of it is a track with a
// fixed id, so a later chapter finds what the reader wrote in an earlier one.

import { createSong } from "../song/commands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song, Track } from "../song/model.ts";
import { FIRST_DRUMS, newInstrument, rowsWithSounds } from "../song/newInstruments.ts";

/** The id of a part. It is also the id of its track, so it must never change. */
export type PartId = "drums" | "chords" | "bass" | "melody";

/** One part of the reader's song. */
export interface Part {
  readonly id: PartId;
  readonly name: string;
  /** The first sound of the part; absent for the drums, which have several. */
  readonly presetId?: string;
}

/** All parts, in the order of the book. */
export const PARTS: readonly Part[] = [
  { id: "drums", name: "Drums" },
  { id: "chords", name: "Chords", presetId: "electric-piano" },
  { id: "bass", name: "Bass", presetId: "round-bass" },
  { id: "melody", name: "Melody", presetId: "flute" },
];

/** The length that the book recommends. */
const RECOMMENDED_BARS = 8;

/** Make the empty song of a new reader. */
export function createReaderSong(): Song {
  return createSong({ title: "My song", bars: RECOMMENDED_BARS });
}

/** Find a part; undefined if the reader has not started it. */
export function findPart(song: Song, id: PartId): Track | undefined {
  return song.tracks.find((track) => track.id === id);
}

/** Make the commands that start a part. There are none if the song has it already. */
export function startPart(song: Song, id: PartId, newId: () => string): SongCommand[] {
  if (findPart(song, id)) return [];
  const { name, presetId } = PARTS.find((part) => part.id === id)!;
  // The studio shows the name, so the reader finds the parts again there.
  const rename: SongCommand = { type: "renameTrack", trackId: id, name };
  if (presetId === undefined) {
    const { rows, commands } = rowsWithSounds(song, FIRST_DRUMS, newId);
    return [...commands, { type: "addDrumTrack", trackId: id, rows }, rename];
  }
  const instrument = newInstrument(song, newId(), presetId);
  return [
    { type: "addInstrument", instrument },
    { type: "addTrack", trackId: id, instrumentId: instrument.id },
    rename,
  ];
}
