// The small piano roll of the harmony navigator: two octaves that show the notes of the scale and
// the chord, and a melody that the user draws.

import { useRef, useState } from "react";
import type { JSX, KeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { cssVariables } from "../editor/trackView.ts";
import { MELODY_STEPS, noteAt, withNote } from "../music/melody.ts";
import type { MelodyNote } from "../music/melody.ts";
import { noteName } from "../music/notes.ts";

/** The lowest pitch: C4. */
const LOWEST = 60;
/** The highest pitch: C6. */
const HIGHEST = 84;
/** The pitches, from the top row down. */
const PITCHES = Array.from({ length: HIGHEST - LOWEST + 1 }, (_, row) => HIGHEST - row);
/** The black keys, 0..11 above C. */
const BLACK = [1, 3, 6, 8, 10];

/** The steps that the arrow keys move the cursor. */
const CURSOR_MOVES: Readonly<Record<string, { step: number; pitch: number }>> = {
  ArrowLeft: { step: -1, pitch: 0 },
  ArrowRight: { step: 1, pitch: 0 },
  ArrowUp: { step: 0, pitch: 1 },
  ArrowDown: { step: 0, pitch: -1 },
};

/** A cell of the roll. */
interface Cell {
  step: number;
  pitch: number;
}

/** Properties of `HarmonyRoll`. */
export interface HarmonyRollProps {
  /** The notes of the scale, 0..11 above C, with the root first. Empty for none. */
  scale: readonly number[];
  /** The notes of the chord in the same form. */
  chord: readonly number[];
  melody: readonly MelodyNote[];
  onMelody: (melody: readonly MelodyNote[]) => void;
  /** Play a pitch. */
  onHear: (pitch: number) => void;
  /** Tells the pitch under the pointer; null outside the roll. */
  onPoint: (pitch: number | null) => void;
}

/** Give the place of steps on a row, as CSS variables. */
function boxStyle(pitch: number, start: number, length: number) {
  return cssVariables({
    "--ss-x": `${(start / MELODY_STEPS) * 100}%`,
    "--ss-w": `${(length / MELODY_STEPS) * 100}%`,
    "--ss-y": `${((HIGHEST - pitch) / PITCHES.length) * 100}%`,
  });
}

/** Keep a number in a range. */
function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Show the notes, and let the user draw a melody with the pointer or the keys. */
export function HarmonyRoll(props: HarmonyRollProps): JSX.Element {
  const { scale, chord, melody, onMelody, onHear, onPoint } = props;
  const surfaceRef = useRef<HTMLDivElement>(null);
  /** The note that the user draws, and the melody before it. */
  const drawing = useRef<{ pointerId: number; cell: Cell; length: number; before: readonly MelodyNote[] } | null>(null);
  const [cursor, setCursor] = useState<Cell>({ step: 0, pitch: 72 });

  /** Find the cell of a pointer; the nearest one if it is outside. */
  function cellAt({ clientX, clientY }: ReactPointerEvent): Cell {
    const { left, top, width, height } = surfaceRef.current!.getBoundingClientRect();
    const step = Math.floor(((clientX - left) / width) * MELODY_STEPS);
    const row = Math.floor(((clientY - top) / height) * PITCHES.length);
    return { step: clamp(step, 0, MELODY_STEPS - 1), pitch: HIGHEST - clamp(row, 0, PITCHES.length - 1) };
  }

  /** Delete the note in a cell, or add one. Tell if it was added. */
  function toggle({ step, pitch }: Cell): boolean {
    const present = noteAt(melody, step);
    if (present?.pitch === pitch) {
      onMelody(melody.filter((note) => note !== present));
      return false;
    }
    onMelody(withNote(melody, { pitch, start: step, length: 1 }));
    onHear(pitch);
    return true;
  }

  /** Begin a note, or delete one. */
  function handleDown(event: ReactPointerEvent): void {
    if (event.button !== 0 || drawing.current) return;
    const cell = cellAt(event);
    setCursor(cell);
    if (!toggle(cell)) return;
    drawing.current = { pointerId: event.pointerId, cell, length: 1, before: melody };
    // The pointer can leave the roll while it draws.
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  /** Make the new note as long as the pointer shows. */
  function handleMove(event: ReactPointerEvent): void {
    const { step, pitch } = cellAt(event);
    const held = drawing.current;
    onPoint(held ? held.cell.pitch : pitch);
    if (held?.pointerId !== event.pointerId) return;
    const length = Math.max(1, step - held.cell.step + 1);
    if (length === held.length) return;
    held.length = length;
    onMelody(withNote(held.before, { pitch: held.cell.pitch, start: held.cell.step, length }));
  }

  /** Move the cursor, or change the note at it. */
  function handleKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const move = CURSOR_MOVES[event.key];
    if (!move && event.key !== "Enter") return;
    event.preventDefault();
    if (!move) {
      toggle(cursor);
      return;
    }
    const step = clamp(cursor.step + move.step, 0, MELODY_STEPS - 1);
    const pitch = clamp(cursor.pitch + move.pitch, LOWEST, HIGHEST);
    setCursor({ step, pitch });
  }

  const melodyText = melody.length === 0 ? "empty" : melody.map(({ pitch }) => noteName(pitch)).join(" ");
  return (
    <div className="ss-harmony-roll" onPointerLeave={() => onPoint(null)}>
      <div className="ss-harmony-keys">
        {PITCHES.map((pitch) => (
          <button
            key={pitch}
            type="button"
            // The keys only play. The roll beside them has the cursor for the keyboard.
            tabIndex={-1}
            className={BLACK.includes(pitch % 12) ? "ss-harmony-key is-black" : "ss-harmony-key"}
            aria-label={`Play ${noteName(pitch)}`}
            onPointerEnter={() => onPoint(pitch)}
            onClick={() => onHear(pitch)}
          >
            {pitch % 12 === 0 && <span>{noteName(pitch)}</span>}
            {scale.includes(pitch % 12) && <i className="is-scale" />}
            {chord.includes(pitch % 12) && <i className="is-chord" />}
          </button>
        ))}
      </div>
      <div
        ref={surfaceRef}
        className="ss-harmony-surface"
        role="application"
        aria-label={`Melody: ${melodyText}. Cursor: ${noteName(cursor.pitch)}, step ${cursor.step + 1}`}
        aria-description="Arrow keys move the cursor. Enter adds or deletes a note."
        tabIndex={0}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={() => (drawing.current = null)}
        onPointerCancel={() => (drawing.current = null)}
        onKeyDown={handleKey}
      >
        {PITCHES.map((pitch) => {
          const note = pitch % 12;
          const classes = ["ss-harmony-row"];
          if (BLACK.includes(note)) classes.push("is-black");
          if (scale.includes(note)) classes.push("is-scale");
          if (scale[0] === note) classes.push("is-root");
          if (chord.includes(note)) classes.push("is-chord");
          return <div key={pitch} className={classes.join(" ")} />;
        })}
        <div className="ss-harmony-beats" />
        {melody.map(({ pitch, start, length }) => (
          <div key={start} className="ss-harmony-note" style={boxStyle(pitch, start, length)} />
        ))}
        <div className="ss-harmony-cursor" style={boxStyle(cursor.pitch, cursor.step, 1)} />
      </div>
    </div>
  );
}
