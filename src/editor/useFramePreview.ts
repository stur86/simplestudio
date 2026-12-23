// The frame of a section that is not placed yet, and where frames are in the song.

import { useCallback, useMemo, useState } from "react";
import type { Song } from "../song/model.ts";
import { checkPlacement } from "../song/query.ts";
import type { SongStore } from "../song/store.ts";
import type { BarRange } from "./geometry.ts";
import type { FramePreview } from "./PianoRoll.tsx";

/** The frame that an open form would make, and what it would replace. */
export interface ShownPreview {
  preview: FramePreview | null;
  /** Keys of the notes that the frame would replace. Undefined if there are none. */
  markedNoteKeys: ReadonlySet<string> | undefined;
  /** Keeps its identity while the length of the song does not change. */
  showPreview: (preview: FramePreview | null) => void;
}

/** Keep the frame that is not placed yet, and make its bars visible. */
export function useFramePreview(
  store: SongStore,
  song: Song,
  reveal: (bars: BarRange) => void,
): ShownPreview {
  const [preview, setPreview] = useState<FramePreview | null>(null);
  const markedNoteKeys = useMemo(() => coveredNoteKeys(song, preview), [song, preview]);

  const showPreview = useCallback(
    (next: FramePreview | null) => {
      setPreview(next);
      const bars = next && barsOfSection(store.getSong(), next.sectionId, next.bar);
      if (bars) reveal(bars);
    },
    [store, reveal],
  );
  return { preview, markedNoteKeys, showPreview };
}

/** Give the bars of a placement; null if it does not exist. */
export function barsOfPlacement(song: Song, placementId: string): BarRange | null {
  const placement = song.placements.find(({ id }) => id === placementId);
  return placement ? barsOfSection(song, placement.sectionId, placement.bar) : null;
}

/** Give the bars of a section if it starts at `bar`; null if there is no such section. */
function barsOfSection(song: Song, sectionId: string, bar: number): BarRange | null {
  const section = song.sections.find(({ id }) => id === sectionId);
  return section ? { from: bar, to: bar + section.bars } : null;
}

/** List the notes that a frame would replace. Undefined if there are none. */
function coveredNoteKeys(song: Song, preview: FramePreview | null): Set<string> | undefined {
  // An undo can remove the section while its form is still open.
  if (!preview || !barsOfSection(song, preview.sectionId, preview.bar)) return undefined;
  const { sectionId, bar, ignorePlacementId } = preview;
  const { covered } = checkPlacement(song, sectionId, bar, ignorePlacementId);
  return covered.length > 0 ? new Set(covered.map(({ key }) => key)) : undefined;
}
