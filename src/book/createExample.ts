// Makes the songs of the examples from short lists of notes.

import { randomId } from "../editor/randomId.ts";
import { applyCommand, createSong } from "../song/commands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { BeatsPerBar, Song } from "../song/model.ts";
import { newInstrument } from "../song/newInstruments.ts";
import { writeHits } from "./drumPatterns.ts";
import type { Hit } from "./drumPatterns.ts";
import { findPart, PARTS, startPart } from "./parts.ts";
import type { PartId } from "./parts.ts";
import { toNotes } from "./writing.ts";
import type { ShortNote } from "./writing.ts";

/** What an example contains. The song has only the parts that are here. */
export interface ExampleParts {
  bars: number;
  beatsPerBar?: BeatsPerBar;
  tempo?: number;
  drums?: readonly Hit[];
  chords?: readonly ShortNote[];
  bass?: readonly ShortNote[];
  melody?: readonly ShortNote[];
  /** Other sounds than the first ones of the parts. */
  presets?: Partial<Record<PartId, string>>;
}

/** The melody must be clear, so the chords are quiet. */
const VOLUMES: Readonly<Record<PartId, number>> = { drums: 0.6, chords: 0.5, bass: 0.8, melody: 0.8 };

/** Make a command that gives a part the sound of a preset. */
export function setSound(song: Song, id: PartId, presetId: string): SongCommand[] {
  const track = findPart(song, id);
  if (!track || track.rows) return [];
  const others = song.instruments.filter((instrument) => instrument.id !== track.instrumentId);
  const instrument = newInstrument({ ...song, instruments: others }, track.instrumentId, presetId);
  return [{ type: "updateInstrument", instrument }];
}

/** Make the song of an example. */
export function createExample(example: ExampleParts): Song {
  const { bars, beatsPerBar = 4, tempo = 110, presets = {} } = example;
  let song = createSong({ title: "Example", bars, beatsPerBar, tempo });
  const run = (commands: SongCommand[]) => (song = commands.reduce(applyCommand, song));
  for (const { id } of PARTS) {
    if (!example[id]) continue;
    run([...startPart(song, id, randomId), { type: "setMix", trackId: id, volume: VOLUMES[id] }]);
    const presetId = presets[id];
    if (presetId !== undefined) run(setSound(song, id, presetId));
    if (id === "drums") run([writeHits(id, example.drums ?? [], randomId)]);
    else run([{ type: "addNotes", trackId: id, notes: toNotes(song, example[id] ?? [], randomId) }]);
  }
  return song;
}
