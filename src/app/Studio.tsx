// The studio view: one instrument without limits, saved to and loaded from files.

import { useRef, useState, type ChangeEvent, type JSX } from "react";
import { InstrumentApplet } from "../applets/InstrumentApplet.tsx";
import { createInstrument, parseInstrument, serialiseInstrument } from "../instruments/instrument.ts";
import { InstrumentError } from "../instruments/model.ts";

/** Let the browser save text as a file. */
function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** Edit, save and load one instrument. */
export function Studio(): JSX.Element {
  const [instrument, setInstrument] = useState(() => createInstrument("main", "electric-piano"));
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function load(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      setInstrument(parseInstrument(await file.text()));
      setError(null);
    } catch (reason) {
      if (!(reason instanceof InstrumentError)) throw reason;
      setError(`This file was not loaded. ${reason.message}`);
    } finally {
      // Otherwise the same file cannot be selected again.
      input.value = "";
    }
  }

  return (
    <>
      <InstrumentApplet instrument={instrument} onChange={setInstrument} />
      <div className="ss-toolbar">
        <button
          type="button"
          className="ss-button"
          onClick={() => downloadText(`${instrument.presetId}.json`, serialiseInstrument(instrument))}
        >
          Save to file
        </button>
        <button type="button" className="ss-button" onClick={() => fileInput.current?.click()}>
          Load from file
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Instrument file"
          hidden
          onChange={load}
        />
        {error && (
          <p className="ss-message is-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  );
}
