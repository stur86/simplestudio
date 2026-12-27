// New songs, and songs from and to files.

import { useRef } from "react";
import type { ChangeEvent, JSX, RefObject } from "react";
import type { Session } from "../session/session.ts";
import { parseSong, serialiseSong } from "../song/file.ts";
import { fileNameFor } from "../song/fileName.ts";
import { SongError } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { commitTypedText } from "./openSong.ts";
import type { OpenDialog } from "./StudioDialogs.tsx";

/** What `useSongFiles` needs. */
export interface SongFilesOptions {
  session: Session;
  /** Makes the song for "New song". */
  newSong: () => Song;
  /** Asks the user if the open song can go. */
  mayReplace: () => boolean;
  /** Gives a file to the user. */
  saveFile: (fileName: string, content: string) => void;
  /** Shows errors, and the instruments of a file. */
  onDialog: (dialog: OpenDialog) => void;
}

/** The actions for files. */
export interface SongFiles {
  newSong(): void;
  openFile(): void;
  downloadFile(): void;
  importInstruments(): void;
  /** The hidden file fields. They must be on the page for `openFile` and `importInstruments`. */
  fields: JSX.Element;
}

/** Give the actions for files, and the fields that they use. */
export function useSongFiles(options: SongFilesOptions): SongFiles {
  const { session, newSong, mayReplace, saveFile, onDialog } = options;
  const songField = useRef<HTMLInputElement>(null);
  const instrumentsField = useRef<HTMLInputElement>(null);

  /** Read a song from a file. If it is not a song, tell the user and give null. */
  async function readSong(file: File): Promise<Song | null> {
    try {
      return parseSong(await file.text());
    } catch (reason) {
      if (!(reason instanceof SongError)) throw reason;
      onDialog({ kind: "message", title: "This file was not opened", text: reason.message });
      return null;
    }
  }

  /** Replace the song by the one in a file. */
  async function openSong(file: File): Promise<void> {
    const song = await readSong(file);
    if (song && mayReplace()) session.replaceSong(song);
  }

  /** Let the user choose from the instruments in a file. */
  async function openInstruments(file: File): Promise<void> {
    const song = await readSong(file);
    if (!song) return;
    const { instruments } = song;
    onDialog(
      instruments.length > 0
        ? { kind: "import", instruments }
        : { kind: "message", title: "Import instruments", text: "This song has no instruments." },
    );
  }

  /** Give the song to the user as a file. */
  function downloadFile(): void {
    commitTypedText();
    const song = session.getSong();
    saveFile(fileNameFor(song.title, "json"), serialiseSong(song));
  }

  return {
    newSong: () => {
      if (mayReplace()) session.replaceSong(newSong());
    },
    openFile: () => songField.current?.click(),
    downloadFile,
    importInstruments: () => instrumentsField.current?.click(),
    fields: (
      <>
        <FileField label="Song file" fieldRef={songField} onFile={openSong} />
        <FileField
          label="File with instruments"
          fieldRef={instrumentsField}
          onFile={openInstruments}
        />
      </>
    ),
  };
}

/** A hidden field for one song file. A menu item clicks it. */
function FileField(props: {
  label: string;
  fieldRef: RefObject<HTMLInputElement | null>;
  onFile: (file: File) => void;
}): JSX.Element {
  const { label, fieldRef, onFile } = props;

  /** Report the selected file. */
  function handleChange(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    // Otherwise the same file cannot be selected again.
    event.currentTarget.value = "";
    onFile(file);
  }

  return (
    <input
      ref={fieldRef}
      type="file"
      accept=".json,application/json"
      aria-label={label}
      hidden
      onChange={handleChange}
    />
  );
}
