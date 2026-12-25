// Songs as text, for files and for the automatic save. Text can come from anywhere,
// so the parser checks every rule of a song.
//
// The parser makes each object again, field by field. Thus nothing that the text
// adds to an object can get into the song.

import { parseInstrument, serialiseInstrument } from "../instruments/instrument.ts";
import { InstrumentError } from "../instruments/model.ts";
import type { Instrument } from "../instruments/model.ts";
import {
  checkedScale,
  checkFilledText,
  checkFlag,
  checkInteger,
  checkNumber,
  checkText,
  invalidData,
} from "./checks.ts";
import { checkedChord, checkedMode, sortChords } from "./chordCommands.ts";
import { checkRowCount } from "./drumCommands.ts";
import { uniqueName } from "./instrumentNames.ts";
import { SECTION_COLOR_COUNT, SONG_LIMITS } from "./model.ts";
import type { BarChord, DrumRow, Placement, Section, SectionPart, Song, SongNote, Track } from "./model.ts";
import { sortNotes } from "./noteLists.ts";
import { checkOverlays } from "./trackCommands.ts";
import { barTicks, checkPlacement, highestPitch, instrumentIdsOf } from "./query.ts";

/** Version of the saved format. */
const FORMAT_VERSION = 3;

/** An object from the text. Its fields can have any value. */
type Data = Record<string, unknown>;

/** Write a song as JSON text. */
export function serialiseSong(song: Song): string {
  return JSON.stringify(song);
}

/**
 * Read a song from text. Lists in a wrong order are sorted; extra fields are dropped.
 * It also reads version 1, where each track had its own instrument, and version 2, which
 * had no drum tracks.
 *
 * @throws SongError "invalid-data", with a message that a user can read, if the text
 *   is not a valid song.
 */
export function parseSong(text: string): Song {
  const song = readSong(upgradeData(readObject(parseJson(text), "song")));
  checkUniqueIds(song.instruments, "instrument");
  checkUniqueIds(song.tracks, "track");
  checkUniqueIds(song.sections, "section");
  checkUniqueIds(song.placements, "placement");
  checkUniqueIds(allNotes(song), "note");
  checkInstrumentUse(song);
  checkRowUse(song);
  checkChordUse(song);
  for (const track of song.tracks) checkOverlays(song, track, track.overlays ?? []);
  checkSectionUse(song);
  checkPlacements(song);
  return song;
}

/** Read JSON text, with our own error type for text that is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw invalidData("The song data is not valid JSON.");
  }
}

/** Change data of an old version to the present form. Other data stays. */
function upgradeData(data: Data): Data {
  const old = data.version === 1 ? toVersion2(data) : data;
  if (old.version !== 2) return old;
  const tracks = readList(old.tracks, "tracks", (value) => {
    // These fields had no meaning before version 3.
    const { rows: _rows, scale: _scale, name: _name, ...track } = readObject(value, "track");
    return track;
  });
  return { ...old, version: FORMAT_VERSION, tracks };
}

/**
 * Change data of version 1 to the form of version 2. Only the rules
 * that version 2 does not have are checked here. The reader checks all the others.
 */
function toVersion2(data: Data): Data {
  const instruments: Data[] = [];
  const usedNames: string[] = [];
  const tracks = readList(data.tracks, "tracks", (value) => {
    const track = readObject(value, "track");
    const instrument = readObject(track.instrument, "instrument");
    if (instrument.id !== track.id) {
      throw invalidData("The id of an instrument must be the id of its track.");
    }
    checkText(instrument.name, "name of the instrument");
    // Version 1 permitted empty names. Equal names are permitted in both versions,
    // but the user could not tell them apart in one list of instruments.
    const name = uniqueName(instrument.name as string, usedNames);
    usedNames.push(name);
    instruments.push({ ...instrument, name });
    return { ...track, instrumentId: track.id };
  });
  return { ...data, version: 2, instruments, tracks };
}

/** Read the whole song. The rules between its parts are not checked here. */
function readSong(data: Data): Song {
  const { version, title, tempo, beatsPerBar, bars, ...lists } = data;
  if (version !== FORMAT_VERSION) throw invalidData("The song data has an unknown version.");
  checkText(title, "title");
  checkNumber(tempo, SONG_LIMITS.tempo.min, SONG_LIMITS.tempo.max, "tempo");
  if (beatsPerBar !== 2 && beatsPerBar !== 3 && beatsPerBar !== 4) {
    throw invalidData("A bar must have 2, 3 or 4 beats.");
  }
  checkInteger(bars, SONG_LIMITS.bars.min, SONG_LIMITS.bars.max, "number of bars");

  const ticksPerBar = barTicks({ beatsPerBar });
  const instruments = readList(lists.instruments, "instruments", readInstrument);
  checkCount(instruments, SONG_LIMITS.instruments.max, "instruments");
  const tracks = readList(lists.tracks, "tracks", (track) =>
    readTrack(track, bars as number, ticksPerBar),
  );
  checkCount(tracks, SONG_LIMITS.tracks.max, "tracks");

  return {
    version: FORMAT_VERSION,
    title: title as string,
    tempo: tempo as number,
    beatsPerBar,
    bars: bars as number,
    instruments,
    tracks,
    sections: readList(lists.sections, "sections", (section) =>
      readSection(section, tracks, ticksPerBar),
    ),
    placements: sortPlacements(readList(lists.placements, "placements", readPlacement)),
  };
}

/** Read a track with its free notes and chords, which must be in the `bars` of the song. */
function readTrack(value: unknown, bars: number, ticksPerBar: number): Track {
  const data = readObject(value, "track");
  const { id, name, instrumentId, scale, rows, volume, muted, solo, notes } = data;
  const { chords, mode, overlays } = data;
  checkFilledText(id, "id of the track");
  // Not all tracks have a name, and older files of version 3 have none.
  if (name !== undefined) checkFilledText(name, "name of the track");
  checkNumber(volume, 0, 1, "volume");
  checkFlag(muted, "mute setting");
  checkFlag(solo, "solo setting");
  const base = {
    id: id as string,
    ...(name !== undefined && { name: name as string }),
    volume: volume as number,
    muted: muted as boolean,
    solo: solo as boolean,
    notes: readNotes(notes, bars * ticksPerBar),
  };
  if (rows !== undefined) return { ...base, rows: readRows(rows) };
  checkFilledText(instrumentId, "instrument id of the track");
  if (chords !== undefined) {
    return {
      ...base,
      instrumentId: instrumentId as string,
      chords: readChords(chords, bars, ticksPerBar),
      mode: checkedMode(mode),
    };
  }
  const track = {
    ...base,
    instrumentId: instrumentId as string,
    ...(overlays !== undefined && { overlays: readList(overlays, "overlays", readId) }),
  };
  // The first files of version 3 have no scales.
  if (scale === undefined) return track;
  const { root, type } = readObject(scale, "scale");
  return { ...track, scale: checkedScale({ root, type }) };
}

/** Read the chords of a track or of a section with this number of bars. */
function readChords(value: unknown, bars: number, ticksPerBar: number): BarChord[] {
  return sortChords(
    readList(value, "chords", (item) => {
      const { bar, pitch, type, rhythm } = readObject(item, "chord");
      const hits = readList(rhythm, "rhythm", readHit);
      return checkedChord({ bar, pitch, type, rhythm: hits }, bars, ticksPerBar);
    }),
  );
}

/** Read one hit of a rhythm. The rhythm checks its values. */
function readHit(value: unknown) {
  const { start, length, velocity } = readObject(value, "hit");
  return { start, length, velocity };
}

/** Read the id of a track. */
function readId(value: unknown): string {
  checkFilledText(value, "id of the track");
  return value as string;
}

/** Read the rows of a drum track. */
function readRows(value: unknown): DrumRow[] {
  const rows = readList(value, "rows of the drum track", (item) => {
    const { instrumentId, pitch } = readObject(item, "row");
    checkFilledText(instrumentId, "instrument id of the row");
    checkInteger(pitch, 0, 127, "note of the row");
    return { instrumentId: instrumentId as string, pitch: pitch as number };
  });
  checkRowCount(rows.length);
  return rows;
}

/** Read one instrument. */
function readInstrument(value: unknown): Instrument {
  const data = readObject(value, "instrument");
  checkFilledText(data.name, "name of the instrument");
  // The preset lookup puts the id in its message, which fails for some objects.
  checkText(data.presetId, "preset of the instrument");
  try {
    // The text format has the only complete check of an instrument.
    return parseInstrument(serialiseInstrument(data as unknown as Instrument));
  } catch (error) {
    if (error instanceof InstrumentError) throw invalidData(error.message);
    // Data with very deep nesting is too much for the JSON writer.
    throw invalidData("The instrument data is not valid.");
  }
}

/** Read a section with its parts in track order. */
function readSection(value: unknown, tracks: Track[], ticksPerBar: number): Section {
  const { id, name, color, bars, parts } = readObject(value, "section");
  checkFilledText(id, "id of the section");
  checkFilledText(name, "name of the section");
  checkInteger(color, 0, SECTION_COLOR_COUNT - 1, "colour of the section");
  checkInteger(bars, 1, SONG_LIMITS.bars.max, "number of bars in the section");
  return {
    id: id as string,
    name: name as string,
    color: color as number,
    bars: bars as number,
    parts: orderParts(
      readList(parts, "parts of the section", (part) => readPart(part, bars as number, ticksPerBar)),
      tracks,
    ),
  };
}

/** Read what a section with this number of bars has on one track. */
function readPart(value: unknown, bars: number, ticksPerBar: number): SectionPart {
  const { trackId, notes, chords } = readObject(value, "part of the section");
  checkFilledText(trackId, "track id of the section part");
  return {
    trackId: trackId as string,
    notes: readNotes(notes, bars * ticksPerBar),
    ...(chords !== undefined && { chords: readChords(chords, bars, ticksPerBar) }),
  };
}

/** Put parts in track order. Each must have its own track, and there must be one. */
function orderParts(parts: SectionPart[], tracks: Track[]): SectionPart[] {
  if (parts.length === 0) throw invalidData("A section needs at least one track.");
  const trackOrder = new Map(tracks.map(({ id }, index) => [id, index]));
  const usedTrackIds = new Set<string>();
  for (const { trackId } of parts) {
    if (!trackOrder.has(trackId)) throw invalidData("A section uses a track that is not in the song.");
    if (usedTrackIds.has(trackId)) throw invalidData("A section can use each track only once.");
    usedTrackIds.add(trackId);
  }
  const orderOf = ({ trackId }: SectionPart) => trackOrder.get(trackId) ?? 0;
  return parts.sort((a, b) => orderOf(a) - orderOf(b));
}

/** Read one copy of a section. */
function readPlacement(value: unknown): Placement {
  const { id, sectionId, bar } = readObject(value, "placement");
  checkFilledText(id, "id of the placement");
  checkFilledText(sectionId, "section id of the placement");
  checkInteger(bar, 0, SONG_LIMITS.bars.max - 1, "bar of the placement");
  return { id: id as string, sectionId: sectionId as string, bar: bar as number };
}

/** Sort placements in place by bar and id. */
function sortPlacements(placements: Placement[]): Placement[] {
  // Ids are compared by character code, so the order is the same in every locale.
  return placements.sort((a, b) => a.bar - b.bar || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Read a list of notes that must end at or before `end`, and sort it. */
function readNotes(value: unknown, end: number): SongNote[] {
  return sortNotes(readList(value, "notes", (note) => readNote(note, end)));
}

/** Read one note that must end at or before `end`. */
function readNote(value: unknown, end: number): SongNote {
  const { id, pitch, start, length, velocity } = readObject(value, "note");
  checkFilledText(id, "id of the note");
  checkInteger(pitch, 0, 127, "pitch");
  checkInteger(start, 0, end - 1, "start of the note");
  checkInteger(length, 1, end - (start as number), "length of the note");
  checkNumber(velocity, 0, 1, "velocity");
  return {
    id: id as string,
    pitch: pitch as number,
    start: start as number,
    length: length as number,
    velocity: velocity as number,
  };
}

/** Make sure that a value is an object with named fields. */
function readObject(value: unknown, name: string): Data {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw invalidData(`The ${name} must be an object.`);
  }
  return value as Data;
}

/** Read each item of a list into a new list. */
function readList<T>(value: unknown, name: string, readItem: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw invalidData(`The ${name} must be a list.`);
  return value.map((item) => readItem(item));
}

/** Make sure that a song does not have too many items of a kind. */
function checkCount(items: unknown[], max: number, name: string): void {
  if (items.length > max) throw invalidData(`A song can have at most ${max} ${name}.`);
}

/** List the stored notes of a song: free notes and section notes. */
function allNotes(song: Song): SongNote[] {
  const parts = song.sections.flatMap((section) => section.parts);
  return [...song.tracks, ...parts].flatMap(({ notes }) => notes);
}

/** Make sure that no two items have the same id. */
function checkUniqueIds(items: { id: string }[], kind: string): void {
  const usedIds = new Set<string>();
  for (const { id } of items) {
    if (usedIds.has(id)) throw invalidData(`The song has more than one ${kind} with the id "${id}".`);
    usedIds.add(id);
  }
}

/** Make sure that each track uses an instrument of the song. */
function checkInstrumentUse(song: Song): void {
  const instrumentIds = new Set(song.instruments.map(({ id }) => id));
  if (song.tracks.some((track) => instrumentIdsOf(track).some((id) => !instrumentIds.has(id)))) {
    throw invalidData("A track uses an instrument that is not in the song.");
  }
}

/** Make sure that each note of a drum track is on one of its rows. */
function checkRowUse(song: Song): void {
  const parts = song.sections.flatMap((section) => section.parts);
  for (const track of song.tracks) {
    const lists = [track, ...parts.filter(({ trackId }) => trackId === track.id)];
    if (lists.some(({ notes }) => notes.some(({ pitch }) => pitch > highestPitch(track)))) {
      throw invalidData("A note is on a row that the drum track does not have.");
    }
  }
}

/** Make sure that chord tracks have only chords, and other tracks none. */
function checkChordUse(song: Song): void {
  const parts = song.sections.flatMap((section) => section.parts);
  for (const track of song.tracks) {
    const own = [track, ...parts.filter(({ trackId }) => trackId === track.id)];
    if (own.some(({ chords }) => (chords === undefined) !== (track.chords === undefined))) {
      throw invalidData("Only a chord track can have chords, in all of its sections.");
    }
    if (track.chords && own.some(({ notes }) => notes.length > 0)) {
      throw invalidData("A chord track cannot have notes.");
    }
  }
}

/** Make sure that each placement has a section, and each section a placement. */
function checkSectionUse(song: Song): void {
  const sectionIds = new Set(song.sections.map(({ id }) => id));
  const placedIds = new Set(song.placements.map(({ sectionId }) => sectionId));
  if (song.placements.some(({ sectionId }) => !sectionIds.has(sectionId))) {
    throw invalidData("A placement uses a section that is not in the song.");
  }
  if (song.sections.some(({ id }) => !placedIds.has(id))) {
    throw invalidData("Each section must have at least one placement.");
  }
}

/** Make sure that each placement is in the song and meets no other one and no free note. */
function checkPlacements(song: Song): void {
  for (const { id, sectionId, bar } of song.placements) {
    const { problem, covered, coveredChords } = checkPlacement(song, sectionId, bar, id);
    if (problem === "outside-song") throw invalidData("A section is not fully inside the song.");
    if (problem === "overlap") throw invalidData("Two sections overlap on the same track.");
    if (covered.length > 0) throw invalidData("A free note starts inside a section on its track.");
    if (coveredChords.length > 0) throw invalidData("A free chord is inside a section on its track.");
  }
}
