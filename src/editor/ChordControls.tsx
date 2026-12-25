// How a chord track plays its chords, and the button that turns it into a usual track.

import type { JSX } from "react";
import type { SongCommand } from "../song/commands.ts";
import type { ChordMode, ChordTrack } from "../song/model.ts";

/** The ways to play the chords, with their names. */
const MODES: readonly { id: ChordMode; name: string }[] = [
  { id: "together", name: "Together" },
  { id: "up", name: "Arpeggio up" },
  { id: "down", name: "Arpeggio down" },
];

/** Properties of `ChordControls`. */
export interface ChordControlsProps {
  track: ChordTrack;
  onCommand: (command: SongCommand) => void;
}

/** Let the user choose how the chords are played. */
export function ChordControls({ track, onCommand }: ChordControlsProps): JSX.Element {
  const { id: trackId, mode } = track;
  return (
    <div className="ss-chord-controls">
      <select
        className="ss-chord-controls-mode"
        aria-label="Way to play the chords"
        title="In an arpeggio, each hit of the rhythm plays the next note of the chord"
        value={mode}
        onChange={(event) => {
          const chosen = MODES[event.currentTarget.selectedIndex];
          if (chosen) onCommand({ type: "setChordMode", trackId, mode: chosen.id });
        }}
      >
        {MODES.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="ss-button"
        title="Make usual notes, which you can change one by one. Only Undo makes them chords again."
        onClick={() => onCommand({ type: "convertChordTrack", trackId })}
      >
        Turn into note track
      </button>
    </div>
  );
}
