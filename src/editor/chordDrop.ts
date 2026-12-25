// What a chord does when the user drops it on a track.

import type { KeyChord } from "../music/chords.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import type { ChordHit, Song } from "../song/model.ts";
import { chordTrackCommands } from "../song/newInstruments.ts";
import { barTicks, chordsOfTrack, placementAt } from "../song/query.ts";
import type { NoteRef } from "./edits.ts";
import { GRIDS, snapTick } from "./geometry.ts";
import type { GridId } from "./geometry.ts";
import { DRAWN_VELOCITY, isSounding } from "./rollDrags.ts";
import { examplePitch, notesOfTrack } from "./trackView.ts";

const HIGHEST_PITCH = 127;

/** Where the pointer is. */
export interface ChordPlace {
  /** Null for the place that makes a new chord track. */
  trackId: string | null;
  /** Ticks from the start of the song. */
  tick: number;
  /** The pitch under the pointer in an open roll. Null on a closed track, which is too small to aim. */
  pitch: number | null;
}

/** What a release would do. */
export type ChordDrop =
  /** Sets the chord of a bar. */
  | { kind: "chord"; trackId: string; bar: number; pitch: number; type: string }
  /** Makes a chord track, with the chord in a bar. */
  | { kind: "track"; bar: number; root: number; type: string }
  /** Adds the notes of the chord. */
  | {
      kind: "notes";
      trackId: string;
      start: number;
      length: number;
      /** Without the notes that sound there already. */
      pitches: number[];
      /** The user chose the exact place, on an open roll. */
      isExact: boolean;
    };

/** Find what a drop does at a place. Null on a drum track, whose rows are not pitches. */
export function chordDropAt(
  song: Song,
  { root, chord }: KeyChord,
  place: ChordPlace,
  grid: GridId,
): ChordDrop | null {
  const { trackId, pitch } = place;
  const ticks = barTicks(song);
  const tick = Math.min(song.bars * ticks - 1, Math.max(0, place.tick));
  const bar = Math.floor(tick / ticks);
  const type = chord.id;
  if (trackId === null) return { kind: "track", bar, root, type };
  const track = song.tracks.find(({ id }) => id === trackId);
  if (!track || track.rows) return null;

  const top = Math.max(...chord.steps);
  if (track.chords) {
    const near = chordNear(song, trackId, bar);
    const rootPitch = near
      ? pitchNear(root, near.pitch, top)
      : rootAbove(root, examplePitch(song, trackId), top);
    return { kind: "chord", trackId, bar, pitch: rootPitch, type };
  }

  const start = pitch === null ? bar * ticks : snapTick(tick, GRIDS[grid], "floor");
  // The middle of the chord goes to the middle of the notes, so that the chord is among them.
  const wanted = pitch ?? middlePitch(song, trackId, bar) - top / 2;
  const lowest = pitchNear(root, Math.round(wanted), top);
  return {
    kind: "notes",
    trackId,
    start,
    length: (bar + 1) * ticks - start,
    pitches: chord.steps
      .map((step) => lowest + step)
      .filter((voice) => !isSounding(song, trackId, voice, start)),
    isExact: pitch !== null,
  };
}

/** Make the commands of a drop, and the references of the notes that it adds. */
export function chordDropCommands(
  song: Song,
  drop: ChordDrop,
  newId: () => string,
): { commands: SongCommand[]; added: NoteRef[] } {
  if (drop.kind === "track") {
    const { bar, root, type } = drop;
    const trackId = newId();
    const { commands, examplePitch: example } = chordTrackCommands(song, trackId, newId);
    // Every chord is far below the highest MIDI note here, because the example is a usual note.
    const chord = { pitch: rootAbove(root, example, 0), type };
    return { commands: [...commands, { type: "setChord", trackId, bar, chord }], added: [] };
  }
  const { trackId } = drop;
  if (drop.kind === "chord") {
    const { bar, pitch, type } = drop;
    const rhythm = rhythmForBar(song, trackId, bar);
    const chord = { pitch, type, ...(rhythm && { rhythm }) };
    return { commands: [{ type: "setChord", trackId, bar, chord }], added: [] };
  }
  const { start, length, pitches } = drop;
  if (pitches.length === 0) return { commands: [], added: [] };
  const notes: NewNote[] = pitches.map((pitch) => ({
    id: newId(),
    pitch,
    start,
    length,
    velocity: DRAWN_VELOCITY,
  }));
  const placementId = placementAt(song, trackId, start)?.id ?? null;
  return {
    commands: [{ type: "addNotes", trackId, notes }],
    added: notes.map(({ id }) => ({ noteId: id, placementId })),
  };
}

/**
 * Give the rhythm for a chord that comes to a bar: that of its present chord, or of the nearest
 * one before, so that the user draws a pattern only once. Undefined if there is none.
 */
export function rhythmForBar(song: Song, trackId: string, bar: number): ChordHit[] | undefined {
  return chordsOfTrack(song, trackId).findLast((chord) => chord.bar <= bar)?.rhythm;
}

/** Find the chord of a bar, or the nearest one before it, or else the first one after it. */
function chordNear(song: Song, trackId: string, bar: number) {
  const chords = chordsOfTrack(song, trackId);
  return chords.findLast((chord) => chord.bar <= bar) ?? chords[0];
}

/** Give the mean pitch of the notes in a bar, or of all notes, or else a usual pitch. */
function middlePitch(song: Song, trackId: string, bar: number): number {
  const ticks = barTicks(song);
  const all = notesOfTrack(song, trackId);
  const inBar = all.filter(({ start }) => Math.floor(start / ticks) === bar);
  const notes = inBar.length > 0 ? inBar : all;
  if (notes.length === 0) return examplePitch(song, trackId);
  return notes.reduce((sum, { pitch }) => sum + pitch, 0) / notes.length;
}

/** Give the root in the octave of a pitch, counted from C. */
function rootAbove(root: number, pitch: number, top: number): number {
  return inPitches(pitch - (pitch % 12) + root, top);
}

/** Give the pitch of a root that is nearest to another pitch. */
function pitchNear(root: number, pitch: number, top: number): number {
  const up = (((root - pitch) % 12) + 12) % 12;
  return inPitches(pitch + (up > 6 ? up - 12 : up), top);
}

/** Move a root by octaves until the chord has only MIDI notes. `top` is its highest step. */
function inPitches(root: number, top: number): number {
  let pitch = root;
  while (pitch < 0) pitch += 12;
  while (pitch + top > HIGHEST_PITCH) pitch -= 12;
  return pitch;
}
