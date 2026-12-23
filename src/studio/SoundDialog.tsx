// The choice of a base sound from all presets.

import { useState } from "react";
import type { JSX, MouseEvent } from "react";
import { audition } from "../applets/audition.ts";
import { useEngine } from "../applets/EngineContext.tsx";
import { InstrumentPicker } from "../applets/InstrumentPicker.tsx";
import { createInstrument } from "../instruments/instrument.ts";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `SoundDialog`. */
export interface SoundDialogProps {
  title: string;
  /** The preset that is marked first; null for none. */
  presetId: string | null;
  /** Called with the chosen preset. The parent then removes the dialog. */
  onUse: (presetId: string) => void;
  onClose: () => void;
}

/** Id of the instrument that only plays the example. It never goes into a song. */
const EXAMPLE_ID = "sound-dialog-example";

/** Finds the button of a preset in the picker, which also has other buttons. */
const PRESET_BUTTON = ".ss-picker-preset";

/** Let the user find, hear and choose a sound. It needs an `EngineProvider` above it. */
export function SoundDialog(props: SoundDialogProps): JSX.Element {
  const { title, presetId, onUse, onClose } = props;
  const engine = useEngine();
  const [markedId, setMarkedId] = useState(presetId);

  /** Mark a preset and let the user hear it. */
  function handleSelect(id: string): void {
    setMarkedId(id);
    audition(engine, createInstrument(EXAMPLE_ID, id));
  }

  /** Give the marked preset to the parent. */
  function confirmMarked(): void {
    if (markedId !== null) onUse(markedId);
  }

  /** Use a preset at once. The clicks of the double click marked it already. */
  function handleDoubleClick(event: MouseEvent): void {
    // Two fast clicks on a category or in the search field choose no sound.
    if ((event.target as Element).closest(PRESET_BUTTON)) confirmMarked();
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="ss-sound-dialog-picker" onDoubleClick={handleDoubleClick}>
        <InstrumentPicker selected={markedId ?? ""} onSelect={handleSelect} />
      </div>
      <div className="ss-dialog-buttons">
        <button type="button" className="ss-button" disabled={markedId === null} onClick={confirmMarked}>
          Use this sound
        </button>
        <button type="button" className="ss-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}
