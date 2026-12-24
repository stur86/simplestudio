// The example song of the book: eight bars that repeat, in A minor, with the chords Am, F, C
// and G. All chapters can use it, so its parts have the same ids as those of the reader.

import { randomId } from "../editor/randomId.ts";
import { applyCommand, createSong } from "../song/commands.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { barTicks } from "../song/query.ts";
import { DRUM, hitsOf, writeHits } from "./drumPatterns.ts";
import { PARTS, startPart } from "./parts.ts";
import type { PartId } from "./parts.ts";

const BARS = 8;
const BEATS = 4;

/** A note as [start in beats, length in beats, pitch]. */
type ShortNote = readonly [start: number, length: number, pitch: number];

/** The chord of each bar, and its bass note. They are near each other, so they sound smooth. */
const PROGRESSION = [
  { chord: [57, 60, 64], bass: 45 },
  { chord: [57, 60, 65], bass: 41 },
  { chord: [55, 60, 64], bass: 36 },
  { chord: [55, 59, 62], bass: 43 },
] as const;

/** The second half repeats the first bar, and then goes another way. */
const MELODY: readonly ShortNote[] = [
  [0, 1, 69], [1, 1, 72], [2, 2, 76],
  [4, 1.5, 77], [5.5, 0.5, 76], [6, 2, 72],
  [8, 1, 79], [9, 1, 76], [10, 2, 72],
  [12, 1, 74], [13, 1, 71], [14, 1.5, 74],
  [16, 1, 69], [17, 1, 72], [18, 2, 76],
  [20, 1.5, 77], [21.5, 0.5, 76], [22, 1, 72], [23, 1, 69],
  [24, 1, 72], [25, 1, 76], [26, 2, 79],
  [28, 1, 74], [29, 1, 76], [30, 1.5, 71],
];

/** The melody must be clear, so the chords are quiet. */
const VOLUMES: Readonly<Record<PartId, number>> = { drums: 0.6, chords: 0.5, bass: 0.8, melody: 0.8 };

/** Give the notes of all bars, from what each bar has. */
function inEachBar(write: (bar: (typeof PROGRESSION)[number]) => ShortNote[]): ShortNote[] {
  return Array.from({ length: BARS }, (_, bar) =>
    write(PROGRESSION[bar % PROGRESSION.length]!).map(
      ([start, length, pitch]): ShortNote => [start + bar * BEATS, length, pitch],
    ),
  ).flat();
}

/** Make the command that writes notes on a part. */
function writeNotes(trackId: PartId, notes: readonly ShortNote[]): SongCommand {
  return {
    type: "addNotes",
    trackId,
    notes: notes.map(
      ([start, length, pitch]): NewNote => ({
        id: randomId(),
        pitch,
        start: start * TICKS_PER_BEAT,
        length: length * TICKS_PER_BEAT,
        velocity: 0.8,
      }),
    ),
  };
}

/** Give the drums: a steady beat, with a fill in the last two beats. */
function drumHits() {
  const fillStart = BARS * barTicks({ beatsPerBar: BEATS }) - 2 * TICKS_PER_BEAT;
  const beat = hitsOf({ kick: "x...x...", snare: "..x...x.", closedHat: "xxxxxxxx" }, BEATS, BARS);
  const fill = [0, 1, 2, 3].map((step) => ({
    row: DRUM.snare,
    start: fillStart + (step * TICKS_PER_BEAT) / 2,
  }));
  return [...beat.filter(({ start }) => start < fillStart), ...fill];
}

/** Make the example song, with all parts. */
export function createBookExample(): Song {
  let song = createSong({ title: "Example", bars: BARS, tempo: 110 });
  for (const { id } of PARTS) {
    const mix: SongCommand = { type: "setMix", trackId: id, volume: VOLUMES[id] };
    song = [...startPart(song, id, randomId), mix].reduce(applyCommand, song);
  }
  return [
    writeHits("drums", drumHits(), randomId),
    writeNotes(
      "chords",
      inEachBar(({ chord }) =>
        [0, 2].flatMap((start) => chord.map((pitch): ShortNote => [start, 1.5, pitch])),
      ),
    ),
    writeNotes(
      "bass",
      inEachBar(({ bass }) => [[0, 1.5, bass], [1.5, 0.5, bass], [2, 1, bass], [3, 1, bass]]),
    ),
    writeNotes("melody", MELODY),
  ].reduce(applyCommand, song);
}
