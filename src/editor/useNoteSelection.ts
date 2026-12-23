// The selected notes of the active track, kept correct while the song changes.

import { useCallback, useMemo, useState } from "react";
import type { Song } from "../song/model.ts";
import type { NoteRef } from "./edits.ts";
import { currentRefs } from "./rollSelection.ts";

/** A selection and the track that it belongs to. */
interface TrackSelection {
  trackId: string | null;
  refs: readonly NoteRef[];
}

/** One list for all empty selections, so that they do not cause renders. */
const NO_REFS: readonly NoteRef[] = [];

/**
 * Keep the selection. A new track clears it. Notes that no longer exist leave it, and
 * notes that moved into or out of a section stay in it with their new place.
 *
 * @returns The selection and the function that replaces it.
 */
export function useNoteSelection(
  song: Song,
  trackId: string | null,
): [selection: readonly NoteRef[], select: (refs: NoteRef[]) => void] {
  const [stored, setStored] = useState<TrackSelection>({ trackId, refs: NO_REFS });
  const refs = useMemo(
    () => (stored.trackId === trackId ? existingRefs(song, stored.refs) : NO_REFS),
    [song, stored, trackId],
  );
  // Stored and not only calculated: a dropped note must not come back with a redo.
  if (stored.trackId !== trackId || stored.refs !== refs) setStored({ trackId, refs });

  const select = useCallback((next: NoteRef[]) => setStored({ trackId, refs: next }), [trackId]);
  return [refs, select];
}

/** Correct the refs for a song. The result is the same list if all are correct. */
function existingRefs(song: Song, refs: readonly NoteRef[]): readonly NoteRef[] {
  if (refs.length === 0) return refs;
  const current = currentRefs(song, refs);
  const isSame = current.length === refs.length && current.every((ref, i) => ref === refs[i]);
  return isSame ? refs : current;
}
