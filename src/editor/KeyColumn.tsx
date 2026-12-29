// The piano keys at the left of a roll.

import { memo } from "react";
import type { JSX } from "react";
import { noteName } from "../music/notes.ts";
import type { PitchWindow } from "./trackView.ts";

/** Semitones above C that are black keys. */
const BLACK_KEY_STEPS: ReadonlySet<number> = new Set([1, 3, 6, 8, 10]);

/** Properties of `KeyColumn`. */
export interface KeyColumnProps extends PitchWindow {
  onPress: (pitch: number) => void;
  /** The keys that show their names. Without it, all white keys do. */
  named?: ReadonlySet<number>;
}

/**
 * Show one key for each row, the highest at the top. Usually the white keys show their names;
 * the style sheet makes the C keys strong, as a landmark.
 */
export const KeyColumn = memo(function KeyColumn(props: KeyColumnProps): JSX.Element {
  const { low, high, onPress, named } = props;
  const pitches = Array.from({ length: high - low + 1 }, (_, row) => high - row);

  return (
    <div className="ss-roll-keys">
      {pitches.map((pitch) => (
        <button
          key={pitch}
          type="button"
          className={keyClassName(pitch)}
          // The keys are not tab stops: there are too many of them.
          tabIndex={-1}
          aria-label={noteName(pitch)}
          // A key without its name can still tell it.
          title={named && noteName(pitch)}
          onPointerDown={(event) => {
            if (event.button === 0) onPress(pitch);
          }}
        >
          {(named ? named.has(pitch) : !isBlackKey(pitch)) && <span className="ss-roll-key-name">{noteName(pitch)}</span>}
        </button>
      ))}
    </div>
  );
});

/** Properties of `DrumColumn`. */
export interface DrumColumnProps {
  /** The names of the drums, from the lowest row up. */
  names: readonly string[];
  /** Called with the index of a row. */
  onPress: (row: number) => void;
}

/** Show the name of each drum in place of the keys. A press plays it. */
export function DrumColumn({ names, onPress }: DrumColumnProps): JSX.Element {
  return (
    <div className="ss-roll-keys">
      {names
        .map((name, row) => (
          <button
            key={row}
            type="button"
            className="ss-roll-key is-drum"
            tabIndex={-1}
            title={name}
            onPointerDown={(event) => {
              if (event.button === 0) onPress(row);
            }}
          >
            {name}
          </button>
        ))
        .reverse()}
    </div>
  );
}

/** Tell if a pitch is a black key. */
function isBlackKey(pitch: number): boolean {
  return BLACK_KEY_STEPS.has(pitch % 12);
}

/** Give the CSS classes of one key. */
function keyClassName(pitch: number): string {
  if (isBlackKey(pitch)) return "ss-roll-key is-black";
  return pitch % 12 === 0 ? "ss-roll-key is-c" : "ss-roll-key";
}
