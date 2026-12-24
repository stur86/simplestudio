// Entry point of all pages of the tutorial book. The text is in the HTML; this fills each
// element that has a `data-applet` with its applet.

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { EngineProvider } from "../applets/EngineContext.tsx";
import { APPLETS } from "../book/applets.tsx";
import { createBook } from "../book/book.ts";
import { createReaderSong } from "../book/parts.ts";
import { createWebAudioEngine } from "../engine/webAudio.ts";
import type { Song } from "../song/model.ts";
import { keepBookSong, loadBookSong } from "./bookSong.ts";
import { offerSong } from "./offeredSong.ts";
import { createPagePlayer } from "./pagePlayer.ts";

/** Leave a copy of the song for the studio, and go there. */
function openInStudio(song: Song): void {
  try {
    offerSong(localStorage, song);
  } catch (error) {
    console.error("The song was not stored.", error);
    alert("Your browser did not store the song, so the studio cannot open it.");
    return;
  }
  location.assign("../studio.html");
}

// All of these live as long as the page, so nothing closes them.
const engine = createWebAudioEngine();
const { book, store } = createBook({
  engine,
  song: loadBookSong(localStorage) ?? createReaderSong(),
  createPlayer: (songStore) => createPagePlayer(engine, songStore),
  openInStudio,
});
keepBookSong(book.session, store, localStorage);

for (const place of document.querySelectorAll<HTMLElement>("[data-applet]")) {
  const name = place.dataset.applet ?? "";
  const createApplet = APPLETS[name];
  if (!createApplet) throw new Error(`There is no applet "${name}".`);
  createRoot(place).render(
    <StrictMode>
      <EngineProvider engine={engine}>{createApplet(book)}</EngineProvider>
    </StrictMode>,
  );
}
