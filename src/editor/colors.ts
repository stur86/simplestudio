// Colours of sections and tracks, as CSS colours.

import { CATEGORIES, getPreset } from "../instruments/catalogue.ts";
import type { CategoryId, Instrument } from "../instruments/model.ts";
import type { Song, Track } from "../song/model.ts";
import { instrumentOf } from "../song/query.ts";

/**
 * One colour for each `section.color`. Neighbours in the list are easy to tell
 * apart, because most songs use only the first few.
 */
export const SECTION_COLORS: readonly string[] = [
  "#c2571a",
  "#1f7a8c",
  "#8a4fbf",
  "#5b8c2a",
  "#c0376b",
  "#3d62c4",
  "#a07a10",
  "#5f6b76",
];

/** Give the colour of a track: that of its instrument, or of all drums. */
export function trackColor(song: Song, track: Track): string {
  return track.rows ? categoryColor("drums") : instrumentColor(instrumentOf(song, track));
}

/** Give the colour of an instrument: that of the category of its sound. */
export function instrumentColor({ presetId }: Instrument): string {
  return categoryColor(getPreset(presetId).category);
}

/** Give the colour of a category of sounds. */
function categoryColor(category: CategoryId): string {
  return CATEGORIES.find(({ id }) => id === category)?.color ?? "currentColor";
}
