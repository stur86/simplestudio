// The piano keys beside the notes of an open chord track, with the names of the notes that sound.

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { JSX, RefObject } from "react";
import type { Song } from "../song/model.ts";
import type { BarRange } from "./geometry.ts";
import { KeyColumn } from "./KeyColumn.tsx";
import { fittedPitches } from "./TrackStrip.tsx";
import { cssVariables, isInRange, notesOfTrack } from "./trackView.ts";

/** Height of a name in pixels. */
const NAME_HEIGHT = 10;

/** Properties of `ChordKeys`. */
export interface ChordKeysProps {
  song: Song;
  trackId: string;
  /** The visible bars. Only their notes have names. */
  range: BarRange;
  onPress: (pitch: number) => void;
}

/** Show the keys in the rows of the `TrackStrip` beside them. Empty while there are no notes. */
export function ChordKeys({ song, trackId, range, onPress }: ChordKeysProps): JSX.Element {
  const boxRef = useRef<HTMLDivElement>(null);
  const height = useHeight(boxRef);
  const notes = useMemo(() => notesOfTrack(song, trackId), [song, trackId]);
  const { low, high } = useMemo(() => fittedPitches(notes), [notes]);
  const rows = high - low + 1;
  const named = useMemo(() => {
    const visible = notes.filter(({ start, length }) => isInRange(start, length, range, song));
    // Before the first layout, no name is too near to another one.
    const rowHeight = height === 0 ? NAME_HEIGHT : height / rows;
    return spacedPitches(visible.map(({ pitch }) => pitch), rowHeight);
  }, [notes, range, song, height, rows]);

  return (
    <div ref={boxRef} className="ss-chord-keys" style={cssVariables({ "--ss-row-height": `${100 / rows}%` })}>
      {notes.length > 0 && <KeyColumn low={low} high={high} named={named} onPress={onPress} />}
    </div>
  );
}

/**
 * Choose the pitches that have space for a name. The lowest one always has it, because it is
 * usually the root of a chord.
 *
 * @param rowHeight - In pixels.
 */
export function spacedPitches(pitches: readonly number[], rowHeight: number): ReadonlySet<number> {
  const chosen = new Set<number>();
  let last = -Infinity;
  for (const pitch of [...new Set(pitches)].sort((a, b) => a - b)) {
    if ((pitch - last) * rowHeight < NAME_HEIGHT) continue;
    chosen.add(pitch);
    last = pitch;
  }
  return chosen;
}

/** Give the height of an element in pixels, also after it changes. */
function useHeight(ref: RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setHeight(element.clientHeight);
    const observer = new ResizeObserver(() => setHeight(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}
