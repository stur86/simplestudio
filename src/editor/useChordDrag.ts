// The drag of a chord from the list of chords to a track.

import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, RefObject } from "react";
import { chordName } from "../music/chords.ts";
import type { KeyChord } from "../music/chords.ts";
import type { Session } from "../session/session.ts";
import { barTicks } from "../song/query.ts";
import { chordDropAt, chordDropCommands } from "./chordDrop.ts";
import type { ChordDrop, ChordPlace } from "./chordDrop.ts";
import { fractionToTick } from "./geometry.ts";
import { pointAt } from "./rollPoint.ts";
import { DRAG_PIXELS, scrollAtEdge } from "./useTrackDrag.ts";

/** A drag of a chord. */
export interface ChordDrag {
  /** The short name of the chord. */
  name: string;
  /** Pixels of the window. */
  x: number;
  y: number;
  /** What a release does now. The same object while it stays the same; null for nothing. */
  drop: ChordDrop | null;
}

/** Called for a press on a chord, which can begin a drag. */
export type ChordGrip = (event: ReactPointerEvent, chord: KeyChord) => void;

/** The press that can become a drag. */
interface Press {
  pointerId: number;
  chord: KeyChord;
  x: number;
  y: number;
  drag: ChordDrag | null;
}

/**
 * Let the user drag chords to the tracks. The song changes only at the release, in one undo step.
 * Escape cancels the drag.
 *
 * @param list - The element with the rows of the tracks.
 * @param newTrack - The place that makes a chord track. It is there only during a drag.
 * @param onDone - Called after a chord went into the song.
 */
export function useChordDrag(
  session: Session,
  list: RefObject<HTMLElement | null>,
  newTrack: RefObject<HTMLElement | null>,
  onDone: () => void,
): { drag: ChordDrag | null; grip: ChordGrip } {
  // The ref holds the truth, because two events can come before the next render.
  const press = useRef<Press | null>(null);
  const [drag, setDrag] = useState<ChordDrag | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  const grip = useCallback((event: ReactPointerEvent, { root, chord }: KeyChord) => {
    if (event.button !== 0 || press.current) return;
    const { pointerId, clientX: x, clientY: y } = event;
    press.current = { pointerId, chord: { root, chord }, x, y, drag: null };
  }, []);

  useEffect(() => {
    /** Forget the drag. */
    function end(): void {
      press.current = null;
      setDrag(null);
    }

    /** Show what a release would do. */
    function handleMove(event: PointerEvent): void {
      const current = press.current;
      if (current?.pointerId !== event.pointerId || !list.current) return;
      const { clientX: x, clientY: y } = event;
      if (!current.drag && Math.hypot(x - current.x, y - current.y) < DRAG_PIXELS) return;
      scrollAtEdge(list.current, y);
      const song = session.getSong();
      const place = placeAt(session, list.current, newTrack.current, event);
      const drop = place && chordDropAt(song, current.chord, place, session.getState().grid);
      const last = current.drag?.drop ?? null;
      const isSame = JSON.stringify(drop) === JSON.stringify(last);
      current.drag = { name: chordName(current.chord), x, y, drop: isSame ? last : drop };
      setDrag(current.drag);
    }

    /** Put the chord in the song. */
    function handleUp(event: PointerEvent): void {
      const current = press.current;
      if (current?.pointerId !== event.pointerId) return;
      end();
      if (!current.drag?.drop) return;
      if (dropChord(session, current.drag.drop, current.drag.name)) done.current();
    }

    /** Stop when the browser takes this pointer. */
    function handleCancel(event: PointerEvent): void {
      if (press.current?.pointerId === event.pointerId) end();
    }

    /** Cancel with Escape. */
    function handleKey(event: KeyboardEvent): void {
      if (event.key !== "Escape" || !press.current?.drag) return;
      // The list of chords must stay.
      event.preventDefault();
      end();
    }

    // On `window`, because the pointer leaves the list of chords.
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      window.removeEventListener("keydown", handleKey);
    };
  }, [session, list, newTrack]);

  return { drag, grip };
}

/** Change the song, and tell the user what is new. False if the song refuses it. */
function dropChord(session: Session, drop: ChordDrop, name: string): boolean {
  const { commands, added } = chordDropCommands(session.getSong(), drop, session.newId);
  if (commands.length === 0) {
    session.tell(`The notes of ${name} are already there.`);
    return true;
  }
  if (!session.send(commands)) return false;
  if (drop.kind === "notes") {
    // An open track, because the user can now change the selected notes.
    session.openTrack(drop.trackId);
    session.selectNotes(added);
    session.tell(`Added the notes of ${name}`);
  } else {
    session.tell(`${name} is now the chord of bar ${drop.bar + 1}`);
  }
  return true;
}

/** Tell if a pointer is in a box. */
function isIn({ left, right, top, bottom }: DOMRect, { clientX: x, clientY: y }: PointerEvent): boolean {
  return x >= left && x < right && y >= top && y < bottom;
}

/** Find the track, the tick and the pitch under a pointer. Null outside the music. */
function placeAt(
  session: Session,
  list: HTMLElement,
  newTrack: HTMLElement | null,
  event: PointerEvent,
): ChordPlace | null {
  const { range } = session.getState();
  const ticks = barTicks(session.getSong());
  // The lanes of all tracks have the same left and right edge, and so have the bars.
  const lane = list.querySelector(".ss-section-lane")?.getBoundingClientRect();
  if (!lane || lane.width <= 0 || event.clientX < lane.left || event.clientX >= lane.right) return null;
  const tick = fractionToTick((event.clientX - lane.left) / lane.width, range, ticks);
  if (newTrack && isIn(newTrack.getBoundingClientRect(), event)) return { trackId: null, tick, pitch: null };
  if (!isIn(list.getBoundingClientRect(), event)) return null;

  const row = [...list.querySelectorAll<HTMLElement>("[data-track-row]")].find((candidate) =>
    isIn(candidate.getBoundingClientRect(), event),
  );
  const trackId = row?.dataset.trackRow;
  if (!row || trackId === undefined) return null;
  // Only an open note track has this. A chord track has a roll too, but only for its rhythm.
  const surface = row.querySelector<HTMLElement>("[data-low-pitch]");
  if (!surface) return { trackId, tick, pitch: null };
  const pitches = { low: Number(surface.dataset.lowPitch), high: Number(surface.dataset.highPitch) };
  return { trackId, tick, pitch: pointAt(surface, event, { range, barTicks: ticks, pitches }).pitch };
}
