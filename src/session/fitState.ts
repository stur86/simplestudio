// Keeps the state of a session correct for its song: a change of the song, or an undo,
// can remove what the user selected. Pure functions only.

import { clampRange } from "../editor/geometry.ts";
import type { BarRange } from "../editor/geometry.ts";
import type { NoteRef } from "../editor/edits.ts";
import { currentRefs } from "../editor/rollSelection.ts";
import { notesOfTrack } from "../editor/trackView.ts";
import { TICKS_PER_BEAT } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { songTicks } from "../song/query.ts";
import type { SessionState } from "./session.ts";

/** Correct all parts of a state that depend on the song. */
export function fitState(state: SessionState, song: Song): SessionState {
  const trackId = idOrFirst(song.tracks, state.trackId);
  const placementExists = song.placements.some(({ id }) => id === state.placementId);
  return {
    ...state,
    range: clampRange(state.range, song.bars),
    trackId,
    instrumentId: idOrFirst(song.instruments, state.instrumentId),
    notes: fitNotes(state.notes, trackId, song),
    placementId: placementExists ? state.placementId : null,
    startTick: Math.max(0, Math.min(state.startTick, songTicks(song) - TICKS_PER_BEAT)),
    loop: fitLoop(state.loop, song),
    selectedBars: fitLoop(state.selectedBars, song),
  };
}

/** Keep the refs to notes of one track, each corrected to a place where the note is. */
export function fitNotes(
  refs: readonly NoteRef[],
  trackId: string | null,
  song: Song,
): readonly NoteRef[] {
  if (refs.length === 0 || trackId === null) return [];
  const idsOnTrack = new Set(notesOfTrack(song, trackId).map(({ noteId }) => noteId));
  return currentRefs(song, refs).filter(({ noteId }) => idsOnTrack.has(noteId));
}

/** Cut a loop, or other bars, to the song. Null if no bar of it is in the song. */
export function fitLoop(loop: BarRange | null, song: Song): BarRange | null {
  if (!loop) return null;
  const from = Math.max(0, loop.from);
  const to = Math.min(song.bars, loop.to);
  return from < to ? { from, to } : null;
}

/**
 * Use the objects of the previous state again where the values are equal, so that a
 * view can compare by identity.
 *
 * @returns The previous state itself if all is equal.
 */
export function keepEqualParts(previous: SessionState, next: SessionState): SessionState {
  if (isEqual(previous, next)) return previous;
  /** Give the previous value of a field if the new one is equal. */
  function keep<K extends keyof SessionState>(key: K): SessionState[K] {
    return isEqual(previous[key], next[key]) ? previous[key] : next[key];
  }
  return {
    ...next,
    range: keep("range"),
    notes: keep("notes"),
    loop: keep("loop"),
    selectedBars: keep("selectedBars"),
    message: keep("message"),
  };
}

/** Give an id if an item has it, else the id of the first item; null without items. */
function idOrFirst(items: readonly { id: string }[], id: string | null): string | null {
  return items.some((item) => item.id === id) ? id : (items[0]?.id ?? null);
}

/** Compare plain data by its content. */
function isEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  const valuesOfB = new Map(Object.entries(b));
  const entriesOfA = Object.entries(a);
  return (
    entriesOfA.length === valuesOfB.size &&
    entriesOfA.every(([key, value]) => valuesOfB.has(key) && isEqual(value, valuesOfB.get(key)))
  );
}
