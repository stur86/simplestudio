// The choice of instruments from another song file.

import { useState } from "react";
import type { JSX } from "react";
import { getPreset } from "../instruments/catalogue.ts";
import type { Instrument } from "../instruments/model.ts";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `ImportDialog`. */
export interface ImportDialogProps {
  /** The instruments of the file. At least one. */
  instruments: readonly Instrument[];
  /** Called with the chosen ones, unchanged. The parent then removes the dialog. */
  onImport: (chosen: Instrument[]) => void;
  onClose: () => void;
}

/** A checkbox with the name of an instrument and of its preset. */
function InstrumentCheckbox(props: {
  instrument: Instrument;
  checked: boolean;
  onToggle: () => void;
}): JSX.Element {
  const { instrument, checked, onToggle } = props;
  return (
    <label className="ss-import-dialog-instrument">
      <input
        type="checkbox"
        className="ss-import-dialog-checkbox"
        checked={checked}
        onChange={onToggle}
      />
      {`${instrument.name} (${getPreset(instrument.presetId).name})`}
    </label>
  );
}

/** Let the user choose which instruments to add to the song. */
export function ImportDialog(props: ImportDialogProps): JSX.Element {
  const { instruments, onImport, onClose } = props;
  // The ones that are off, because all are on at first.
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<string>>(new Set());
  const chosen = instruments.filter(({ id }) => !excludedIds.has(id));

  /** Change one checkbox. */
  function toggle(id: string): void {
    setExcludedIds((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  return (
    <Dialog title="Import instruments" onClose={onClose}>
      <div className="ss-import-dialog-list">
        {instruments.map((instrument) => (
          <InstrumentCheckbox
            key={instrument.id}
            instrument={instrument}
            checked={!excludedIds.has(instrument.id)}
            onToggle={() => toggle(instrument.id)}
          />
        ))}
      </div>
      <div className="ss-dialog-buttons">
        <button
          type="button"
          className="ss-button"
          disabled={chosen.length === 0}
          onClick={() => onImport(chosen)}
        >
          Import
        </button>
        <button type="button" className="ss-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
