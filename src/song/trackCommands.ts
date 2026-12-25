// The commands that add, remove, move and set up tracks.

import {
  checkedScale,
  checkFlag,
  checkInteger,
  checkNewId,
  checkNumber,
  checkText,
  findById,
  invalidData,
} from "./checks.ts";
import { SONG_LIMITS } from "./model.ts";
import type { ChordTrack, DrumRow, MelodyTrack, Section, Song, Track, TrackScale } from "./model.ts";
import { checkedRow, checkRowCount } from "./drumCommands.ts";
import { mapShared } from "./noteLists.ts";

/** Volume of a new track. */
const DEFAULT_VOLUME = 0.8;

/** Add an empty track at the end. It uses an instrument of the song. */
export function addTrack(song: Song, trackId: string, instrumentId: string): Song {
  findById(song.instruments, instrumentId, "instrument");
  const track: MelodyTrack = { ...emptyTrack(trackId), instrumentId };
  return withNewTrack(song, track);
}

/** Add an empty drum track at the end. */
export function addDrumTrack(song: Song, trackId: string, rows: readonly DrumRow[]): Song {
  checkRowCount(rows.length);
  return withNewTrack(song, {
    ...emptyTrack(trackId),
    rows: rows.map((row) => checkedRow(song, row)),
  });
}

/** Add a chord track without chords at the end. */
export function addChordTrack(song: Song, trackId: string, instrumentId: string): Song {
  findById(song.instruments, instrumentId, "instrument");
  const track: ChordTrack = {
    ...emptyTrack(trackId),
    instrumentId,
    chords: [],
    mode: "together",
  };
  return withNewTrack(song, track);
}

/** Remove a track with all its notes, and the sections that used only this track. */
export function removeTrack(song: Song, trackId: string): Song {
  findById(song.tracks, trackId, "track");
  const sections = song.sections
    .map((section) => withoutPart(section, trackId))
    .filter((section) => section.parts.length > 0);
  const sectionIds = new Set(sections.map(({ id }) => id));
  return {
    ...song,
    tracks: song.tracks.filter(({ id }) => id !== trackId).map((track) => withoutOverlay(track, trackId)),
    sections,
    placements: song.placements.filter(({ sectionId }) => sectionIds.has(sectionId)),
  };
}

/** Move a track. `toIndex` is its index after the move. */
export function moveTrack(song: Song, trackId: string, toIndex: number): Song {
  const track = findById(song.tracks, trackId, "track");
  checkInteger(toIndex, 0, song.tracks.length - 1, "new position of the track");
  const tracks = song.tracks.filter((other) => other !== track);
  tracks.splice(toIndex, 0, track);
  const sections = mapShared(song.sections, (section) => withPartsInOrder(section, tracks));
  return { ...song, tracks, sections };
}

/** Give a track a name; an empty one removes the name that it has. */
export function renameTrack(song: Song, trackId: string, name: string): Song {
  const { name: _old, ...plain } = findById(song.tracks, trackId, "track");
  checkText(name, "name of the track");
  return replaceTrack(song, name === "" ? plain : { ...plain, name });
}

/** Choose the tracks that the roll of a track shows behind its notes. */
export function setOverlays(song: Song, trackId: string, overlayIds: readonly string[]): Song {
  const track = findById(song.tracks, trackId, "track");
  checkOverlays(song, track, overlayIds);
  if (track.rows || track.chords) return song;
  const { overlays: _old, ...plain } = track;
  // In song order, so that the same choice always gives the same data.
  const overlays = song.tracks.map(({ id }) => id).filter((id) => overlayIds.includes(id));
  return replaceTrack(song, overlays.length > 0 ? { ...plain, overlays } : plain);
}

/** Make sure that a track can show other tracks behind its notes. */
export function checkOverlays(song: Song, track: Track, overlayIds: readonly string[]): void {
  if (overlayIds.length === 0) return;
  if (track.rows || track.chords) throw invalidData("Only a note track can show other tracks.");
  if (new Set(overlayIds).size < overlayIds.length) {
    throw invalidData("A track can show each other track only once.");
  }
  for (const id of overlayIds) {
    if (id === track.id) throw invalidData("A track cannot show itself behind its notes.");
    if (findById(song.tracks, id, "track").rows) {
      throw invalidData("A drum track has no pitches, so no other track can show it.");
    }
  }
}

/** Let a track use another instrument of the song. */
export function setTrackInstrument(song: Song, trackId: string, instrumentId: string): Song {
  const track = findById(song.tracks, trackId, "track");
  if (track.rows) throw invalidData("Each row of a drum track has its own instrument.");
  findById(song.instruments, instrumentId, "instrument");
  return replaceTrack(song, { ...track, instrumentId });
}

/** Show another scale on the roll of a track; null shows none. */
export function setScale(song: Song, trackId: string, scale: TrackScale | null): Song {
  const track = findById(song.tracks, trackId, "track");
  if (track.rows) throw invalidData("A drum track has no scale.");
  if (track.chords) throw invalidData("A chord track has no scale.");
  const { scale: _old, ...plain } = track;
  return replaceTrack(song, scale ? { ...plain, scale: checkedScale(scale) } : plain);
}

/** Change the mixer values of a track. Absent values stay. */
export function setMix(
  song: Song,
  trackId: string,
  values: { volume?: number; muted?: boolean; solo?: boolean },
): Song {
  const track = findById(song.tracks, trackId, "track");
  const { volume = track.volume, muted = track.muted, solo = track.solo } = values;
  checkNumber(volume, 0, 1, "volume");
  checkFlag(muted, "mute setting");
  checkFlag(solo, "solo setting");
  return replaceTrack(song, { ...track, volume, muted, solo });
}

/** Give the fields of a new track that do not depend on its kind. */
function emptyTrack(id: string) {
  return { id, volume: DEFAULT_VOLUME, muted: false, solo: false, notes: [] };
}

/** Put a new track at the end, if the song has space for it. */
function withNewTrack(song: Song, track: Track): Song {
  checkNewId(song.tracks, track.id, "track");
  const { max } = SONG_LIMITS.tracks;
  if (song.tracks.length >= max) throw invalidData(`A song can have at most ${max} tracks.`);
  return { ...song, tracks: [...song.tracks, track] };
}

/** Put a changed track in the place of the track with the same id. */
function replaceTrack(song: Song, changed: Track): Song {
  return { ...song, tracks: song.tracks.map((track) => (track.id === changed.id ? changed : track)) };
}

/** Remove a track from those that another one shows behind its notes. */
function withoutOverlay(track: Track, removedId: string): Track {
  if (!track.overlays?.includes(removedId)) return track;
  const { overlays, ...plain } = track;
  const others = overlays.filter((id) => id !== removedId);
  return others.length > 0 ? { ...plain, overlays: others } : plain;
}

/** Remove the part of a track from a section, if it has one. */
function withoutPart(section: Section, trackId: string): Section {
  const parts = section.parts.filter((part) => part.trackId !== trackId);
  return parts.length === section.parts.length ? section : { ...section, parts };
}

/** Put the parts of a section in track order. */
function withPartsInOrder(section: Section, tracks: Track[]): Section {
  const parts = tracks.flatMap(({ id }) => section.parts.filter(({ trackId }) => trackId === id));
  const isSameOrder = parts.every((part, index) => part === section.parts[index]);
  return isSameOrder ? section : { ...section, parts };
}
