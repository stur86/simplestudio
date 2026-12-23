// The title of the song, and the buttons for new songs and files.

import { useRef, useState, useSyncExternalStore, type ChangeEvent, type JSX } from "react";
import type { Player } from "../player/player.ts";
import { createSong } from "../song/commands.ts";
import { parseSong, serialiseSong } from "../song/file.ts";
import { SongError } from "../song/model.ts";
import type { Song } from "../song/model.ts";
import type { SongStore } from "../song/store.ts";
import { CommitField } from "../ui/CommitField.tsx";

/** Name the title, and start, save and load songs. */
export function SongFileBar({ store, player }: { store: SongStore; player: Player }): JSX.Element {
  const song = useSyncExternalStore(store.subscribe, store.getSong);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  /** Replace the song, if the user agrees to lose the present one. */
  function replaceSong(next: Song): void {
    const isEmpty = song.tracks.length === 0;
    if (!isEmpty && !confirm(`This replaces "${song.title}". Changes that are not in a file are lost.`)) {
      return;
    }
    player.stop();
    store.replaceSong(next);
    setError(null);
  }

  async function load(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      replaceSong(parseSong(await file.text()));
    } catch (reason) {
      if (!(reason instanceof SongError)) throw reason;
      setError(`This file was not loaded. ${reason.message}`);
    } finally {
      // Otherwise the same file cannot be selected again.
      input.value = "";
    }
  }

  return (
    <div className="ss-toolbar">
      <CommitField
        label="Title"
        value={song.title}
        onCommit={(title) => store.dispatch({ type: "setTitle", title })}
      />
      <button type="button" className="ss-button" onClick={() => replaceSong(createSong())}>
        New song
      </button>
      <button
        type="button"
        className="ss-button"
        onClick={() => downloadText(fileNameFor(song.title), serialiseSong(song))}
      >
        Save to file
      </button>
      <button type="button" className="ss-button" onClick={() => fileInput.current?.click()}>
        Load from file
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        aria-label="Song file"
        hidden
        onChange={load}
      />
      {error && (
        <p className="ss-message is-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Make a file name from a title, without characters that some systems refuse. */
function fileNameFor(title: string): string {
  const name = title.replace(/[^\p{L}\p{N} _-]/gu, "").trim();
  return `${name || "song"}.json`;
}

/** Let the browser save text as a file. */
function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
