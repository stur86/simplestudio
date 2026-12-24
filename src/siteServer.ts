// Server to see the website during development. The website itself is only files, from
// `bun run build:site`. Agents cannot use it.
import { join } from "node:path";
import home from "../index.html";
import studio from "../studio.html";
import accompaniment from "../book/accompaniment.html";
import allChords from "../book/all-chords.html";
import allDrums from "../book/all-drums.html";
import allProgressions from "../book/all-progressions.html";
import allScales from "../book/all-scales.html";
import chords from "../book/chords.html";
import drums from "../book/drums.html";
import melody from "../book/melody.html";
import notes from "../book/notes.html";
import parts from "../book/parts.html";
import progressions from "../book/progressions.html";
import sections from "../book/sections.html";
import sounds from "../book/sounds.html";
import tempo from "../book/tempo.html";
import words from "../book/words.html";
import tutorial from "../tutorial.html";

/** The programs to download, if `bun run build:downloads` has made them. */
const DOWNLOADS = join(import.meta.dir, "../dist/site/downloads");

const server = Bun.serve({
  routes: {
    "/": home,
    "/studio.html": studio,
    "/tutorial.html": tutorial,
    "/book/accompaniment.html": accompaniment,
    "/book/all-chords.html": allChords,
    "/book/all-drums.html": allDrums,
    "/book/all-progressions.html": allProgressions,
    "/book/all-scales.html": allScales,
    "/book/chords.html": chords,
    "/book/drums.html": drums,
    "/book/melody.html": melody,
    "/book/notes.html": notes,
    "/book/parts.html": parts,
    "/book/progressions.html": progressions,
    "/book/sections.html": sections,
    "/book/sounds.html": sounds,
    "/book/tempo.html": tempo,
    "/book/words.html": words,
    "/downloads/:file": async ({ params }) => {
      const file = Bun.file(join(DOWNLOADS, params.file));
      const isThere = /^[\w-]+\.zip$/.test(params.file) && (await file.exists());
      return isThere ? new Response(file) : new Response("Run `bun run build:downloads` first.", { status: 404 });
    },
  },
});

console.log(`The website of Simple Studio is running at ${server.url}`);
