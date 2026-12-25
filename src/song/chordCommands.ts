// The commands that change a chord track, or turn it into a usual one.

import { CHORD_GROUPS } from "../music/chords.ts";
import {
  checkInteger,
  checkNumber,
  findById,
  invalidData,
} from "./checks.ts";
import { chordNotes } from "./chordNotes.ts";
import type { BarChord, ChordHit, ChordMode, ChordTrack, MelodyTrack, Song } from "./model.ts";
import { locateNotes, mapShared, sortNotes } from "./noteLists.ts";
import { barTicks, placementAt } from "./query.ts";

/** All ways to play a chord, in the order of the list on the screen. */
export const CHORD_MODES: readonly ChordMode[] = ["together", "up", "down"];

/**
 * Set the chord of a bar; null for none. In a copy of a section, all copies change.
 *
 * @param chord - Without a rhythm it keeps that of the present chord, or gets one long hit.
 */
export function setChord(
  song: Song,
  trackId: string,
  bar: number,
  chord: { pitch: number; type: string; rhythm?: readonly ChordHit[] } | null,
): Song {
  return changeChord(song, trackId, bar, (present) => {
    const rhythm = chord?.rhythm ?? present?.rhythm ?? fullRhythm(song);
    return chord && { ...chord, rhythm };
  });
}

/** Give the chord of a bar another rhythm. In a copy of a section, all copies change. */
export function setRhythm(
  song: Song,
  trackId: string,
  bar: number,
  rhythm: readonly ChordHit[],
): Song {
  return changeChord(song, trackId, bar, (present) => {
    if (!present) throw invalidData("A bar without a chord has no rhythm.");
    return { ...present, rhythm };
  });
}

/** Replace the chord of a bar where it is stored: on the track, or in the section of a copy. */
function changeChord(
  song: Song,
  trackId: string,
  bar: number,
  change: (present: BarChord | undefined) => Omit<Record<keyof BarChord, unknown>, "bar"> | null,
): Song {
  const track = findChordTrack(song, trackId);
  checkInteger(bar, 0, song.bars - 1, "bar of the chord");
  const placement = placementAt(song, trackId, bar * barTicks(song));
  /** Change the chord at one bar of a list. */
  const changed = (chords: readonly BarChord[], at: number) => {
    const others = chords.filter((other) => other.bar !== at);
    const next = change(chords.find((other) => other.bar === at));
    if (next) others.push(checkedChord({ ...next, bar: at }, song.bars, barTicks(song)));
    return sortChords(others);
  };
  if (!placement) return replaceTrack(song, { ...track, chords: changed(track.chords, bar) });

  const sections = song.sections.map((section) =>
    section.id !== placement.sectionId
      ? section
      : {
          ...section,
          parts: section.parts.map((part) =>
            part.trackId === trackId
              ? { ...part, chords: changed(part.chords ?? [], bar - placement.bar) }
              : part,
          ),
        },
  );
  return { ...song, sections };
}

/** Change how the hits of a track play the chords. */
export function setChordMode(song: Song, trackId: string, mode: ChordMode): Song {
  return replaceTrack(song, { ...findChordTrack(song, trackId), mode: checkedMode(mode) });
}

/** Turn a chord track into a usual track with the same notes, also those in sections. */
export function convertChordTrack(song: Song, trackId: string): Song {
  const { chords, mode, ...track } = findChordTrack(song, trackId);
  /** Make the notes for one list of chords. */
  const notesOf = (list: readonly BarChord[], owner: string) =>
    sortNotes(chordNotes(list, mode, barTicks(song), owner));

  const converted: MelodyTrack = { ...track, notes: notesOf(chords, trackId) };
  const sections = mapShared(song.sections, (section) => ({
    ...section,
    parts: mapShared(section.parts, (part) =>
      part.trackId === trackId
        ? { trackId, notes: notesOf(part.chords ?? [], `${section.id}~${trackId}`) }
        : part,
    ),
  }));
  const usedIds = locateNotes(song);
  const parts = sections.flatMap((section) => section.parts).filter((part) => part.trackId === trackId);
  if ([converted, ...parts].some(({ notes }) => notes.some(({ id }) => usedIds.has(id)))) {
    throw invalidData("The song already has a note with the id of a new one.");
  }
  return replaceTrack({ ...song, sections }, converted);
}

/** The rhythm of a new chord: one hit for the full bar. */
export function fullRhythm(song: Song): ChordHit[] {
  return [{ start: 0, length: barTicks(song), velocity: 0.8 }];
}

/** Fit chords to bars of another length. A hit that ended with the old bar ends with the new one. */
export function fitChords(chords: readonly BarChord[], oldTicks: number, newTicks: number): BarChord[] {
  return chords.map((chord) => {
    const fitted = chord.rhythm
      .filter(({ start }) => start < newTicks)
      .map((hit) =>
        hit.start + hit.length === oldTicks ? { ...hit, length: newTicks - hit.start } : hit,
      );
    return { ...chord, rhythm: checkedRhythm(fitted, newTicks) };
  });
}

/** Check a chord, and copy it. `bars` is the length of the song or of the section. */
export function checkedChord(
  { bar, pitch, type, rhythm }: Record<keyof BarChord, unknown>,
  bars: number,
  ticksPerBar: number,
): BarChord {
  checkInteger(bar, 0, bars - 1, "bar of the chord");
  const chord = CHORD_GROUPS.flatMap(({ chords }) => chords).find(({ id }) => id === type);
  if (!chord) throw invalidData("This type of chord is unknown.");
  checkInteger(pitch, 0, 127, "root of the chord");
  // The highest note must also be a MIDI note.
  if ((pitch as number) + Math.max(...chord.steps) > 127) throw invalidData("This chord is too high.");
  if (!Array.isArray(rhythm)) throw invalidData("The rhythm of a chord must be a list.");
  return {
    bar: bar as number,
    pitch: pitch as number,
    type: chord.id,
    rhythm: checkedRhythm(rhythm, ticksPerBar),
  };
}

/** Sort chords in place by bar, and make sure that no bar has two. */
export function sortChords(chords: BarChord[]): BarChord[] {
  if (new Set(chords.map(({ bar }) => bar)).size < chords.length) {
    throw invalidData("A bar can have only one chord.");
  }
  return chords.sort((a, b) => a.bar - b.bar);
}

/** Check and copy the hits of a rhythm. Of two hits at one place, the later one in the list stays. */
function checkedRhythm(
  rhythm: readonly Record<keyof ChordHit, unknown>[],
  ticksPerBar: number,
): ChordHit[] {
  const byStart = new Map<number, ChordHit>();
  for (const { start, length, velocity } of rhythm) {
    checkInteger(start, 0, ticksPerBar - 1, "start of the hit");
    checkInteger(length, 1, Number.MAX_SAFE_INTEGER, "length of the hit");
    checkNumber(velocity, 0, 1, "velocity");
    byStart.set(start as number, { start, length, velocity } as ChordHit);
  }
  const hits = [...byStart.values()].sort((a, b) => a.start - b.start);
  return hits.map((hit, index) => {
    const end = hits[index + 1]?.start ?? ticksPerBar;
    return { ...hit, length: Math.min(hit.length, end - hit.start) };
  });
}

/** Check a way to play the chords. */
export function checkedMode(mode: unknown): ChordMode {
  const known = CHORD_MODES.find((candidate) => candidate === mode);
  if (!known) throw invalidData("This way to play chords is unknown.");
  return known;
}

/** Find a chord track, or throw. */
function findChordTrack(song: Song, trackId: string): ChordTrack {
  const track = findById(song.tracks, trackId, "track");
  if (!track.chords) throw invalidData("This track is not a chord track.");
  return track;
}

/** Put a changed track in the place of the track with the same id. */
function replaceTrack(song: Song, changed: ChordTrack | MelodyTrack): Song {
  return { ...song, tracks: song.tracks.map((track) => (track.id === changed.id ? changed : track)) };
}
