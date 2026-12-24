// The notes and the sections of the song map as coloured boxes, for a picture.

import type { Song, Track } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { SECTION_COLORS, trackColor } from "./colors.ts";
import type { BarRange } from "./geometry.ts";

/** One box of the picture, in pixels. */
export interface MapBox {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  /** 0..1. */
  opacity: number;
}

/** Height of a note. */
const NOTE_HEIGHT = 2;

/** Space above the first track and below the last one. */
const PADDING = 2;

const SECTION_OPACITY = 0.26;

/** The place of one track in the picture. */
interface Lane {
  top: number;
  height: number;
}

/** Give the horizontal place of a span of ticks. */
type SpanPlace = (start: number, length: number) => { x: number; width: number };

/**
 * List the boxes of some bars of a song, from back to front. Each track has a lane, and
 * its notes use the full height of the lane.
 *
 * @param shown - The bars from the left to the right edge of the picture.
 * @param size - The size of the picture in pixels.
 */
export function mapBoxes(
  song: Song,
  shown: BarRange,
  size: { width: number; height: number },
): MapBox[] {
  const ticks = barTicks(song);
  const from = shown.from * ticks;
  const to = shown.to * ticks;
  const pixelsPerTick = size.width / (to - from);
  const placeOf: SpanPlace = (start, length) => ({
    x: (start - from) * pixelsPerTick,
    width: length * pixelsPerTick,
  });

  const notesByTrack = new Map<string, FlatNote[]>(song.tracks.map(({ id }) => [id, []]));
  for (const note of flattenSong(song)) notesByTrack.get(note.trackId)?.push(note);

  const height = (size.height - 2 * PADDING) / song.tracks.length;
  return song.tracks.flatMap((track, index) => {
    const lane = { top: PADDING + index * height, height };
    const notes = notesByTrack.get(track.id) ?? [];
    // The heights come from all notes, so that they do not change when the map moves.
    const heightOf = pitchScale(notes);
    const visible = notes.filter(({ start, length }) => start < to && start + length > from);
    const color = trackColor(song, track);
    return [
      ...sectionBoxes(song, track, shown, lane, placeOf),
      ...visible.map(({ pitch, start, length }) => {
        const { x, width } = placeOf(start, length);
        const y = lane.top + (1 - heightOf(pitch)) * (lane.height - NOTE_HEIGHT);
        // A very short note must not become invisible.
        return { x, y, width: Math.max(1, width), height: NOTE_HEIGHT, color, opacity: 1 };
      }),
    ];
  });
}

/** Give a coloured area with two edges for each copy of a section on a track. */
function sectionBoxes(
  song: Song,
  track: Track,
  shown: BarRange,
  lane: Lane,
  placeOf: SpanPlace,
): MapBox[] {
  const ticks = barTicks(song);
  return song.placements.flatMap(({ sectionId, bar }) => {
    const section = song.sections.find(({ id }) => id === sectionId);
    if (!section?.parts.some(({ trackId }) => trackId === track.id)) return [];
    if (bar >= shown.to || bar + section.bars <= shown.from) return [];
    const { x, width } = placeOf(bar * ticks, section.bars * ticks);
    const color = SECTION_COLORS[section.color] ?? "currentColor";
    const box = { y: lane.top, height: lane.height, color };
    return [
      { ...box, x, width, opacity: SECTION_OPACITY },
      { ...box, x, width: 1, opacity: 1 },
      { ...box, x: x + width - 1, width: 1, opacity: 1 },
    ];
  });
}

/** Make a function that gives the height of a pitch in a lane: 0 is lowest, 1 highest. */
function pitchScale(notes: readonly FlatNote[]): (pitch: number) => number {
  let low = Infinity;
  let high = -Infinity;
  for (const { pitch } of notes) {
    low = Math.min(low, pitch);
    high = Math.max(high, pitch);
  }
  // With only one pitch there is no scale, so the notes go in the middle.
  return (pitch) => (high === low ? 0.5 : (pitch - low) / (high - low));
}
