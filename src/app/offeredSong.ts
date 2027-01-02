// Gives a song from the book to the studio. They are different pages, so the song goes
// through the storage of the browser.

import { serialiseSong } from "../song/file.ts";
import type { Song } from "../song/model.ts";
import { loadAutosave, saveNow } from "./autosave.ts";
import type { SongStorage } from "./autosave.ts";

const OFFER_KEY = "simplestudio.offered";

/** Leave a song for the studio. It raises if the browser does not store it. */
export function offerSong(storage: SongStorage, song: Song): void {
  storage.setItem(OFFER_KEY, serialiseSong(song));
}

/**
 * Make the offered song the saved song of the studio, before the studio starts. Without
 * an offer, nothing changes.
 *
 * @param canReplace - Asks the user if the present song of the studio can go.
 */
export function acceptOfferedSong(
  storage: SongStorage & Pick<Storage, "removeItem">,
  canReplace: (present: Song) => boolean,
): Song | null {
  const offered = loadAutosave(storage, OFFER_KEY);
  if (!offered) return null;
  // The studio must not ask again the next time that it opens.
  storage.removeItem(OFFER_KEY);
  const present = loadAutosave(storage);
  if (present && !canReplace(present)) return null;
  saveNow(storage, offered);
  return offered;
}
