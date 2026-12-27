// The name under which the user keeps the song.

import { useState } from "react";
import type { JSX } from "react";
import { Dialog } from "../ui/Dialog.tsx";
import { NameField } from "./NameField.tsx";

/** Properties of `SaveSongDialog`. */
export interface SaveSongDialogProps {
  /** The name that the field shows first. */
  name: string;
  /** The names of the other saved songs. A save under one of them replaces that song. */
  otherNames: readonly string[];
  /** Called with a name that is not empty. The parent then removes the dialog. */
  onSave: (name: string) => void;
  onClose: () => void;
}

/** Let the user type a name for the song. */
export function SaveSongDialog(props: SaveSongDialogProps): JSX.Element {
  const { name: firstName, otherNames, onSave, onClose } = props;
  const [text, setText] = useState(firstName);
  const name = text.trim();
  const isReplacing = otherNames.includes(name);

  return (
    <Dialog title="Save song" onClose={onClose}>
      <NameField
        value={text}
        onChange={setText}
        onEnter={() => {
          // Enter must not replace another song by accident.
          if (name !== "" && !isReplacing) onSave(name);
        }}
      />
      <p className="ss-save-dialog-note" role="status">
        {isReplacing && "There is a saved song with this name. \"Replace\" writes over it."}
      </p>
      <div className="ss-dialog-buttons">
        <button type="button" className="ss-button" disabled={name === ""} onClick={() => onSave(name)}>
          {isReplacing ? "Replace" : "Save"}
        </button>
      </div>
    </Dialog>
  );
}
