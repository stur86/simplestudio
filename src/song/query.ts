// Facts calculated from a song. Nothing here changes a song.

import type { Instrument } from "../instruments/model.ts";
import { chordNotes } from "./chordNotes.ts";
import { SongError, TICKS_PER_BEAT } from "./model.ts";
import type { BarChord, ChordTrack, MelodyTrack, Placement, Section, Song, SongNote, Track } from "./model.ts";

/** One note at one place where it sounds. */
export interface FlatNote {
  /** Unique in the song: `noteId`, or `noteId@placementId` for a section note. */
  key: string;
  noteId: string;
  trackId: string;
  /** The copy that this entry comes from; null for a free note. */
  placementId: string | null;
  /** The section that holds the note; null for a free note. */
  sectionId: string | null;
  pitch: number;
  /** Ticks from the start of the song. */
  start: number;
  /** Ticks. */
  length: number;
  velocity: number;
}

/** What a section would meet at some bar. */
export interface PlacementCheck {
  /** Why the section cannot be there; null if it can. */
  problem: "outside-song" | "overlap" | null;
  /** Free notes that the section would replace. Empty if there is a problem. */
  covered: FlatNote[];
  /** Free chords that the section would replace. Empty if there is a problem. */
  coveredChords: FlatChord[];
}

/** One chord at one place where it sounds. `bar` counts from the start of the song. */
export interface FlatChord extends BarChord {
  trackId: string;
  /** The copy that this entry comes from; null for a free chord. */
  placementId: string | null;
}

/**
 * Flat lists already made. Songs never change, so a list stays correct for as long
 * as its song exists. Weak keys let old songs, and their lists, be discarded.
 */
const flatNotesBySong = new WeakMap<Song, FlatNote[]>();

/** Length of one bar in ticks. */
export function barTicks(song: Pick<Song, "beatsPerBar">): number {
  return song.beatsPerBar * TICKS_PER_BEAT;
}

/** Length of the song in ticks. */
export function songTicks(song: Song): number {
  return song.bars * barTicks(song);
}

/**
 * List every note where it sounds: free notes, section notes once for each copy, and the
 * calculated notes of chord tracks. Sorted by start, track order, pitch and key. The same song object always
 * gives the same list object, so callers can compare it by identity.
 */
export function flattenSong(song: Song): FlatNote[] {
  const known = flatNotesBySong.get(song);
  if (known) return known;

  const flatNotes = [...freeNotes(song), ...placedNotes(song)];
  sortFlatNotes(flatNotes, song);
  flatNotesBySong.set(song, flatNotes);
  return flatNotes;
}

/** The highest MIDI pitch. The lowest is 0. */
const HIGHEST_MIDI_PITCH = 127;

/** Give the highest pitch that a note can have on a track: on a drum track, the top row. */
export function highestPitch({ rows }: Pick<Track, "rows">): number {
  return rows ? rows.length - 1 : HIGHEST_MIDI_PITCH;
}

/** List the ids of the instruments that a track uses. One can be there more than once. */
export function instrumentIdsOf(track: Track): string[] {
  return track.rows ? track.rows.map(({ instrumentId }) => instrumentId) : [track.instrumentId];
}

/**
 * Tell what a note of a track plays: on a drum track, the sound of its row.
 *
 * @throws SongError "not-found" if the song does not have the row or the instrument.
 */
export function soundOfNote(
  song: Song,
  track: Track,
  pitch: number,
): { instrument: Instrument; pitch: number } {
  if (!track.rows) return { instrument: instrumentOf(song, track), pitch };
  const row = track.rows[pitch];
  if (!row) throw new SongError("not-found", "This row is not on the track.");
  return { instrument: instrumentOf(song, row), pitch: row.pitch };
}

/**
 * Find the instrument that a track or a row uses.
 *
 * @throws SongError "not-found" if the song does not have it.
 */
export function instrumentOf(song: Song, track: Pick<MelodyTrack, "instrumentId">): Instrument {
  const instrument = song.instruments.find(({ id }) => id === track.instrumentId);
  if (!instrument) throw new SongError("not-found", "This instrument is not in the song.");
  return instrument;
}

/** Find the copy that covers a tick on a track, or null. */
export function placementAt(song: Song, trackId: string, tick: number): Placement | null {
  const bar = Math.floor(tick / barTicks(song));
  const covering = song.placements.find((placement) => {
    const section = findSection(song, placement.sectionId);
    return usesTrack(section, trackId) && barsOverlap(placement.bar, section.bars, bar, 1);
  });
  return covering ?? null;
}

/**
 * Tell what a section would meet if a copy of it started at a bar.
 *
 * @param ignorePlacementId - A placement that is being moved, so not in the way.
 * @throws SongError "not-found" for an unknown section.
 */
export function checkPlacement(
  song: Song,
  sectionId: string,
  bar: number,
  ignorePlacementId?: string,
): PlacementCheck {
  const section = findSection(song, sectionId);
  if (!Number.isInteger(bar) || bar < 0 || bar + section.bars > song.bars) {
    return { problem: "outside-song", covered: [], coveredChords: [] };
  }
  if (meetsPlacement(song, section, bar, ignorePlacementId)) {
    return { problem: "overlap", covered: [], coveredChords: [] };
  }
  return {
    problem: null,
    covered: freeNotesUnder(song, section, bar),
    coveredChords: freeChordsUnder(song, section, bar),
  };
}

/**
 * Find the first bar from `fromBar` on where a section fits without replacing
 * notes; if there is none, the first where it fits; else null.
 *
 * @throws SongError "not-found" for an unknown section.
 */
export function nextFreeBar(song: Song, sectionId: string, fromBar: number): number | null {
  const section = findSection(song, sectionId);
  let firstWithNotes: number | null = null;
  for (let bar = Math.max(0, Math.ceil(fromBar)); bar + section.bars <= song.bars; bar++) {
    const { problem, covered, coveredChords } = checkPlacement(song, sectionId, bar);
    if (problem) continue;
    if (covered.length + coveredChords.length === 0) return bar;
    firstWithNotes ??= bar;
  }
  return firstWithNotes;
}

/** Find a section by id, or throw SongError "not-found". */
function findSection(song: Song, sectionId: string): Section {
  const section = song.sections.find(({ id }) => id === sectionId);
  if (!section) throw new SongError("not-found", "This section is not in the song.");
  return section;
}

/** Tell if a section has a part on a track. */
function usesTrack(section: Section, trackId: string): boolean {
  return section.parts.some((part) => part.trackId === trackId);
}

/** Tell if two groups of bars have a bar in common. */
function barsOverlap(barA: number, barsA: number, barB: number, barsB: number): boolean {
  return barA < barB + barsB && barB < barA + barsA;
}

/** Tell if a section at a bar would meet a placement on one of its tracks. */
function meetsPlacement(
  song: Song,
  section: Section,
  bar: number,
  ignorePlacementId?: string,
): boolean {
  return song.placements.some((placement) => {
    if (placement.id === ignorePlacementId) return false;
    const other = findSection(song, placement.sectionId);
    return (
      barsOverlap(bar, section.bars, placement.bar, other.bars) &&
      other.parts.some((part) => usesTrack(section, part.trackId))
    );
  });
}

/** List the free notes on a section's tracks that start in its range at a bar. */
function freeNotesUnder(song: Song, section: Section, bar: number): FlatNote[] {
  const from = bar * barTicks(song);
  const to = from + section.bars * barTicks(song);
  // The notes of a chord track are not in the song, so nothing can remove or move them.
  const chordTrackIds = new Set(song.tracks.filter(({ chords }) => chords).map(({ id }) => id));
  return flattenSong(song).filter(
    (note) =>
      note.placementId === null &&
      note.start >= from &&
      note.start < to &&
      !chordTrackIds.has(note.trackId) &&
      usesTrack(section, note.trackId),
  );
}

/** List the free chords on a section's tracks in its range at a bar. */
function freeChordsUnder(song: Song, section: Section, bar: number): FlatChord[] {
  return section.parts.flatMap(({ trackId }) =>
    chordsOfTrack(song, trackId).filter(
      (chord) => chord.placementId === null && barsOverlap(bar, section.bars, chord.bar, 1),
    ),
  );
}

/** List the chords of a track where they sound, in all copies of its sections, by bar. */
export function chordsOfTrack(song: Song, trackId: string): FlatChord[] {
  const free = song.tracks.find(({ id }) => id === trackId)?.chords ?? [];
  const placed = song.placements.flatMap(({ id, sectionId, bar }) => {
    const part = findSection(song, sectionId).parts.find((candidate) => candidate.trackId === trackId);
    return (part?.chords ?? []).map((chord) => ({
      ...chord,
      bar: chord.bar + bar,
      trackId,
      placementId: id,
    }));
  });
  return [...free.map((chord) => ({ ...chord, trackId, placementId: null })), ...placed].sort(
    (a, b) => a.bar - b.bar,
  );
}

/** Find a chord track by its id; undefined for another kind of track. */
function chordTrackOf(song: Song, trackId: string): ChordTrack | undefined {
  const track = song.tracks.find(({ id }) => id === trackId);
  return track?.chords ? track : undefined;
}

/** Make the entries for all free notes, not yet in the final order. */
function freeNotes(song: Song): FlatNote[] {
  return song.tracks.flatMap((track) =>
    (track.chords ? chordNotes(track.chords, track.mode, barTicks(song), track.id) : track.notes).map(
      (note) => flatNote(note, track.id, null, 0),
    ),
  );
}

/** Make the entries for all section notes in all copies, not yet in the final order. */
function placedNotes(song: Song): FlatNote[] {
  return song.placements.flatMap((placement) => {
    const offset = placement.bar * barTicks(song);
    return findSection(song, placement.sectionId).parts.flatMap(({ trackId, notes, chords }) => {
      const track = chordTrackOf(song, trackId);
      const owner = `${placement.sectionId}~${trackId}`;
      const all = track ? chordNotes(chords ?? [], track.mode, barTicks(song), owner) : notes;
      return all.map((note) => flatNote(note, trackId, placement, offset));
    });
  });
}

/** Make the entry for one note; `offset` is where its section starts, in ticks. */
function flatNote(
  note: SongNote,
  trackId: string,
  placement: Placement | null,
  offset: number,
): FlatNote {
  return {
    key: placement ? `${note.id}@${placement.id}` : note.id,
    noteId: note.id,
    trackId,
    placementId: placement?.id ?? null,
    sectionId: placement?.sectionId ?? null,
    pitch: note.pitch,
    start: note.start + offset,
    length: note.length,
    velocity: note.velocity,
  };
}

/** Sort entries in place by start, track order, pitch and key. */
function sortFlatNotes(flatNotes: FlatNote[], song: Song): void {
  const trackOrder = new Map(song.tracks.map((track, index) => [track.id, index]));
  const orderOf = (note: FlatNote) => trackOrder.get(note.trackId) ?? 0;
  flatNotes.sort(
    (a, b) =>
      a.start - b.start ||
      orderOf(a) - orderOf(b) ||
      a.pitch - b.pitch ||
      compareText(a.key, b.key),
  );
}

/** Compare by character code, so the order is the same in every locale. */
function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
