// Names of parts of a song, as all editor components show them.

import { getPreset } from "../instruments/catalogue.ts";
import type { Placement, Song, Track } from "../song/model.ts";

/** Give the name of a track: the name of its instrument. */
export function trackName(track: Track): string {
  return getPreset(track.instrument.presetId).name;
}

/** Tell which copy of its section a placement is, for example "Section A, copy 2 of 3". */
export function placementLabel(song: Song, placement: Placement): string {
  const name = song.sections.find(({ id }) => id === placement.sectionId)?.name ?? "";
  // The song keeps its placements in bar order, so the index is the number of the copy.
  const copies = song.placements.filter(({ sectionId }) => sectionId === placement.sectionId);
  const number = copies.findIndex(({ id }) => id === placement.id) + 1;
  return `Section ${name}, copy ${number} of ${copies.length}`;
}
