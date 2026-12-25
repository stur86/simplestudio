// The commands that make, place and remove sections.

import { checkFilledText, checkInteger, checkNewId, findById, invalidData } from "./checks.ts";
import { SECTION_COLOR_COUNT, SONG_LIMITS, SongError } from "./model.ts";
import type { BarChord, Placement, Section, SectionPart, Song, Track } from "./model.ts";
import { cutNote, locateNotes, withNotes, withoutNotes } from "./noteLists.ts";
import type { LocatedNote } from "./noteLists.ts";
import { sortChords } from "./chordCommands.ts";
import { barTicks, checkPlacement } from "./query.ts";
import type { FlatChord, FlatNote, PlacementCheck } from "./query.ts";
import { uniqueName } from "./instrumentNames.ts";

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
    .map(emptyPart);
  const section: Section = { id: sectionId, name, color: defaultColor(song), bars, parts };
  const withSection = { ...song, sections: [...song.sections, section] };

  const { covered, coveredChords } = checkPlace(withSection, sectionId, bar);
  const from = bar * barTicks(song);
  const sectionNotes = covered.map((flat) => ({
    trackId: flat.trackId,
    sectionId,
    note: cutNote({ ...songNote(flat), start: flat.start - from }, bars * barTicks(song)),
  }));
  const moved = withNotes(withoutNotes(withSection, noteIdsOf(covered)), sectionNotes);
  const withChords = coveredChords.reduce(
    (result, chord) => addChord(result, sectionId, chord.trackId, { ...plainChord(chord), bar: chord.bar - bar }),
    withoutChords(moved, coveredChords),
  );
  return withPlacement(withChords, { id: placementId, sectionId, bar });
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
    parts: original.parts.map((part) => ({ ...part, notes: [] })),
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
  const freed = withNotes(removePlacement(song, placementId), notes);
  return section.parts.reduce(
    (result, { trackId, chords = [] }) =>
      addFreeChords(result, trackId, chords.map((chord) => ({ ...chord, bar: chord.bar + placement.bar }))),
    freed,
  );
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

/** Find what a section would cover, or throw if it cannot be there. */
function checkPlace(
  song: Song,
  sectionId: string,
  bar: number,
  ignorePlacementId?: string,
): PlacementCheck {
  const check = checkPlacement(song, sectionId, bar, ignorePlacementId);
  const { problem } = check;
  if (problem === "outside-song") {
    throw new SongError(problem, "The section must be fully inside the song.");
  }
  if (problem === "overlap") {
    throw new SongError(problem, "There is already a section in these bars.");
  }
  return check;
}

/** Remove the free notes and chords where a section will go, if `replace` permits it. */
function clearPlace(
  song: Song,
  sectionId: string,
  bar: number,
  replace: boolean,
  ignorePlacementId?: string,
): Song {
  const { covered, coveredChords } = checkPlace(song, sectionId, bar, ignorePlacementId);
  if (covered.length + coveredChords.length === 0) return song;
  if (!replace) throw new SongError("covers-notes", "There are already notes or chords in these bars.");
  return withoutChords(withoutNotes(song, noteIdsOf(covered)), coveredChords);
}

/** Make the empty part of a new section for a track. */
function emptyPart({ id, chords }: Track): SectionPart {
  return { trackId: id, notes: [], ...(chords && { chords: [] }) };
}

/** Take the stored fields of a chord from its entry in a flat list. */
function plainChord({ bar, pitch, type, rhythm }: FlatChord): BarChord {
  return { bar, pitch, type, rhythm };
}

/** Remove free chords. */
function withoutChords(song: Song, removed: readonly FlatChord[]): Song {
  if (removed.length === 0) return song;
  const tracks = song.tracks.map((track) => {
    const bars = removed.filter(({ trackId }) => trackId === track.id).map(({ bar }) => bar);
    if (!track.chords || bars.length === 0) return track;
    return { ...track, chords: track.chords.filter(({ bar }) => !bars.includes(bar)) };
  });
  return { ...song, tracks };
}

/** Add free chords to a track. */
function addFreeChords(song: Song, trackId: string, added: readonly BarChord[]): Song {
  if (added.length === 0) return song;
  const tracks = song.tracks.map((track) =>
    track.id === trackId && track.chords
      ? { ...track, chords: sortChords([...track.chords, ...added]) }
      : track,
  );
  return { ...song, tracks };
}

/** Add a chord to the part of a track in a section. Its bar counts from the start of the section. */
function addChord(song: Song, sectionId: string, trackId: string, chord: BarChord): Song {
  const sections = song.sections.map((section) =>
    section.id !== sectionId
      ? section
      : {
          ...section,
          parts: section.parts.map((part) =>
            part.trackId === trackId
              ? { ...part, chords: sortChords([...(part.chords ?? []), chord]) }
              : part,
          ),
        },
  );
  return { ...song, sections };
}

/**
 * Add a copy of a track below it. The copy gets its own sections, because a linked copy could
 * never be different. They are linked to each other as those of the original are.
 */
export function duplicateTrack(song: Song, trackId: string, newTrackId: string): Song {
  const track = findById(song.tracks, trackId, "track");
  checkNewId(song.tracks, newTrackId, "track");
  const { max } = SONG_LIMITS.tracks;
  if (song.tracks.length >= max) throw invalidData(`A song can have at most ${max} tracks.`);
  const newIdOf = (id: string) => `${id}~${newTrackId}`;
  const copyNotes = (notes: Track["notes"]) => notes.map((note) => ({ ...note, id: newIdOf(note.id) }));

  const names = song.tracks.flatMap(({ name }) => name ?? []);
  const copy: Track = {
    ...track,
    id: newTrackId,
    ...(track.name !== undefined && { name: uniqueName(track.name, names) }),
    notes: copyNotes(track.notes),
  };
  let changed: Song = { ...song, tracks: song.tracks.flatMap((other) => (other === track ? [track, copy] : [other])) };
  for (const section of song.sections) {
    const part = section.parts.find((candidate) => candidate.trackId === trackId);
    if (!part) continue;
    const id = newIdOf(section.id);
    checkNewId(changed.sections, id, "section");
    const added: Section = {
      ...section,
      id,
      // Another name and colour show that the two sections are not linked.
      name: uniqueName(section.name, changed.sections.map(({ name }) => name)),
      color: defaultColor(changed),
      parts: [{ ...part, trackId: newTrackId, notes: copyNotes(part.notes) }],
    };
    changed = { ...changed, sections: [...changed.sections, added] };
    for (const placement of song.placements.filter(({ sectionId }) => sectionId === section.id)) {
      const placementId = newIdOf(placement.id);
      checkNewId(changed.placements, placementId, "placement");
      changed = withPlacement(changed, { ...placement, id: placementId, sectionId: id });
    }
  }
  const copies = [copy, ...changed.sections.flatMap(({ parts }) => parts.filter((part) => part.trackId === newTrackId))];
  const usedIds = locateNotes(song);
  if (copies.some(({ notes }) => notes.some(({ id }) => usedIds.has(id)))) {
    throw invalidData("The song already has a note with the id of a new one.");
  }
  return changed;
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
