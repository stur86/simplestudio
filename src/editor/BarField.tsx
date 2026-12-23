// A field for a bar number in the forms of the section panel.

import type { JSX } from "react";

/** Properties of `BarField`. */
export interface BarFieldProps {
  label: string;
  /** The text in the field. The form owns it, because it can be incomplete. */
  text: string;
  /** Number of bars in the song: the limit of the arrow buttons. */
  bars: number;
  /** Called on each change, so that the form always shows the present result. */
  onChange: (text: string) => void;
}

/** Let the user type a bar number, counted from 1. */
export function BarField({ label, text, bars, onChange }: BarFieldProps): JSX.Element {
  return (
    <label className="ss-field">
      <span className="ss-field-label">{label}</span>
      <input
        className="ss-field-input"
        type="number"
        min={1}
        max={bars}
        value={text}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </label>
  );
}

/** Give the screen number that a text contains; NaN if there is no whole number. */
export function parseBarNumber(text: string): number {
  // Number("") is 0, but an empty field has no number.
  const value = text.trim() === "" ? NaN : Number(text);
  return Number.isInteger(value) ? value : NaN;
}
