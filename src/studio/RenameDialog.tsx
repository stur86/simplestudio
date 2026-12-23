// The new name for a section.

import { useEffect, useRef, useState } from "react";
import type { JSX, KeyboardEvent } from "react";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `RenameDialog`. */
export interface RenameDialogProps {
  /** The present name. */
  name: string;
  /** Called with a name that is not empty. The parent then removes the dialog. */
  onRename: (name: string) => void;
  onClose: () => void;
}

/** Let the user type a new name for a section. */
export function RenameDialog({ name, onRename, onClose }: RenameDialogProps): JSX.Element {
  const [text, setText] = useState(name);
  const fieldRef = useRef<HTMLInputElement>(null);
  const newName = text.trim();

  // Not a layout effect: the dialog opens in one, and that moves the focus.
  useEffect(() => {
    fieldRef.current?.focus();
    fieldRef.current?.select();
  }, []);

  /** Rename on Enter. */
  function handleKeyDown(event: KeyboardEvent): void {
    // In some languages, Enter also ends the input of one character.
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    // Without this, Enter also presses the button that gets the focus back.
    event.preventDefault();
    // The Enter that opened the dialog from a menu can still be down.
    if (!event.repeat && newName !== "") onRename(newName);
  }

  return (
    <Dialog title="Rename section" onClose={onClose}>
      <label className="ss-field">
        <span className="ss-field-label">Name</span>
        <input
          ref={fieldRef}
          type="text"
          className="ss-field-input"
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
          onKeyDown={handleKeyDown}
        />
      </label>
      <div className="ss-dialog-buttons">
        <button
          type="button"
          className="ss-button"
          disabled={newName === ""}
          onClick={() => onRename(newName)}
        >
          Rename
        </button>
      </div>
    </Dialog>
  );
}
