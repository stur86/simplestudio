// The scale that the roll of a track shows: its root and its type.

import type { ChangeEvent, JSX } from "react";
import { NOTE_NAMES } from "../music/notes.ts";
import { findScaleType, SCALE_GROUPS } from "../music/scales.ts";
import type { SongCommand } from "../song/commands.ts";
import type { MelodyTrack } from "../song/model.ts";

/** Properties of `ScaleControls`. */
export interface ScaleControlsProps {
  track: MelodyTrack;
  onCommand: (command: SongCommand) => void;
}

/** Let the user choose the scale to highlight. */
export function ScaleControls({ track, onCommand }: ScaleControlsProps): JSX.Element {
  const { id: trackId, scale } = track;

  /** Show another type of scale with the same root, or none. */
  function handleType(event: ChangeEvent<HTMLSelectElement>): void {
    const type = event.currentTarget.value;
    const next = type === "" ? null : { root: scale?.root ?? 0, type };
    onCommand({ type: "setScale", trackId, scale: next });
  }

  /** Show the same type of scale on another root. */
  function handleRoot(event: ChangeEvent<HTMLSelectElement>): void {
    const root = Number(event.currentTarget.value);
    if (scale) onCommand({ type: "setScale", trackId, scale: { ...scale, root } });
  }

  return (
    <div className="ss-scale-controls">
      <select
        className="ss-scale-controls-root"
        aria-label="Root of the scale"
        value={scale?.root ?? 0}
        disabled={!scale}
        onChange={handleRoot}
      >
        {NOTE_NAMES.map((name, root) => (
          <option key={root} value={root}>
            {name}
          </option>
        ))}
      </select>
      <select
        className="ss-scale-controls-type"
        aria-label="Scale"
        // The name can be too long for the field.
        title={findScaleType(scale?.type)?.name ?? "The scale to highlight"}
        value={scale?.type ?? ""}
        onChange={handleType}
      >
        <option value="">No scale</option>
        {SCALE_GROUPS.map(({ name, scales }) => (
          <optgroup key={name} label={name}>
            {scales.map(({ id, name: scaleName }) => (
              <option key={id} value={id}>
                {scaleName}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
