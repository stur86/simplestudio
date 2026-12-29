// Names of parts of a song, as all editor components show them.

import { noteName } from "../music/notes.ts";
import type { Placement, Song, Track } from "../song/model.ts";
import { instrumentOf } from "../song/query.ts";

/**
 * Give the name of a track. Without its own name, it is that of its instrument,
 * "Drums" or "Chords".
 */
export function trackName(song: Song, track: Track): string {
  if (track.name !== undefined) return track.name;
  if (track.rows) return "Drums";
  return track.chords ? "Chords" : instrumentOf(song, track).name;
}

/** Name a track with its number, because two tracks can have the same name. */
export function numberedName(song: Song, track: Track): string {
  return `${song.tracks.indexOf(track) + 1}. ${trackName(song, track)}`;
}

/** Name a pitch of a track: a note, or the drum of a row. */
export function pitchName(song: Song, track: Track | undefined, pitch: number): string {
  if (!track?.rows) return noteName(pitch);
  const row = track.rows[pitch];
  return row ? instrumentOf(song, row).name : "";
}

/** Tell which copy of its section a placement is, for example "Section A, copy 2 of 3". */
export function placementLabel(song: Song, placement: Placement): string {
  const name = song.sections.find(({ id }) => id === placement.sectionId)?.name ?? "";
  // The song keeps its placements in bar order, so the index is the number of the copy.
  const copies = song.placements.filter(({ sectionId }) => sectionId === placement.sectionId);
  const number = copies.findIndex(({ id }) => id === placement.id) + 1;
  return `Section ${name}, copy ${number} of ${copies.length}`;
}

/** Tell when a bar starts, as minutes and seconds, for example "1:05". The first bar is 0. */
export function barTimeText(bar: number, { beatsPerBar, tempo }: Pick<Song, "beatsPerBar" | "tempo">): string {
  const seconds = Math.floor((bar * beatsPerBar * 60) / tempo);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
