// The instruments of the song: a list, and the editor for the selected one.

import type { JSX } from "react";
import { InstrumentApplet } from "../applets/InstrumentApplet.tsx";
import { instrumentColor } from "../editor/colors.ts";
import { cssVariables } from "../editor/trackView.ts";
import { getPreset } from "../instruments/catalogue.ts";
import type { Instrument } from "../instruments/model.ts";
import type { Session } from "../session/session.ts";
import { useSession } from "../session/useSession.ts";
import { uniqueName } from "../song/instrumentNames.ts";
import { SONG_LIMITS } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { instrumentIdsOf } from "../song/query.ts";
import { CommitField } from "../ui/CommitField.tsx";

/** Properties of `InstrumentsTab`. */
export interface InstrumentsTabProps {
  session: Session;
  /** Make a new instrument. */
  onNew: () => void;
  /** Let the user choose another base sound for an instrument. */
  onChangeSound: (instrumentId: string) => void;
}

/** Let the user manage and shape the instruments of the song. */
export function InstrumentsTab(props: InstrumentsTabProps): JSX.Element {
  const { session, onNew, onChangeSound } = props;
  const { song, state } = useSession(session);
  const selected = song.instruments.find(({ id }) => id === state.instrumentId);

  return (
    <div className="ss-instruments">
      <div className="ss-instruments-side">
        <ListActions session={session} song={song} selected={selected} onNew={onNew} />
        {song.instruments.length === 0 ? (
          <p className="ss-instruments-empty">This song has no instruments yet.</p>
        ) : (
          <InstrumentList song={song} selected={selected} onSelect={session.selectInstrument} />
        )}
      </div>
      {selected && (
        <InstrumentEditor
          // A new editor for each instrument, so that no text or held note goes to the next.
          key={selected.id}
          instrument={selected}
          onChange={(instrument) => session.send({ type: "updateInstrument", instrument })}
          onChangeSound={() => onChangeSound(selected.id)}
        />
      )}
    </div>
  );
}

/** Properties of `ListActions`. */
interface ListActionsProps {
  session: Session;
  song: Song;
  selected: Instrument | undefined;
  onNew: () => void;
}

/** Show the buttons that add and delete instruments. */
function ListActions({ session, song, selected, onNew }: ListActionsProps): JSX.Element {
  const isFull = song.instruments.length >= SONG_LIMITS.instruments.max;
  const isUsed = selected !== undefined && countTracks(song, selected) > 0;

  /** Add a copy of the selected instrument and select it. */
  function duplicate(): void {
    if (!selected) return;
    const id = session.newId();
    const name = uniqueName(
      selected.name,
      song.instruments.map((instrument) => instrument.name),
    );
    const isAdded = session.send({ type: "addInstrument", instrument: { ...selected, id, name } });
    if (isAdded) session.selectInstrument(id);
  }

  /** Delete the selected instrument. */
  function remove(): void {
    if (selected) session.send({ type: "removeInstrument", instrumentId: selected.id });
  }

  return (
    <div className="ss-instruments-actions">
      <button type="button" className="ss-button" onClick={onNew}>
        New
      </button>
      <button type="button" className="ss-button" disabled={!selected || isFull} onClick={duplicate}>
        Duplicate
      </button>
      <button
        type="button"
        className="ss-button"
        disabled={!selected || isUsed}
        title={isUsed ? "A track uses this instrument" : undefined}
        onClick={remove}
      >
        Delete
      </button>
    </div>
  );
}

/** Properties of `InstrumentList`. */
interface InstrumentListProps {
  song: Song;
  selected: Instrument | undefined;
  onSelect: (instrumentId: string) => void;
}

/** Show a button for each instrument, in the order of the song. */
function InstrumentList({ song, selected, onSelect }: InstrumentListProps): JSX.Element {
  return (
    <ul className="ss-instruments-list" aria-label="Instruments">
      {song.instruments.map((instrument) => (
        <li key={instrument.id} className="ss-instruments-item">
          <button
            type="button"
            className="ss-instruments-button"
            aria-pressed={instrument === selected}
            style={cssVariables({ "--ss-category": instrumentColor(instrument) })}
            onClick={() => onSelect(instrument.id)}
          >
            {/* The spaces keep the words apart in the name that a screen reader says. */}
            <span className="ss-instruments-name">{instrument.name}</span>{" "}
            <span className="ss-instruments-preset">{getPreset(instrument.presetId).name}</span>{" "}
            <span className="ss-instruments-use">{usageText(countTracks(song, instrument))}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Properties of `InstrumentEditor`. */
interface InstrumentEditorProps {
  instrument: Instrument;
  onChange: (next: Instrument) => void;
  onChangeSound: () => void;
}

/** Let the user name, shape and play one instrument. */
function InstrumentEditor(props: InstrumentEditorProps): JSX.Element {
  const { instrument, onChange, onChangeSound } = props;

  /** Give the instrument the typed name, if there is one. */
  function rename(text: string): void {
    const name = text.trim();
    if (name !== "" && name !== instrument.name) onChange({ ...instrument, name });
  }

  return (
    <div className="ss-instruments-editor">
      <div className="ss-instruments-identity">
        <CommitField label="Name" value={instrument.name} onCommit={rename} />
        <span className="ss-instruments-sound">
          {`Base sound: ${getPreset(instrument.presetId).name}`}
        </span>
        <button type="button" className="ss-button" onClick={onChangeSound}>
          Change...
        </button>
      </div>
      <InstrumentApplet instrument={instrument} showPicker={false} onChange={onChange} />
    </div>
  );
}

/** Count the tracks that use an instrument. */
function countTracks(song: Song, { id }: Instrument): number {
  return song.tracks.filter((track) => instrumentIdsOf(track).includes(id)).length;
}

/** Tell how many tracks use an instrument. */
function usageText(count: number): string {
  if (count === 0) return "not used";
  return count === 1 ? "used by 1 track" : `used by ${count} tracks`;
}
