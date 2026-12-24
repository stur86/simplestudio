// The commands that change the rows of a drum track.

import { checkInteger, findById, invalidData } from "./checks.ts";
import { SONG_LIMITS } from "./model.ts";
import type { DrumRow, DrumTrack, Song, SongNote } from "./model.ts";
import { mapShared } from "./noteLists.ts";

/** Add a row at the top, so that the notes on the other rows keep their pitch. */
export function addDrumRow(song: Song, trackId: string, row: DrumRow): Song {
  const track = findDrumTrack(song, trackId);
  checkRowCount(track.rows.length + 1);
  return withRows(song, track, [...track.rows, checkedRow(song, row)]);
}

/** Change the sound of a row. Absent values stay. */
export function setDrumRow(song: Song, trackId: string, index: number, values: Partial<DrumRow>): Song {
  const track = findDrumTrack(song, trackId);
  const old = findRow(track, index);
  const { instrumentId = old.instrumentId, pitch = old.pitch } = values;
  const row = checkedRow(song, { instrumentId, pitch });
  return withRows(song, track, track.rows.map((other) => (other === old ? row : other)));
}

/** Remove a row with its notes, also those in sections. */
export function removeDrumRow(song: Song, trackId: string, index: number): Song {
  const track = findDrumTrack(song, trackId);
  const removed = findRow(track, index);
  checkRowCount(track.rows.length - 1);
  /** Remove the notes of the row, and move the ones above it down. */
  const withoutRow = (notes: SongNote[]) =>
    notes
      .filter(({ pitch }) => pitch !== index)
      .map((note) => (note.pitch > index ? { ...note, pitch: note.pitch - 1 } : note));

  const rows = track.rows.filter((row) => row !== removed);
  const sections = mapShared(song.sections, (section) => ({
    ...section,
    parts: mapShared(section.parts, (part) =>
      part.trackId === trackId ? { ...part, notes: withoutRow(part.notes) } : part,
    ),
  }));
  return withRows({ ...song, sections }, { ...track, notes: withoutRow(track.notes) }, rows);
}

/** Make sure that a track can have this number of rows. */
export function checkRowCount(count: number): void {
  const { min, max } = SONG_LIMITS.drumRows;
  if (count < min || count > max) throw invalidData(`A drum track must have ${min} to ${max} rows.`);
}

/** Check the values of a row, and copy it. */
export function checkedRow(song: Song, { instrumentId, pitch }: DrumRow): DrumRow {
  findById(song.instruments, instrumentId, "instrument");
  checkInteger(pitch, 0, 127, "note of the row");
  return { instrumentId, pitch };
}

/** Find a drum track, or throw. */
function findDrumTrack(song: Song, trackId: string): DrumTrack {
  const track = findById(song.tracks, trackId, "track");
  if (!track.rows) throw invalidData("This track is not a drum track.");
  return track;
}

/** Find a row, or throw. */
function findRow(track: DrumTrack, index: number): DrumRow {
  const row = track.rows[index];
  if (!row) throw invalidData("This row is not on the track.");
  return row;
}

/** Give a track other rows. */
function withRows(song: Song, track: DrumTrack, rows: DrumRow[]): Song {
  const changed: DrumTrack = { ...track, rows };
  return { ...song, tracks: song.tracks.map((other) => (other.id === track.id ? changed : other)) };
}
