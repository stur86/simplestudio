// The list of the chords that contain a note. The user can hear each one, or drag it to a track.

import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef } from "react";
import type { JSX, PointerEvent as ReactPointerEvent } from "react";
import { findChords } from "../music/chordFinder.ts";
import type { FoundChord, FoundGroup } from "../music/chordFinder.ts";
import { chordName } from "../music/chords.ts";
import type { KeyChord } from "../music/chords.ts";
import { NOTE_NAMES } from "../music/notes.ts";
import { findScaleType } from "../music/scales.ts";
import type { Song } from "../song/model.ts";
import { placeInWindow } from "../ui/Menu.tsx";
import { chordRelations } from "./chordFacts.ts";

/** Distance from the click in pixels, so that the clicked note stays visible. */
const BESIDE = 12;

/** The note that the user clicked. */
export interface FoundNote {
  trackId: string;
  /** A MIDI number. */
  pitch: number;
  bar: number;
  /** The place of the click, in pixels of the window. */
  position: { x: number; y: number };
}

/** Properties of `ChordFinder`. */
export interface ChordFinderProps {
  song: Song;
  note: FoundNote;
  /** The list lets the user see what is below it. */
  isDragging: boolean;
  onHear: (pitches: number[]) => void;
  /** Called for a press on a chord, which can begin a drag. */
  onGrip: (event: ReactPointerEvent, chord: KeyChord) => void;
  onClose: () => void;
}

/** Show the chords with a note until the user presses outside or uses Escape. */
export function ChordFinder(props: ChordFinderProps): JSX.Element {
  const { song, note, isDragging, onHear, onGrip, onClose } = props;
  const { trackId, pitch, bar, position } = note;
  const box = useRef<HTMLDivElement>(null);
  const scale = song.tracks.find(({ id }) => id === trackId)?.scale ?? null;
  const groups = useMemo(() => findChords(pitch, scale), [pitch, scale]);
  const name = NOTE_NAMES[pitch % 12]!;

  /** Keep the list in the window, also after it gets larger. */
  function place(): void {
    if (box.current) placeInWindow(box.current, { x: position.x + BESIDE, y: position.y + BESIDE });
  }
  useLayoutEffect(place, [position, groups]);

  const handlePress = useEffectEvent((event: PointerEvent) => {
    if (event.target instanceof Node && box.current?.contains(event.target)) return;
    onClose();
  });
  const handleKey = useEffectEvent((event: KeyboardEvent) => {
    // During a drag, Escape cancels only the drag.
    if (event.key !== "Escape" || event.defaultPrevented || isDragging) return;
    event.preventDefault();
    onClose();
  });
  useEffect(() => {
    const onPress = (event: PointerEvent) => handlePress(event);
    const onKey = (event: KeyboardEvent) => handleKey(event);
    // Capture, because parts of the page can stop their own presses.
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useLayoutEffect(() => {
    const element = box.current;
    const before = document.activeElement;
    element?.focus({ preventScroll: true });
    return () => {
      const hasFocus = element?.contains(document.activeElement);
      if (hasFocus && before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, []);

  /** Play a chord so that it has the clicked note at its own pitch. */
  function hear({ chord, step }: FoundChord): void {
    onHear(chord.steps.map((other) => pitch - step + other).filter((voice) => voice >= 0 && voice <= 127));
  }

  return (
    <div
      ref={box}
      className={isDragging ? "ss-chord-finder is-dragging" : "ss-chord-finder"}
      role="dialog"
      aria-label={`Chords with ${name}`}
      tabIndex={-1}
    >
      <p className="ss-chord-finder-title">
        <strong>Chords with {name}</strong>{" "}
        {scale && `in ${NOTE_NAMES[scale.root]} ${findScaleType(scale.type)?.name.toLowerCase()}`}
      </p>
      {chordRelations(song, trackId, bar, pitch).map((text, index) => (
        <p key={index} className="ss-chord-finder-fact">
          {text}.
        </p>
      ))}
      {!scale && <p className="ss-chord-finder-help">Set a scale on the track to see which chords fit it.</p>}
      {groups.map((group) =>
        group.isExtra ? (
          <details key={group.name} onToggle={place}>
            <summary>{group.name}</summary>
            <Chords group={group} noteName={name} onHear={hear} onGrip={onGrip} />
          </details>
        ) : (
          <section key={group.name}>
            <h3>{group.name}</h3>
            <Chords group={group} noteName={name} onHear={hear} onGrip={onGrip} />
          </section>
        ),
      )}
      <p className="ss-chord-finder-help">Click a chord to hear it. Drag it to a track to use it.</p>
    </div>
  );
}

/** Properties of `Chords`. */
interface ChordsProps {
  group: FoundGroup;
  noteName: string;
  onHear: (chord: FoundChord) => void;
  onGrip: ChordFinderProps["onGrip"];
}

/** Show the chords of one group. */
function Chords({ group, noteName, onHear, onGrip }: ChordsProps): JSX.Element {
  return (
    <div className="ss-chord-finder-chords">
      {group.chords.map((found) => {
        const name = chordName(found);
        return (
          <button
            key={`${name}/${found.step}`}
            type="button"
            className="ss-chord-finder-chord"
            aria-label={`${name}: ${noteName} is the ${found.role}`}
            onPointerDown={(event) => onGrip(event, found)}
            onClick={() => onHear(found)}
          >
            <strong>{name}</strong> <small>{found.role}</small>
          </button>
        );
      })}
    </div>
  );
}
