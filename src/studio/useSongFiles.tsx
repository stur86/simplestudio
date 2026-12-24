// New songs, and songs from and to files.

import { useRef } from "react";
import type { ChangeEvent, JSX, RefObject } from "react";
import type { Session } from "../session/session.ts";
import { parseSong, serialiseSong } from "../song/file.ts";
import { SongError } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import { isTyping } from "../ui/shortcuts.ts";
import type { OpenDialog } from "./StudioDialogs.tsx";

/** What `useSongFiles` needs. */
export interface SongFilesOptions {
  session: Session;
  /** Makes the song for "New song". */
  newSong: () => Song;
  /** Gives a file to the user. */
  saveFile: (fileName: string, content: string) => void;
  /** Shows errors, and the instruments of a file. */
  onDialog: (dialog: OpenDialog) => void;
}

/** The actions for files. */
export interface SongFiles {
  newSong(): void;
  openSong(): void;
  saveSong(): void;
  importInstruments(): void;
  /** The hidden file fields. They must be on the page for `openSong` and `importInstruments`. */
  fields: JSX.Element;
}

/** Give the actions for files, and the fields that they use. */
export function useSongFiles(options: SongFilesOptions): SongFiles {
  const { session, newSong, saveFile, onDialog } = options;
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
  async function openFile(file: File): Promise<void> {
    const song = await readSong(file);
    if (song && canReplace(session.getSong())) session.replaceSong(song);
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
  function saveSong(): void {
    commitTypedText();
    const song = session.getSong();
    saveFile(fileNameFor(song.title, "json"), serialiseSong(song));
  }

  return {
    newSong: () => {
      if (canReplace(session.getSong())) session.replaceSong(newSong());
    },
    openSong: () => songField.current?.click(),
    saveSong,
    importInstruments: () => instrumentsField.current?.click(),
    fields: (
      <>
        <FileField label="Song file" fieldRef={songField} onFile={openFile} />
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

/** Ask the user before a song with content goes away. */
function canReplace({ title, tracks }: Song): boolean {
  if (tracks.length === 0) return true;
  return confirm(`This replaces "${title}". Changes that are not in a file are lost.`);
}

/**
 * Finish the text field that has the focus. Ctrl+S also works while the user types a
 * title, and the file must have that title.
 */
function commitTypedText(): void {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !isTyping(field)) return;
  field.blur();
  field.focus({ preventScroll: true });
}

/** Make a file name from a title, without characters that some systems refuse. */
export function fileNameFor(title: string, extension: string): string {
  const name = title.replace(/[^\p{L}\p{N} _-]/gu, "").trim();
  return `${name || "song"}.${extension}`;
}
