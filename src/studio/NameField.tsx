// The text field of the dialogs that ask for a name.

import { useEffect, useRef } from "react";
import type { JSX, KeyboardEvent } from "react";

/** Properties of `NameField`. */
export interface NameFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Called for Enter, also if the name is empty. */
  onEnter: () => void;
}

/** Show a field for a name. It gets the focus, with all of its text selected. */
export function NameField({ value, onChange, onEnter }: NameFieldProps): JSX.Element {
  const fieldRef = useRef<HTMLInputElement>(null);

  // Not a layout effect: the dialog opens in one, and that moves the focus.
  useEffect(() => {
    fieldRef.current?.focus();
    fieldRef.current?.select();
  }, []);

  /** Report Enter. */
  function handleKeyDown(event: KeyboardEvent): void {
    // In some languages, Enter also ends the input of one character.
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    // Without this, Enter also presses the button that gets the focus back.
    event.preventDefault();
    // The Enter that opened the dialog from a menu can still be down.
    if (!event.repeat) onEnter();
  }

  return (
    <label className="ss-field">
      <span className="ss-field-label">Name</span>
      <input
        ref={fieldRef}
        type="text"
        className="ss-field-input"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={handleKeyDown}
      />
    </label>
  );
}
