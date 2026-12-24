// Drum patterns for the examples and the ideas of the book, and what the reader can do with
// whole bars. Pure functions only.

import type { BarRange } from "../editor/geometry.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { BeatsPerBar, Song } from "../song/model.ts";
import { barTicks, flattenSong, songTicks } from "../song/query.ts";

/** The rows of a drum part, from the lowest one up, as in `FIRST_DRUMS`. */
export const DRUM = { kick: 0, snare: 1, closedHat: 2, openHat: 3 } as const;

/** The name of one drum. */
type DrumName = keyof typeof DRUM;

/** One hit, in ticks from the start of the pattern. */
export interface Hit {
  row: number;
  start: number;
}

/** Hits of one bar as text for each drum. Each character is half a beat; "x" is a hit. */
export type Pattern = Readonly<Partial<Record<DrumName, string>>>;

/** A pattern that the reader can start from. */
export interface DrumIdea {
  readonly id: string;
  /** The mood, for the list on the screen. */
  readonly name: string;
  readonly beatsPerBar: BeatsPerBar;
  readonly pattern: Pattern;
}

/** Ideas for each number of beats. */
export const DRUM_IDEAS: readonly DrumIdea[] = [
  {
    id: "steady",
    name: "Steady: adventure, most songs",
    beatsPerBar: 4,
    pattern: { kick: "x...x...", snare: "..x...x.", closedHat: "xxxxxxxx" },
  },
  {
    id: "calm",
    name: "Calm: night, exploration",
    beatsPerBar: 4,
    pattern: { kick: "x.......", snare: "....x...", closedHat: "x.x.x.x." },
  },
  {
    id: "dance",
    name: "Dance: races, menus",
    beatsPerBar: 4,
    pattern: { kick: "x.x.x.x.", snare: "..x...x.", openHat: ".x.x.x.x" },
  },
  {
    id: "driving",
    name: "Driving: battle, chase",
    beatsPerBar: 4,
    pattern: { kick: "x..xx...", snare: "..x...x.", closedHat: "xxxxxxxx" },
  },
  {
    id: "waltz",
    name: "Waltz: ballroom, fairy tale",
    beatsPerBar: 3,
    pattern: { kick: "x.....", snare: "..x.x.", closedHat: "x.x.x." },
  },
  {
    id: "slow-three",
    name: "Calm: sea, sleep",
    beatsPerBar: 3,
    pattern: { kick: "x.....", snare: "....x.", closedHat: "x.x.x." },
  },
  {
    id: "march",
    name: "March: soldiers, parade",
    beatsPerBar: 2,
    pattern: { kick: "x...", snare: "..xx", closedHat: "x.x." },
  },
  {
    id: "quick",
    name: "Quick: comedy, folk dance",
    beatsPerBar: 2,
    pattern: { kick: "x.x.", snare: ".x.x", closedHat: "xxxx" },
  },
];

/** Length of a drawn hit in ticks. A drum sounds the same with each length. */
const HIT_LENGTH = 6;

/** How hard the hits are, 0..1: the same as a drawn note. */
const VELOCITY = 0.8;

/** Give the hits of a pattern, repeated for a number of bars. */
export function hitsOf(pattern: Pattern, beatsPerBar: BeatsPerBar, bars: number): Hit[] {
  const ticks = barTicks({ beatsPerBar });
  const oneBar = Object.entries(pattern).flatMap(([name, steps]) =>
    [...steps].flatMap((step, index) =>
      step === "x" ? [{ row: DRUM[name as DrumName], start: (index * TICKS_PER_BEAT) / 2 }] : [],
    ),
  );
  return Array.from({ length: bars }, (_, bar) =>
    oneBar.map(({ row, start }) => ({ row, start: start + bar * ticks })),
  ).flat();
}

/** Make the command that writes hits on a drum track. */
export function writeHits(
  trackId: string,
  hits: readonly Hit[],
  newId: () => string,
): SongCommand {
  const notes = hits.map(
    ({ row, start }): NewNote => ({
      id: newId(),
      pitch: row,
      start,
      length: HIT_LENGTH,
      velocity: VELOCITY,
    }),
  );
  return { type: "addNotes", trackId, notes };
}

/** Make the commands that write an idea in all bars, in place of all hits of the track. */
export function ideaCommands(
  song: Song,
  trackId: string,
  { pattern, beatsPerBar }: DrumIdea,
  newId: () => string,
): SongCommand[] {
  return [
    ...removeHits(song, trackId, () => true),
    writeHits(trackId, hitsOf(pattern, beatsPerBar, song.bars), newId),
  ];
}

/** Make the commands that copy some bars over all the other bars of the track. */
export function repeatBarsCommands(
  song: Song,
  trackId: string,
  range: BarRange,
  newId: () => string,
): SongCommand[] {
  const from = range.from * barTicks(song);
  const to = range.to * barTicks(song);
  const isSource = (start: number) => start >= from && start < to;
  const source = flattenSong(song).filter(
    (note) => note.trackId === trackId && isSource(note.start),
  );
  const notes: NewNote[] = [];
  // The copies keep their distance to the source, so they can begin before the song.
  for (let shift = -from; from + shift < songTicks(song); shift += to - from) {
    if (shift === 0) continue;
    for (const { pitch, start, length, velocity } of source) {
      if (start + shift >= songTicks(song)) continue;
      notes.push({ id: newId(), pitch, start: start + shift, length, velocity });
    }
  }
  const commands = removeHits(song, trackId, (start) => !isSource(start));
  if (notes.length > 0) commands.push({ type: "addNotes", trackId, notes });
  return commands;
}

/** Tell if the reader wrote or changed hits: they are not the same as an idea in all bars. */
export function hasOwnHits(song: Song, trackId: string): boolean {
  const written = keysOf(
    flattenSong(song)
      .filter((note) => note.trackId === trackId)
      .map(({ pitch, start }) => ({ row: pitch, start })),
  );
  if (written === "") return false;
  return !DRUM_IDEAS.some(
    ({ pattern, beatsPerBar }) =>
      beatsPerBar === song.beatsPerBar &&
      keysOf(hitsOf(pattern, beatsPerBar, song.bars)) === written,
  );
}

/** Write hits as text that does not depend on their order. */
function keysOf(hits: readonly Hit[]): string {
  return hits
    .map(({ row, start }) => `${start}/${row}`)
    .sort()
    .join(" ");
}

/** Make the command that removes the hits with some starts; none if there are no hits. */
function removeHits(
  song: Song,
  trackId: string,
  mustGo: (start: number) => boolean,
): SongCommand[] {
  const noteIds = flattenSong(song)
    .filter((note) => note.trackId === trackId && mustGo(note.start))
    .map(({ noteId }) => noteId);
  return noteIds.length > 0 ? [{ type: "removeNotes", noteIds }] : [];
}
