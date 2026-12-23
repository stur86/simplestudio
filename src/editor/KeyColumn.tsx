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
}

/** Show one key for each row, the highest at the top. Only the C keys show a name. */
export const KeyColumn = memo(function KeyColumn(props: KeyColumnProps): JSX.Element {
  const { low, high, onPress } = props;
  const pitches = Array.from({ length: high - low + 1 }, (_, row) => high - row);

  return (
    <div className="ss-roll-keys">
      {pitches.map((pitch) => (
        <button
          key={pitch}
          type="button"
          className={BLACK_KEY_STEPS.has(pitch % 12) ? "ss-roll-key is-black" : "ss-roll-key"}
          // The keys are not tab stops: there are too many of them.
          tabIndex={-1}
          aria-label={noteName(pitch)}
          onPointerDown={(event) => {
            if (event.button === 0) onPress(pitch);
          }}
        >
          {pitch % 12 === 0 && <span className="ss-roll-key-name">{noteName(pitch)}</span>}
        </button>
      ))}
    </div>
  );
});
