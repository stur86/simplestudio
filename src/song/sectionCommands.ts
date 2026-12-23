// The commands that make, place and remove sections.

import { checkFilledText, checkInteger, checkNewId, findById, invalidData } from "./checks.ts";
import { SECTION_COLOR_COUNT, SONG_LIMITS, SongError } from "./model.ts";
import type { Placement, Section, Song } from "./model.ts";
import { cutNote, locateNotes, withNotes, withoutNotes } from "./noteLists.ts";
import type { LocatedNote } from "./noteLists.ts";
import { barTicks, checkPlacement } from "./query.ts";
import type { FlatNote } from "./query.ts";

/** What is necessary to make a section from a range of bars. */
export interface SectionRange {
  sectionId: string;
  /** Id of the first copy, which is where the notes are now. */
  placementId: string;
  trackIds: string[];
  bar: number;
  bars: number;
  name?: string;
}

/** Make a section from the free notes that start in a range of bars. */
export function createSection(song: Song, range: SectionRange): Song {
  const { sectionId, placementId, bar, bars, name = defaultName(song) } = range;
  checkNewId(song.sections, sectionId, "section");
  checkNewId(song.placements, placementId, "placement");
  checkSectionTracks(song, range.trackIds);
  checkInteger(bars, 1, SONG_LIMITS.bars.max, "number of bars");
  checkFilledText(name, "name of the section");

  const parts = song.tracks
    .filter(({ id }) => range.trackIds.includes(id))
    .map(({ id }) => ({ trackId: id, notes: [] }));
  const section: Section = { id: sectionId, name, color: defaultColor(song), bars, parts };
  const withSection = { ...song, sections: [...song.sections, section] };

  const covered = findCoveredNotes(withSection, sectionId, bar);
  const from = bar * barTicks(song);
  const sectionNotes = covered.map((flat) => ({
    trackId: flat.trackId,
    sectionId,
    note: cutNote({ ...songNote(flat), start: flat.start - from }, bars * barTicks(song)),
  }));
  const moved = withNotes(withoutNotes(withSection, noteIdsOf(covered)), sectionNotes);
  return withPlacement(moved, { id: placementId, sectionId, bar });
}

/** Give a section another name. */
export function renameSection(song: Song, sectionId: string, name: string): Song {
  findById(song.sections, sectionId, "section");
  checkFilledText(name, "name of the section");
  const sections = song.sections.map((section) =>
    section.id === sectionId ? { ...section, name } : section,
  );
  return { ...song, sections };
}

/** Add a linked copy of a section. `replace` permits it to remove covered notes. */
export function placeSection(song: Song, placement: Placement, replace: boolean): Song {
  const { id, sectionId, bar } = placement;
  findById(song.sections, sectionId, "section");
  checkNewId(song.placements, id, "placement");
  return withPlacement(clearPlace(song, sectionId, bar, replace), placement);
}

/** Move a copy to another bar. `replace` permits it to remove covered notes. */
export function movePlacement(song: Song, placementId: string, bar: number, replace: boolean): Song {
  const placement = findById(song.placements, placementId, "placement");
  if (bar === placement.bar) return song;
  const cleared = clearPlace(song, placement.sectionId, bar, replace, placementId);
  const placements = cleared.placements.filter(({ id }) => id !== placementId);
  return withPlacement({ ...cleared, placements }, { ...placement, bar });
}

/** Remove a copy with its notes. The last copy takes its section with it. */
export function removePlacement(song: Song, placementId: string): Song {
  const { sectionId } = findById(song.placements, placementId, "placement");
  const placements = song.placements.filter(({ id }) => id !== placementId);
  const isInUse = placements.some((placement) => placement.sectionId === sectionId);
  const sections = isInUse ? song.sections : song.sections.filter(({ id }) => id !== sectionId);
  return { ...song, sections, placements };
}

/** Give one copy its own section, with copies of the notes. */
export function makeIndependent(song: Song, placementId: string, sectionId: string): Song {
  const placement = findById(song.placements, placementId, "placement");
  checkNewId(song.sections, sectionId, "section");
  if (!hasOtherPlacements(song, placement)) {
    throw invalidData("This section has only one copy, so it is already independent.");
  }
  const original = findById(song.sections, placement.sectionId, "section");
  const section: Section = {
    id: sectionId,
    name: defaultName(song),
    color: defaultColor(song),
    bars: original.bars,
    parts: original.parts.map(({ trackId }) => ({ trackId, notes: [] })),
  };
  const notes = notesOf(original).map(({ trackId, note }) => ({
    trackId,
    sectionId,
    note: { ...note, id: `${note.id}~${sectionId}` },
  }));
  checkNewNoteIds(song, notes);
  const placements = song.placements.map((other) =>
    other === placement ? { ...placement, sectionId } : other,
  );
  return withNotes({ ...song, sections: [...song.sections, section], placements }, notes);
}

/** Remove a copy but keep its notes at the same places, as free notes. */
export function removeBracket(song: Song, placementId: string): Song {
  const placement = findById(song.placements, placementId, "placement");
  const section = findById(song.sections, placement.sectionId, "section");
  const offset = placement.bar * barTicks(song);
  // The other copies still use the old ids, so the free notes need new ones.
  const needsNewIds = hasOtherPlacements(song, placement);
  const notes = notesOf(section).map(({ trackId, note }) => ({
    trackId,
    sectionId: null,
    note: {
      ...note,
      id: needsNewIds ? `${note.id}~${placementId}` : note.id,
      start: note.start + offset,
    },
  }));
  if (needsNewIds) checkNewNoteIds(song, notes);
  return withNotes(removePlacement(song, placementId), notes);
}

/** Make sure that the tracks for a new section exist and are each named once. */
function checkSectionTracks(song: Song, trackIds: string[]): void {
  if (trackIds.length === 0) throw invalidData("A section needs at least one track.");
  if (new Set(trackIds).size < trackIds.length) {
    throw invalidData("A section can use each track only once.");
  }
  for (const trackId of trackIds) findById(song.tracks, trackId, "track");
}

/**
 * Make sure that derived note ids are free. They can be in use when a placement id
 * or a section id is used again after its first owner went away.
 */
function checkNewNoteIds(song: Song, notes: LocatedNote[]): void {
  const usedIds = locateNotes(song);
  const repeated = notes.find(({ note }) => usedIds.has(note.id));
  if (repeated) throw invalidData(`The song already has a note with the id "${repeated.note.id}".`);
}

/** List the free notes that a section would cover, or throw if it cannot be there. */
function findCoveredNotes(
  song: Song,
  sectionId: string,
  bar: number,
  ignorePlacementId?: string,
): FlatNote[] {
  const { problem, covered } = checkPlacement(song, sectionId, bar, ignorePlacementId);
  if (problem === "outside-song") {
    throw new SongError(problem, "The section must be fully inside the song.");
  }
  if (problem === "overlap") {
    throw new SongError(problem, "There is already a section in these bars.");
  }
  return covered;
}

/** Remove the free notes where a section will go, if `replace` permits it. */
function clearPlace(
  song: Song,
  sectionId: string,
  bar: number,
  replace: boolean,
  ignorePlacementId?: string,
): Song {
  const covered = findCoveredNotes(song, sectionId, bar, ignorePlacementId);
  if (covered.length === 0) return song;
  if (!replace) throw new SongError("covers-notes", "There are already notes in these bars.");
  return withoutNotes(song, noteIdsOf(covered));
}

/** Add a placement, in order of bar and id. */
function withPlacement(song: Song, placement: Placement): Song {
  const placements = [...song.placements, placement].sort(
    (a, b) => a.bar - b.bar || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return { ...song, placements };
}

/** Tell if the section of a placement has other placements too. */
function hasOtherPlacements(song: Song, { id, sectionId }: Placement): boolean {
  return song.placements.some((other) => other.sectionId === sectionId && other.id !== id);
}

/** List the notes of a section, each with its place. */
function notesOf(section: Section): LocatedNote[] {
  return section.parts.flatMap(({ trackId, notes }) =>
    notes.map((note) => ({ trackId, sectionId: section.id, note })),
  );
}

/** Collect the ids of notes. */
function noteIdsOf(notes: FlatNote[]): Set<string> {
  return new Set(notes.map(({ noteId }) => noteId));
}

/** Take the stored fields of a note from its entry in the flat list. */
function songNote({ noteId, pitch, start, length, velocity }: FlatNote) {
  return { id: noteId, pitch, start, length, velocity };
}

/** Find the first name of A, B, ... Z, AA, AB, ... that no section has. */
function defaultName(song: Song): string {
  const usedNames = new Set(song.sections.map(({ name }) => name));
  let index = 0;
  while (usedNames.has(letterName(index))) index++;
  return letterName(index);
}

/** Make the name at an index: 0 is A, 25 is Z, 26 is AA. */
function letterName(index: number): string {
  const lastLetter = String.fromCharCode("A".charCodeAt(0) + (index % 26));
  return index < 26 ? lastLetter : letterName(Math.floor(index / 26) - 1) + lastLetter;
}

/** Find the first colour that no section uses; when all are in use, take turns. */
function defaultColor(song: Song): number {
  const usedColors = new Set(song.sections.map(({ color }) => color));
  for (let color = 0; color < SECTION_COLOR_COUNT; color++) {
    if (!usedColors.has(color)) return color;
  }
  return song.sections.length % SECTION_COLOR_COUNT;
}
