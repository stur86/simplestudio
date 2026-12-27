// All changes of a song. Each change is a command: plain data, so the screen, the
// tutorials and later other programs can all use the same ones.
//
// `applyCommand` never changes its argument. The parts of a song that a command does
// not touch keep their identity, so callers can compare them cheaply.

import type { Instrument } from "../instruments/model.ts";
import { invalidData } from "./checks.ts";
import { addInstrument, removeInstrument, updateInstrument } from "./instrumentCommands.ts";
import { addDrumRow, removeDrumRow, setDrumRow } from "./drumCommands.ts";
import { convertChordTrack, setChord, setChordMode, setRhythm } from "./chordCommands.ts";
import type { BeatsPerBar, BarChord, ChordHit, ChordMode, DrumRow, Song, TrackScale } from "./model.ts";
import { insertBars, moveBars, pasteBars, removeBars } from "./barCommands.ts";
import { addNotes, removeNotes, updateNotes } from "./noteCommands.ts";
import {
  createSection,
  duplicateTrack,
  makeIndependent,
  movePlacement,
  placeSection,
  removeBracket,
  removePlacement,
  renameSection,
} from "./sectionCommands.ts";
import { setBars, setBeatsPerBar, setTempo, setTitle } from "./songCommands.ts";
import {
  addChordTrack,
  addDrumTrack,
  addTrack,
  moveTrack,
  removeTrack,
  setMix,
  setOverlays,
  setScale,
  renameTrack,
  setTrackInstrument,
} from "./trackCommands.ts";

/** Settings of a new song. */
export interface SongOptions {
  /** Default "Untitled". */
  title?: string;
  /** Default 16. */
  bars?: number;
  /** Default 4. */
  beatsPerBar?: BeatsPerBar;
  /** Beats per minute. Default 110. */
  tempo?: number;
}

/** A note to add. The caller makes the id. */
export interface NewNote {
  id: string;
  pitch: number;
  /** Ticks from the start of the song. */
  start: number;
  /** Ticks. */
  length: number;
  velocity: number;
}

/** New values for one note. An absent field keeps its value. */
export interface NoteChange {
  noteId: string;
  /** The copy in which the user changed the note; null for a free note. */
  placementId: string | null;
  pitch?: number;
  /** Ticks from the start of the song. */
  start?: number;
  length?: number;
  velocity?: number;
}

/** One change of a song. Bars count from 0. */
export type SongCommand =
  | { type: "setTitle"; title: string }
  | { type: "setTempo"; tempo: number }
  | { type: "setBeatsPerBar"; beatsPerBar: BeatsPerBar }
  | { type: "setBars"; bars: number }
  /** Adds empty bars before `bar`, on all tracks. `bar` can also be the end of the song. */
  | { type: "insertBars"; bar: number; bars: number }
  /** Takes bars out of the song. The bars after them go earlier. */
  | { type: "removeBars"; bar: number; bars: number }
  /** `toBar` is the place of the first of the bars after the move. */
  | { type: "moveBars"; bar: number; bars: number; toBar: number }
  /**
   * Adds bars from `copyOfBars` before `bar`, or puts them over the bars from `bar` on with
   * `replace`. The new parts get ids that start with `id`.
   */
  | { type: "pasteBars"; bar: number; clip: Song; id: string; replace?: boolean }
  | { type: "addInstrument"; instrument: Instrument }
  /** Replaces the instrument that has the same id. */
  | { type: "updateInstrument"; instrument: Instrument }
  /** Only for an instrument that no track uses. */
  | { type: "removeInstrument"; instrumentId: string }
  | { type: "addTrack"; trackId: string; instrumentId: string }
  /** A track that plays chords. */
  | { type: "addChordTrack"; trackId: string; instrumentId: string }
  /**
   * The chord of one bar; null for none. Without a rhythm it keeps that of the present chord, and
   * a new chord gets one long hit.
   */
  | {
      type: "setChord";
      trackId: string;
      bar: number;
      chord: (Omit<BarChord, "bar" | "rhythm"> & Partial<Pick<BarChord, "rhythm">>) | null;
    }
  /** The hits of one bar, which must have a chord. A hit ends where the next one starts. */
  | { type: "setRhythm"; trackId: string; bar: number; rhythm: ChordHit[] }
  | { type: "setChordMode"; trackId: string; mode: ChordMode }
  /** Turns a chord track into a usual track with the same notes. No command does the opposite. */
  | { type: "convertChordTrack"; trackId: string }
  /** The rows go from the lowest one up. */
  | { type: "addDrumTrack"; trackId: string; rows: DrumRow[] }
  /** Adds a row at the top. */
  | { type: "addDrumRow"; trackId: string; row: DrumRow }
  /** `row` is the index from the lowest row up. */
  | { type: "setDrumRow"; trackId: string; row: number; instrumentId?: string; pitch?: number }
  /** Also removes the notes of the row. */
  | { type: "removeDrumRow"; trackId: string; row: number }
  | { type: "removeTrack"; trackId: string }
  /** Adds a copy below a track, with its own sections. */
  | { type: "duplicateTrack"; trackId: string; newTrackId: string }
  /** The tracks that the roll of a note track shows behind its notes. */
  | { type: "setOverlays"; trackId: string; overlayIds: string[] }
  /** `toIndex` is the index after the move. */
  | { type: "moveTrack"; trackId: string; toIndex: number }
  /** An empty name removes the name. */
  | { type: "renameTrack"; trackId: string; name: string }
  | { type: "setTrackInstrument"; trackId: string; instrumentId: string }
  /** The scale that the roll shows; null for none. Not for a drum track. */
  | { type: "setScale"; trackId: string; scale: TrackScale | null }
  | { type: "setMix"; trackId: string; volume?: number; muted?: boolean; solo?: boolean }
  /** A note that starts inside a copy of a section goes into the section. */
  | { type: "addNotes"; trackId: string; notes: NewNote[] }
  | { type: "updateNotes"; changes: NoteChange[] }
  | { type: "removeNotes"; noteIds: string[] }
  /** Makes a section from the notes that start in a range of bars on some tracks. */
  | {
      type: "createSection";
      sectionId: string;
      placementId: string;
      trackIds: string[];
      bar: number;
      bars: number;
      name?: string;
    }
  | { type: "renameSection"; sectionId: string; name: string }
  /** Adds a linked copy. `replace` permits it to remove the free notes it covers. */
  | { type: "placeSection"; placementId: string; sectionId: string; bar: number; replace?: boolean }
  | { type: "movePlacement"; placementId: string; bar: number; replace?: boolean }
  /** Removes a copy with its notes. The last copy takes its section with it. */
  | { type: "removePlacement"; placementId: string }
  /** Gives one copy its own section, with the new id `sectionId`. */
  | { type: "makeIndependent"; placementId: string; sectionId: string }
  /** Removes a copy but keeps its notes, as free notes. */
  | { type: "removeBracket"; placementId: string };

/**
 * Make an empty song.
 *
 * @throws SongError "invalid-data" for values outside the rules of a song.
 */
export function createSong(options: SongOptions = {}): Song {
  const { title = "Untitled", bars = 16, beatsPerBar = 4, tempo = 110 } = options;
  const empty: Song = {
    version: 3,
    title: "",
    tempo: 110,
    beatsPerBar: 4,
    bars: 16,
    instruments: [],
    tracks: [],
    sections: [],
    placements: [],
  };
  // The setters have the checks, so a new song obeys the same rules as a changed one.
  return setTempo(setBeatsPerBar(setBars(setTitle(empty, title), bars), beatsPerBar), tempo);
}

/**
 * Apply one change to a song and return the changed song, which is always valid.
 *
 * @throws SongError with a code that tells why the change is not possible.
 * @throws InstrumentError for an unknown preset or invalid controls.
 */
export function applyCommand(song: Song, command: SongCommand): Song {
  switch (command.type) {
    case "setTitle":
      return setTitle(song, command.title);
    case "setTempo":
      return setTempo(song, command.tempo);
    case "setBeatsPerBar":
      return setBeatsPerBar(song, command.beatsPerBar);
    case "setBars":
      return setBars(song, command.bars);
    case "insertBars":
      return insertBars(song, command.bar, command.bars);
    case "removeBars":
      return removeBars(song, command.bar, command.bars);
    case "moveBars":
      return moveBars(song, command.bar, command.bars, command.toBar);
    case "pasteBars":
      return pasteBars(song, command.bar, command.clip, command.id, command.replace === true);
    case "addInstrument":
      return addInstrument(song, command.instrument);
    case "updateInstrument":
      return updateInstrument(song, command.instrument);
    case "removeInstrument":
      return removeInstrument(song, command.instrumentId);
    case "addTrack":
      return addTrack(song, command.trackId, command.instrumentId);
    case "addChordTrack":
      return addChordTrack(song, command.trackId, command.instrumentId);
    case "setChord":
      return setChord(song, command.trackId, command.bar, command.chord);
    case "setRhythm":
      return setRhythm(song, command.trackId, command.bar, command.rhythm);
    case "setChordMode":
      return setChordMode(song, command.trackId, command.mode);
    case "convertChordTrack":
      return convertChordTrack(song, command.trackId);
    case "addDrumTrack":
      return addDrumTrack(song, command.trackId, command.rows);
    case "addDrumRow":
      return addDrumRow(song, command.trackId, command.row);
    case "setDrumRow":
      return setDrumRow(song, command.trackId, command.row, command);
    case "removeDrumRow":
      return removeDrumRow(song, command.trackId, command.row);
    case "removeTrack":
      return removeTrack(song, command.trackId);
    case "duplicateTrack":
      return duplicateTrack(song, command.trackId, command.newTrackId);
    case "setOverlays":
      return setOverlays(song, command.trackId, command.overlayIds);
    case "moveTrack":
      return moveTrack(song, command.trackId, command.toIndex);
    case "renameTrack":
      return renameTrack(song, command.trackId, command.name);
    case "setTrackInstrument":
      return setTrackInstrument(song, command.trackId, command.instrumentId);
    case "setScale":
      return setScale(song, command.trackId, command.scale);
    case "setMix":
      return setMix(song, command.trackId, command);
    case "addNotes":
      return addNotes(song, command.trackId, command.notes);
    case "updateNotes":
      return updateNotes(song, command.changes);
    case "removeNotes":
      return removeNotes(song, command.noteIds);
    case "createSection":
      return createSection(song, command);
    case "renameSection":
      return renameSection(song, command.sectionId, command.name);
    case "placeSection": {
      const { placementId, sectionId, bar, replace } = command;
      return placeSection(song, { id: placementId, sectionId, bar }, replace === true);
    }
    case "movePlacement":
      return movePlacement(song, command.placementId, command.bar, command.replace === true);
    case "removePlacement":
      return removePlacement(song, command.placementId);
    case "makeIndependent":
      return makeIndependent(song, command.placementId, command.sectionId);
    case "removeBracket":
      return removeBracket(song, command.placementId);
    default:
      return rejectUnknown(command);
  }
}

/**
 * Refuse a command of an unknown type. The parameter type `never` makes the compiler
 * report a missing case; the error is for commands that the compiler did not see.
 */
function rejectUnknown(_command: never): never {
  throw invalidData("This change of the song is of an unknown type.");
}
