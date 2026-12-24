// A text or number field that reports its value only when the user has finished.

import { useState } from "react";
import type { JSX } from "react";

/** Properties of `CommitField`. */
export interface CommitFieldProps {
  label: string;
  /** Present value. The parent owns it. */
  value: string;
  /**
   * Called on Enter or blur, if the text is different from `value`. The field then
   * shows `value` again, so a parent refuses a text when it does nothing.
   */
  onCommit: (text: string) => void;
  /** Shown while the field is empty. */
  placeholder?: string;
  /** Default "text". */
  type?: "text" | "number";
  /** Limits for the arrow buttons of a number field. The parent checks the value. */
  min?: number;
  max?: number;
  disabled?: boolean;
}

/** Let the user type a new value. Escape puts the present value back. */
export function CommitField(props: CommitFieldProps): JSX.Element {
  const { label, value, onCommit, placeholder, type = "text", min, max, disabled = false } = props;
  /** The text while the user edits; null while the field shows `value`. */
  const [draft, setDraft] = useState<string | null>(null);

  /** Report the text, if it changed, and stop editing. */
  function commit(): void {
    if (draft === null) return;
    setDraft(null);
    if (draft !== value) onCommit(draft);
  }

  return (
    <label className="ss-field">
      <span className="ss-field-label">{label}</span>
      <input
        className="ss-field-input"
        type={type}
        placeholder={placeholder}
        min={min}
        max={max}
        disabled={disabled}
        value={draft ?? value}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") setDraft(null);
        }}
      />
    </label>
  );
}
