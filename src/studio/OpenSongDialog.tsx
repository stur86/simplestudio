// The list of saved songs.

import { useRef } from "react";
import type { JSX } from "react";
import type { SavedSong } from "../song/library.ts";
import { Dialog } from "../ui/Dialog.tsx";

/** Properties of `OpenSongDialog`. */
export interface OpenSongDialogProps {
  songs: readonly SavedSong[];
  /** The name of the song that is open now; null if it has none. */
  openName: string | null;
  /** The parent then removes the dialog, if the user permits the change. */
  onOpen: (name: string) => void;
  /** The parent then gives a new list, if the user permits it. */
  onDelete: (name: string) => void;
  onClose: () => void;
}

/** Let the user open or delete a saved song. */
export function OpenSongDialog(props: OpenSongDialogProps): JSX.Element {
  const { songs, openName, onOpen, onDelete, onClose } = props;
  const bodyRef = useRef<HTMLDivElement>(null);

  /** Delete a song. Its button goes away, so the list takes the focus. */
  function handleDelete(name: string): void {
    bodyRef.current?.focus();
    onDelete(name);
  }

  return (
    <Dialog title="Open song" onClose={onClose}>
      <div ref={bodyRef} tabIndex={-1} className="ss-open-dialog">
        {songs.length === 0 ? (
          <p className="ss-dialog-text">There are no saved songs. "Save" in the File menu adds one.</p>
        ) : (
          <ul className="ss-open-dialog-list" aria-label="Saved songs">
            {songs.map(({ name, savedAt }) => (
              <li key={name} className="ss-open-dialog-song">
                <button
                  type="button"
                  className="ss-open-dialog-open"
                  aria-label={`Open ${name}`}
                  onClick={() => onOpen(name)}
                >
                  <span className="ss-open-dialog-name">{name}</span>
                  <span className="ss-open-dialog-date">
                    {name === openName && "Open now. "}
                    {savedAt === null ? "Damaged" : dateText(savedAt)}
                  </span>
                </button>
                <button
                  type="button"
                  className="ss-button"
                  aria-label={`Delete ${name}`}
                  onClick={() => handleDelete(name)}
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="ss-open-dialog-note">
        These songs are only in this browser, and go away if you clear its data. "Download file" in the
        File menu makes a copy that you can keep.
      </p>
    </Dialog>
  );
}

/** Write a date and a time as the user's system does. */
function dateText(time: number): string {
  return new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
