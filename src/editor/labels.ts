// Names of parts of a song, as all editor components show them.

import type { Placement, Song, Track } from "../song/model.ts";
import { instrumentOf } from "../song/query.ts";

/** Give the name of a track: the name of its instrument. */
export function trackName(song: Song, track: Track): string {
  return instrumentOf(song, track).name;
}

/** Tell which copy of its section a placement is, for example "Section A, copy 2 of 3". */
export function placementLabel(song: Song, placement: Placement): string {
  const name = song.sections.find(({ id }) => id === placement.sectionId)?.name ?? "";
  // The song keeps its placements in bar order, so the index is the number of the copy.
  const copies = song.placements.filter(({ sectionId }) => sectionId === placement.sectionId);
  const number = copies.findIndex(({ id }) => id === placement.id) + 1;
  return `Section ${name}, copy ${number} of ${copies.length}`;
}
