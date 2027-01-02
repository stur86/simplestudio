// The songs that the user keeps under names. The library decides where they are.

import { useRef } from "react";
import type { Session } from "../session/session.ts";
import type { SongLibrary } from "../song/library.ts";
import { SongError } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import type { DocumentFile, DocumentFiles } from "./documentFiles.ts";
import { canReplace, commitTypedText } from "./openSong.ts";
import type { OpenDialog } from "./StudioDialogs.tsx";

/** What `useSongLibrary` needs. */
export interface SongLibraryOptions {
  session: Session;
  library: SongLibrary | DocumentFiles;
  /** Shows the dialogs with the names, and errors; null closes the dialog. */
  onDialog: (dialog: OpenDialog | null) => void;
}

/** What the dialogs of the library do. */
export interface LibraryDialogActions {
  /** Save the open song under a name, and close the dialog. */
  saveAs(name: string): void;
  /** Open a saved song, and close the dialog. */
  load(name: string): void;
  /** Delete a saved song, after a question. */
  remove(name: string): void;
}

/** The actions for saved songs. */
export interface SavedSongs {
  menuActions: {
    openSong(): void;
    saveSong(): void;
    saveSongAs(): void;
  };
  dialogActions: LibraryDialogActions | null;
  /** Ask the user if the open song can go. There is no question if all of it is saved. */
  mayReplace(): boolean;
}

/** Give the actions for the saved songs of a library. */
export function useSongLibrary({ session, library, onDialog }: SongLibraryOptions): SavedSongs {
  /** The open song as it was at its last save. Each change of a song makes a new object. */
  const savedSong = useRef<Song | null>(null);

  /** Do something with the library. If it fails, tell the user. */
  async function attempt(title: string, action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (reason) {
      if (!(reason instanceof SongError)) throw reason;
      onDialog({ kind: "message", title, text: reason.message });
    }
  }

  const current = useRef<DocumentFile | null>(null);
  const busy = useRef(false);
  if ("open" in library) {
    const files = library;
    async function documentAction(action: "open" | "save" | "saveAs") {
      if (busy.current) return;
      busy.current = true;
      try {
        commitTypedText();
        if (action === "open") {
          const file = await files.open();
          if (!file || !mayReplace()) return;
          session.replaceSong(file.song, file.name);
          current.current = { id: file.id, name: file.name };
          savedSong.current = file.song;
          return;
        }
        const song = session.getSong();
        const { savedName } = session.getState();
        const target = action === "save" && current.current?.name === savedName ? current.current : undefined;
        const file = await files.save(song, target);
        // The user can edit or replace the song while the system dialog is open.
        if (!file || session.getSong() !== song) return;
        current.current = file;
        savedSong.current = song;
        session.setSavedName(file.name);
        session.tell(`Saved as "${file.name}".`);
      } catch (error) {
        const title = action === "open" ? "The song was not opened" : "The song was not saved";
        onDialog({ kind: "message", title, text: error instanceof Error ? error.message : String(error) });
      } finally {
        busy.current = false;
      }
    }
    return {
      menuActions: {
        openSong: () => void documentAction("open"),
        saveSong: () => void documentAction("save"),
        saveSongAs: () => void documentAction("saveAs"),
      },
      dialogActions: null,
      mayReplace,
    };
  }

  const browser = library;
  /** Write the open song. */
  async function write(name: string): Promise<void> {
    const song = session.getSong();
    await browser.save(name, song);
    savedSong.current = song;
    session.tell(`Saved as "${name}".`);
  }

  /** Let the user choose a name for the open song. */
  function saveSongAs(): void {
    commitTypedText();
    void attempt("The song was not saved", async () => {
      const { savedName } = session.getState();
      const songs = await browser.list();
      const otherNames = songs.map(({ name }) => name).filter((name) => name !== savedName);
      onDialog({ kind: "save-song", name: savedName ?? session.getSong().title, otherNames });
    });
  }

  /** Save the open song under its present name. The first time, the user chooses one. */
  function saveSong(): void {
    const { savedName } = session.getState();
    if (savedName === null) return saveSongAs();
    commitTypedText();
    void attempt("The song was not saved", () => write(savedName));
  }

  /** Show the list of saved songs. */
  async function showSongs(): Promise<void> {
    onDialog({ kind: "open-song", songs: await browser.list() });
  }

  /** Ask the user if the open song can go, but not if nothing is lost. */
  function mayReplace(): boolean {
    const song = session.getSong();
    // An agent can delete the saved copy. Then the open song has no saved name.
    const isSaved = song === savedSong.current && session.getState().savedName !== null;
    return isSaved || canReplace(song);
  }

  return {
    menuActions: {
      openSong: () => void attempt("Saved songs", showSongs),
      saveSong,
      saveSongAs,
    },
    dialogActions: {
      saveAs: (name) =>
        void attempt("The song was not saved", async () => {
          // The dialog stays open until the end, so the user cannot open another song before.
          await write(name);
          session.setSavedName(name);
          onDialog(null);
        }),
      load: (name) =>
        void attempt("The song was not opened", async () => {
          const song = await browser.load(name);
          if (!mayReplace()) return;
          session.replaceSong(song, name);
          savedSong.current = song;
          onDialog(null);
        }),
      remove: (name) => {
        if (!confirm(`This deletes the saved song "${name}". You cannot undo this.`)) return;
        void attempt("The song was not deleted", async () => {
          await browser.remove(name);
          if (session.getState().savedName === name) {
            // The open song is now nowhere else.
            session.setSavedName(null);
            savedSong.current = null;
          }
          await showSongs();
        });
      },
    },
    mayReplace,
  };
}
