// Drum patterns for the examples and the ideas of the book, and what the reader can do with
// whole bars. Pure functions only.

import type { BarRange } from "../editor/geometry.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { BeatsPerBar, Song } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import { regionAt, wholeSong } from "./writing.ts";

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
  /** A tempo that suits it, for the reference page. */
  readonly tempo: number;
  readonly pattern: Pattern;
}

/** Ideas for each number of beats. */
export const DRUM_IDEAS: readonly DrumIdea[] = [
  {
    id: "steady",
    name: "Steady: adventure, most songs",
    beatsPerBar: 4,
    tempo: 110,
    pattern: { kick: "x...x...", snare: "..x...x.", closedHat: "xxxxxxxx" },
  },
  {
    id: "calm",
    name: "Calm: night, exploration",
    beatsPerBar: 4,
    tempo: 80,
    pattern: { kick: "x.......", snare: "....x...", closedHat: "x.x.x.x." },
  },
  {
    id: "dance",
    name: "Dance: races, menus",
    beatsPerBar: 4,
    tempo: 125,
    pattern: { kick: "x.x.x.x.", snare: "..x...x.", openHat: ".x.x.x.x" },
  },
  {
    id: "driving",
    name: "Driving: battle, chase",
    beatsPerBar: 4,
    tempo: 150,
    pattern: { kick: "x..xx...", snare: "..x...x.", closedHat: "xxxxxxxx" },
  },
  {
    id: "waltz",
    name: "Waltz: ballroom, fairy tale",
    beatsPerBar: 3,
    tempo: 120,
    pattern: { kick: "x.....", snare: "..x.x.", closedHat: "x.x.x." },
  },
  {
    id: "slow-three",
    name: "Calm: sea, sleep",
    beatsPerBar: 3,
    tempo: 80,
    pattern: { kick: "x.....", snare: "....x.", closedHat: "x.x.x." },
  },
  {
    id: "march",
    name: "March: soldiers, parade",
    beatsPerBar: 2,
    tempo: 110,
    pattern: { kick: "x...", snare: "..xx", closedHat: "x.x." },
  },
  {
    id: "quick",
    name: "Quick: comedy, folk dance",
    beatsPerBar: 2,
    tempo: 130,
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

/** Give the hits of an idea in some bars of a song. */
function hitsInBars({ pattern, beatsPerBar }: DrumIdea, { from, to }: BarRange): Hit[] {
  const offset = from * barTicks({ beatsPerBar });
  return hitsOf(pattern, beatsPerBar, to - from).map(({ row, start }) => ({ row, start: start + offset }));
}

/** Tell if a tick is in some bars. */
function isInBars(song: Song, { from, to }: BarRange, start: number): boolean {
  return start >= from * barTicks(song) && start < to * barTicks(song);
}

/** Make the commands that write an idea in some bars, in place of all hits there. */
export function ideaCommands(
  song: Song,
  trackId: string,
  idea: DrumIdea,
  newId: () => string,
  bars: BarRange = wholeSong(song),
): SongCommand[] {
  return [
    ...removeHits(song, trackId, (start) => isInBars(song, bars, start)),
    writeHits(trackId, hitsInBars(idea, bars), newId),
  ];
}

/**
 * Make the commands that copy some bars over all the other bars of the track, or of the
 * section that holds them.
 */
export function repeatBarsCommands(
  song: Song,
  trackId: string,
  range: BarRange,
  newId: () => string,
): SongCommand[] {
  const from = range.from * barTicks(song);
  const to = range.to * barTicks(song);
  const region = regionAt(song, range.from);
  const [regionStart, regionEnd] = [region.from * barTicks(song), region.to * barTicks(song)];
  const isSource = (start: number) => start >= from && start < to;
  const source = flattenSong(song).filter(
    (note) => note.trackId === trackId && isSource(note.start),
  );
  const notes: NewNote[] = [];
  // The copies keep their distance to the source, so they can begin before it.
  for (let shift = regionStart - from; from + shift < regionEnd; shift += to - from) {
    if (shift === 0) continue;
    for (const { pitch, start, length, velocity } of source) {
      if (start + shift >= regionEnd) continue;
      notes.push({ id: newId(), pitch, start: start + shift, length, velocity });
    }
  }
  const commands = removeHits(
    song,
    trackId,
    (start) => isInBars(song, region, start) && !isSource(start),
  );
  if (notes.length > 0) commands.push({ type: "addNotes", trackId, notes });
  return commands;
}

/** Tell if the reader wrote or changed hits: they are not the same as an idea in the bars. */
export function hasOwnHits(
  song: Song,
  trackId: string,
  bars: BarRange = wholeSong(song),
): boolean {
  const written = keysOf(
    flattenSong(song)
      .filter((note) => note.trackId === trackId && isInBars(song, bars, note.start))
      .map(({ pitch, start }) => ({ row: pitch, start })),
  );
  if (written === "") return false;
  return !DRUM_IDEAS.some(
    (idea) => idea.beatsPerBar === song.beatsPerBar && keysOf(hitsInBars(idea, bars)) === written,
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
