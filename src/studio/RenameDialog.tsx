// The new name for a section.

import { useState } from "react";
import type { JSX } from "react";
import { Dialog } from "../ui/Dialog.tsx";
import { NameField } from "./NameField.tsx";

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
  const newName = text.trim();

  return (
    <Dialog title="Rename section" onClose={onClose}>
      <NameField
        value={text}
        onChange={setText}
        onEnter={() => {
          if (newName !== "") onRename(newName);
        }}
      />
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
