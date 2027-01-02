import type { Song } from "../song/model.ts";

/** A handle for a document selected by the user. Paths stay in the desktop worker. */
export interface DocumentFile {
  id: string;
  name: string;
}

export interface DocumentFiles {
  window?: DocumentWindow;
  open(): Promise<(DocumentFile & { song: Song }) | null>;
  save(song: Song, current?: DocumentFile): Promise<DocumentFile | null>;
}

/** Provided by the desktop host. The page must approve an ordinary window close. */
export interface DocumentWindow {
  setTitle(title: string): void;
  onCloseRequest(handler: () => void): () => void;
  quit(): void;
}
