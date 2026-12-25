// What the roll and the strip have in common: the notes of a track, and positions as
// CSS variables.

import type { CSSProperties } from "react";
import { getPreset } from "../instruments/catalogue.ts";
import type { Song } from "../song/model.ts";
import { barTicks, flattenSong, highestPitch, instrumentOf } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { trackColor } from "./colors.ts";
import { tickToFraction } from "./geometry.ts";
import type { BarRange } from "./geometry.ts";
import { trackName } from "./labels.ts";

const MIDDLE_C = 60;

/** Pitches from the bottom row to the top row, both included. */
export interface PitchWindow {
  low: number;
  high: number;
}

/** Make a style that holds only CSS variables. React's type does not know their names. */
export function cssVariables(variables: Record<`--ss-${string}`, string | number>): CSSProperties {
  return variables as CSSProperties;
}

/** List the notes that sound on one track, in all copies of its sections. */
export function notesOfTrack(song: Song, trackId: string): FlatNote[] {
  return flattenSong(song).filter((note) => note.trackId === trackId);
}

/** Give the name and the colour of a track. Both are empty while the track is gone. */
export function trackLook(song: Song, trackId: string): { name: string; color: string } {
  const track = song.tracks.find(({ id }) => id === trackId);
  return track ? { name: trackName(song, track), color: trackColor(song, track) } : { name: "", color: "" };
}

/** Tell if a track is a chord track. */
export function isChordTrack(song: Song, trackId: string): boolean {
  return song.tracks.some(({ id, chords }) => id === trackId && chords !== undefined);
}

/** Give the rows of a drum track; null for a track that shows the pitches of its notes. */
export function drumRows(song: Song, trackId: string): PitchWindow | null {
  const track = song.tracks.find(({ id }) => id === trackId);
  return track?.rows ? { low: 0, high: highestPitch(track) } : null;
}

/** Give a pitch that suits the instrument of a track, so that a bass opens at low notes. */
export function examplePitch(song: Song, trackId: string): number {
  const track = song.tracks.find(({ id }) => id === trackId);
  if (track?.rows) return (track.rows.length - 1) / 2;
  return track ? getPreset(instrumentOf(song, track).presetId).auditionPitch : MIDDLE_C;
}

/** Tell if a part of a span of ticks is in the visible bars. */
export function isInRange(start: number, length: number, range: BarRange, song: Song): boolean {
  const ticks = barTicks(song);
  return start < range.to * ticks && start + length > range.from * ticks;
}

/** Give the left edge and the width of a span of ticks, in percent of the visible bars. */
export function spanPercent(
  start: number,
  length: number,
  range: BarRange,
  song: Song,
): { left: number; width: number } {
  const ticks = barTicks(song);
  const left = tickToFraction(start, range, ticks) * 100;
  const right = tickToFraction(start + length, range, ticks) * 100;
  return { left, width: right - left };
}
