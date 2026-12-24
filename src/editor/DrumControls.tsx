// The list of drums of an open drum track: the instrument and the note of each row.

import type { ChangeEvent, JSX } from "react";
import { getPreset } from "../instruments/catalogue.ts";
import type { Instrument } from "../instruments/model.ts";
import { noteName } from "../music/notes.ts";
import type { InstrumentTarget } from "../session/actions.ts";
import type { SongCommand } from "../song/commands.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { DrumRow, DrumTrack, Song } from "../song/model.ts";
import { instrumentOf } from "../song/query.ts";
import { InstrumentSelect } from "./InstrumentSelect.tsx";

/** The notes to choose from, C1 to C7. A file can have others. */
const NOTES = Array.from({ length: 73 }, (_, index) => 24 + index);

/** Properties of `DrumControls`. */
export interface DrumControlsProps {
  song: Song;
  track: DrumTrack;
  onCommand: (command: SongCommand) => void;
  onEditInstrument: (instrumentId: string) => void;
  onNewInstrument: (target: InstrumentTarget) => void;
}

/** Let the user change, add and remove the drums. The order is that of the roll. */
export function DrumControls(props: DrumControlsProps): JSX.Element {
  const { track } = props;
  return (
    <div className="ss-drum-controls" role="group" aria-label="Drums">
      {track.rows
        .map((row, index) => <DrumRowControls key={index} {...props} row={row} index={index} />)
        .reverse()}
      <AddDrum {...props} />
    </div>
  );
}

/** Give the row for an instrument, with the note that suits it. */
function rowWith({ id, presetId }: Instrument): DrumRow {
  return { instrumentId: id, pitch: getPreset(presetId).auditionPitch };
}

/** Show the instrument, the note and the remove button of one row. */
function DrumRowControls(props: DrumControlsProps & { row: DrumRow; index: number }): JSX.Element {
  const { song, track, row, index, onCommand, onEditInstrument, onNewInstrument } = props;
  const { id: trackId, rows } = track;
  const { name } = instrumentOf(song, row);
  const notes = NOTES.includes(row.pitch) ? NOTES : [row.pitch, ...NOTES];

  return (
    <div className="ss-drum-controls-row">
      <InstrumentSelect
        song={song}
        className="ss-drum-controls-instrument"
        label={`Instrument of row ${index + 1}`}
        value={row.instrumentId}
        onChoose={(chosen) =>
          onCommand({ type: "setDrumRow", trackId, row: index, ...rowWith(chosen) })
        }
        onEdit={() => onEditInstrument(row.instrumentId)}
        onNew={() => onNewInstrument({ kind: "drum-row", trackId, row: index })}
      />
      <select
        className="ss-drum-controls-note"
        aria-label={`Note of ${name}`}
        title="The note that this drum plays"
        value={row.pitch}
        onChange={(event) =>
          onCommand({ type: "setDrumRow", trackId, row: index, pitch: Number(event.currentTarget.value) })
        }
      >
        {notes.map((pitch) => (
          <option key={pitch} value={pitch}>
            {noteName(pitch)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="ss-drum-controls-remove"
        aria-label={`Remove ${name}`}
        title={`Remove ${name} and its notes`}
        disabled={rows.length <= SONG_LIMITS.drumRows.min}
        onClick={() => onCommand({ type: "removeDrumRow", trackId, row: index })}
      >
        ×
      </button>
    </div>
  );
}

/** Show the list that adds a drum at the top. */
function AddDrum({ song, track, onCommand, onNewInstrument }: DrumControlsProps): JSX.Element {
  const { id: trackId } = track;

  /** Add the chosen instrument. React then shows the first entry again. */
  function handleChange(event: ChangeEvent<HTMLSelectElement>): void {
    // The first entry is only the name of the list.
    const chosen = song.instruments[event.currentTarget.selectedIndex - 1];
    if (chosen) onCommand({ type: "addDrumRow", trackId, row: rowWith(chosen) });
    else onNewInstrument({ kind: "drum-row", trackId, row: null });
  }

  return (
    <select
      className="ss-drum-controls-add"
      aria-label="Add a drum"
      value=""
      disabled={track.rows.length >= SONG_LIMITS.drumRows.max}
      onChange={handleChange}
    >
      <option value="" disabled hidden>
        Add a drum...
      </option>
      {song.instruments.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
      <option value="new-instrument">New instrument...</option>
    </select>
  );
}
