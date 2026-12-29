// Shapes and limits of songs. Plain data only: it knows nothing about sound or
// the screen.
//
// Time is in ticks, as integers from 0. Bars are counted from 0 in the data and
// from 1 on the screen.

import type { Instrument } from "../instruments/model.ts";

/** One beat (a quarter note) in ticks. Divides evenly into 1/16 notes and 1/8 triplets. */
export const TICKS_PER_BEAT = 24;

/** Permitted sizes and tempo of a song. Both ends are permitted. */
export const SONG_LIMITS = {
  bars: { min: 1, max: 256 },
  /** Beats per minute. */
  tempo: { min: 40, max: 240 },
  tracks: { min: 0, max: 16 },
  instruments: { min: 0, max: 64 },
  drumRows: { min: 1, max: 16 },
} as const;

/** The number of different section colours. */
export const SECTION_COLOR_COUNT = 8;

export type BeatsPerBar = 2 | 3 | 4;

/** One note. It ends at or before the end of its song or section. */
export interface SongNote {
  /** Unique in the whole song. */
  id: string;
  /** MIDI number, integer 0..127. On a drum track, the index of the row. */
  pitch: number;
  /** Ticks from the start of the song, or of the section that holds the note. */
  start: number;
  /** Ticks, at least 1. */
  length: number;
  /** 0..1. */
  velocity: number;
}

/** What all tracks have. */
interface TrackBase {
  id: string;
  /** The user's own name for the track, not empty. Absent if it has none. */
  name?: string;
  /** 0..1. */
  volume: number;
  muted: boolean;
  solo: boolean;
  /** Sorted by start, pitch and id. None starts inside a placement on this track. */
  notes: SongNote[];
}

/** A scale that the roll of a track shows. It has no effect on the sound. */
export interface TrackScale {
  /** Semitones above C, integer 0..11. */
  root: number;
  /** The id of a `ScaleType`. */
  type: string;
}

/** A track that plays all its notes with one instrument. */
export interface MelodyTrack extends TrackBase {
  /** An instrument of the song. Several tracks can use the same one. */
  instrumentId: string;
  /** Absent if the roll shows no scale. */
  scale?: TrackScale;
  /** Ids of the tracks that the roll shows behind the notes. Absent for none. No effect on the sound. */
  overlays?: string[];
  rows?: undefined;
  chords?: undefined;
}

/** One sound of a drum track. */
export interface DrumRow {
  /** An instrument of the song. */
  instrumentId: string;
  /** The note that it plays: a MIDI number, integer 0..127. */
  pitch: number;
}

/** A track with one row for each drum. */
export interface DrumTrack extends TrackBase {
  /** From the lowest row on the screen up; 1 to 16. The pitch of a note is an index here. */
  rows: DrumRow[];
  instrumentId?: undefined;
  scale?: undefined;
  overlays?: undefined;
  chords?: undefined;
}

/** The chord of one bar. */
export interface BarChord {
  /** From 0, counted from the start of the song, or of the section that holds the chord. */
  bar: number;
  /** The root: a MIDI number. All notes of the chord are at most 127. */
  pitch: number;
  /** The id of a `Chord`. */
  type: string;
  /** When the chord sounds in its bar. Sorted by start; empty for silence. */
  rhythm: ChordHit[];
}

/** One hit in the rhythm of a bar. No two hits of a bar have the same start. */
export interface ChordHit {
  /** Ticks from the start of the bar. */
  start: number;
  /** Ticks, at least 1. It ends at or before the next hit and the end of the bar. */
  length: number;
  /** 0..1. */
  velocity: number;
}

/**
 * What a hit plays: all notes of the chord, or the next one of them, from the lowest up or
 * from the highest down.
 */
export type ChordMode = "together" | "up" | "down";

/** A track that plays one chord for each bar, each with its own rhythm. */
export interface ChordTrack extends TrackBase {
  /** An instrument of the song. */
  instrumentId: string;
  /** The free chords, sorted by bar; at most one for each. None is inside a placement on this track. */
  chords: BarChord[];
  mode: ChordMode;
  /** Always empty: `flattenSong` calculates the notes. */
  notes: SongNote[];
  scale?: undefined;
  overlays?: undefined;
  rows?: undefined;
}

/** One line of music with its free notes: those that belong to no section. */
export type Track = MelodyTrack | DrumTrack | ChordTrack;

/** The notes of a section on one track. */
export interface SectionPart {
  trackId: string;
  /** Sorted by start, pitch and id. `start` counts from the start of the section. */
  notes: SongNote[];
  /** Only for a chord track, and then always there. Sorted by bar. */
  chords?: BarChord[];
}

/**
 * A group of bars that repeats. Its notes are stored only once, here, so linked
 * copies can never differ.
 */
export interface Section {
  id: string;
  /** Not empty. */
  name: string;
  /** Index of the display colour, integer 0..7. */
  color: number;
  /** Length in bars, at least 1. */
  bars: number;
  /** At least one, in track order. */
  parts: SectionPart[];
}

/** One copy of a section in the song. */
export interface Placement {
  id: string;
  sectionId: string;
  /** First bar of the copy, from 0. */
  bar: number;
}

/** A whole song. This is also the content of a saved file. */
export interface Song {
  version: 3;
  title: string;
  /** Beats per minute. */
  tempo: number;
  beatsPerBar: BeatsPerBar;
  /** Length in bars. */
  bars: number;
  /** In the order of the list on the screen. Names are not empty, but can be equal. */
  instruments: Instrument[];
  tracks: Track[];
  /** Each has at least one placement. */
  sections: Section[];
  /** Sorted by bar and id. Placements on one track never overlap. */
  placements: Placement[];
}

/** Why a song operation failed. */
export type SongErrorCode =
  | "invalid-data"
  | "not-found"
  | "overlap"
  | "covers-notes"
  | "outside-song"
  | "has-sections"
  | "in-use"
  /** The place of the saved songs refused an operation. */
  | "storage";

/** Raised when a change or a file would not give a valid song. */
export class SongError extends Error {
  readonly code: SongErrorCode;

  /**
   * @param code - The kind of failure, for code that must react to it.
   * @param message - A sentence that a user can read.
   */
  constructor(code: SongErrorCode, message: string) {
    super(message);
    this.name = "SongError";
    this.code = code;
  }
}
