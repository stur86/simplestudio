// The commands that add, remove, move and set up tracks.

import { createInstrument, parseInstrument, serialiseInstrument } from "../instruments/instrument.ts";
import type { Instrument } from "../instruments/model.ts";
import { checkFlag, checkInteger, checkNewId, checkNumber, findById, invalidData } from "./checks.ts";
import { SONG_LIMITS } from "./model.ts";
import type { Section, Song, Track } from "./model.ts";
import { mapShared } from "./noteLists.ts";

/** Volume of a new track. */
const DEFAULT_VOLUME = 0.8;

/** Add an empty track at the end. */
export function addTrack(song: Song, trackId: string, presetId: string): Song {
  checkNewId(song.tracks, trackId, "track");
  const { max } = SONG_LIMITS.tracks;
  if (song.tracks.length >= max) throw invalidData(`A song can have at most ${max} tracks.`);
  const track: Track = {
    id: trackId,
    instrument: createInstrument(trackId, presetId),
    volume: DEFAULT_VOLUME,
    muted: false,
    solo: false,
    notes: [],
  };
  return { ...song, tracks: [...song.tracks, track] };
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
    tracks: song.tracks.filter(({ id }) => id !== trackId),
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

/** Replace the instrument of a track. */
export function setInstrument(song: Song, trackId: string, instrument: Instrument): Song {
  const track = findById(song.tracks, trackId, "track");
  // The text format has the only complete check of an instrument. It also gives a
  // copy, so later changes to the caller's object cannot change the song.
  const checked = parseInstrument(serialiseInstrument({ ...instrument, id: trackId }));
  return replaceTrack(song, { ...track, instrument: checked });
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

/** Put a changed track in the place of the track with the same id. */
function replaceTrack(song: Song, changed: Track): Song {
  return { ...song, tracks: song.tracks.map((track) => (track.id === changed.id ? changed : track)) };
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
