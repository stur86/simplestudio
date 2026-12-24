// The list from which a track, or a row of a drum track, takes its instrument.

import type { ChangeEvent, JSX } from "react";
import type { Instrument } from "../instruments/model.ts";
import type { Song } from "../song/model.ts";

/** Properties of `InstrumentSelect`. */
export interface InstrumentSelectProps {
  song: Song;
  className: string;
  /** The accessible name. */
  label: string;
  /** The id of the present instrument. */
  value: string;
  onChoose: (instrument: Instrument) => void;
  /** Open the present instrument. */
  onEdit: () => void;
  /** Make a new instrument for this place. */
  onNew: () => void;
}

/** Show the instruments of the song, and the entries that edit and make one. */
export function InstrumentSelect(props: InstrumentSelectProps): JSX.Element {
  const { song, className, label, value, onChoose, onEdit, onNew } = props;
  const { instruments } = song;

  /** Do what the chosen entry says. React then shows the present instrument again. */
  function handleChange(event: ChangeEvent<HTMLSelectElement>): void {
    // The index, because an id from a file can be equal to the value of another entry.
    const index = event.currentTarget.selectedIndex;
    const chosen = instruments[index];
    if (chosen) onChoose(chosen);
    else if (index === instruments.length) onEdit();
    else onNew();
  }

  return (
    <select className={className} aria-label={label} value={value} onChange={handleChange}>
      {instruments.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
      <option value="edit-instrument">Edit instrument...</option>
      <option value="new-instrument">New instrument...</option>
    </select>
  );
}
