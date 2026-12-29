# Simple Studio

A music composition tool in TypeScript, React and Bun. `README.md` describes the products, the
scripts and the use of agents.

## Commands

Use Bun, not Node, npm or Vite.

- `bun run typecheck` and `bun test`: run both after each change.
- `bun test test/song`: run the tests of one folder.
- `bun run check:sound`: run after a change to `src/engine`, `src/player` or the instrument
  presets. It needs Chromium from Playwright, or `CHROMIUM_PATH`.
- `bun run dev`: the standalone program. `bun run dev:site`: the website. Both use port 3000;
  set `PORT` to run them together.
- `bun run build`: build both, to `dist/app` and `dist/site`. `bun run build:downloads`
  builds the programs of a release, to `dist/downloads`.
- `bun run pictures`: run after a visible change of the studio. It makes the pictures of the
  homepage again, in `src/app/pictures`. It needs Chromium, as `check:sound` does.

## Two products

| | Standalone program | Website |
|---|---|---|
| Server | `src/server.ts` | None; `src/siteServer.ts` is only for development |
| Pages | `standalone.html` | `index.html`, `studio.html`, `tutorial.html`, `book/*.html` |
| Entry point | `src/app/standaloneStudio.tsx` | `src/app/siteStudio.tsx`; `src/app/book.tsx` for the book |
| Agents (MCP) | Yes | No |

Both entry points of the studio call `src/app/startStudio.tsx`. Put a difference between the products in the
entry points and give it to `startStudio` as an option. Do not use build flags.

## Structure

- `src/music`, `src/instruments`: notes, scales, chords; instrument models and presets.
- `src/song`: the song model, commands, undo history and files. No React and no page.
- `src/engine`: makes the sound. `engine.ts` is the interface, `webAudio.ts` the real engine and
  `fake.ts` the engine for tests.
- `src/player`: plays a song on an engine, and makes WAV files. An export makes each different note only
  once (`noteSounds.ts`), adds the notes together, and then limits the sum.
- `src/song/library.ts` is the interface for songs saved under names; `src/app/browserLibrary.ts` keeps
  them in the browser. The entry points choose the library, and `src/studio/useSongLibrary.ts` uses it.
- `src/song/barCommands.ts` inserts, removes, moves and pastes bars, for the Song Map tab
  (`src/editor/BarMap.tsx`). A copy of a section that a change cuts becomes free notes.
- `src/session`: what the user sees of the open song (tab, tool, selection), and all menu actions.
- `src/ui`, `src/applets`, `src/editor`: common controls, instrument controls, the song editor.
- `src/melody`: finds the notes in a recording of one voice, for the melody guesser. Pure functions, except
  the interface `soundInput.ts`; `src/app/soundInput.ts` is the real one. It works in both products.
  The user corrects the result in a private song with its own session (`src/studio/melodyDraft.ts`).
- `src/studio`: the program around one session, with its menus and dialogs. `HarmonyNavigator.tsx` is
  the first tool of the Tools menu, with its parts in the other `Harmony*` files. `src/music/harmonyRank.ts`
  sorts its results, and has the order of the most used scales and chords; add each new type there.
- `src/book`: the applets of the tutorial book, and the parts of the reader's song.
- `src/agent`: the agent tools, which run in the page. `tools.ts` lists them; add new functions of the studio there too. `src/server`: the MCP endpoint, which sends
  the calls to the page.

## Rules

- Change a song only with a `SongCommand` (`src/song/commands.ts`), through the session or the
  store. Commands are plain data, and `applyCommand` never changes its argument. One `dispatch`
  is one undo step.
- The notes of a chord track are calculated by `flattenSong`, never stored: its `notes` are empty. The
  chords, each with its rhythm, are in `chords`, also in section parts. Code that changes notes must refuse chord tracks.
- `src/music/chordFinder.ts` ranks the chords with a note, for the Chords tool. `src/editor/chordDrop.ts`
  decides what a chord does on each type of track.
- Add menu items and shortcuts in `src/session/actions.ts`. The menu bar, the right-click menus
  and the keys all use that list.
- A tool that the user needs while editing goes in a `FloatingPanel` (`src/ui`), not in a `Dialog`, which
  blocks the page. The Tools menu opens it, and it is not a kind of `OpenDialog`.
- Only `src/app/startStudio.tsx` and `src/app/book.tsx` import `webAudio.ts`. Other code uses the `Engine` interface.
- Only `standaloneStudio.tsx` imports `src/agent` into a page. The website must not contain it.
- `src/editor` and `src/applets` must not import `src/studio`.
- Each page loads one style sheet, because the dev server changes the order of several. Add new
  style files to `src/app/main.css` (studio) or `src/app/book.css` (book) with `@import`. The order matters.
- The programs of a release are in `scripts/build-downloads.ts`. `index.html` has a button for each,
  and `.github/workflows/release.yml` starts each. Tests check this.
- The last job of `release.yml` puts the website on GitHub Pages. It has no workflow of its own.
- Links between pages are relative, so that the website also works in a subfolder.
- The MCP endpoint and the page connection accept only requests from the same computer
  (`src/server/localOnly.ts`). Keep this check on each new agent route.

`test/app/imports.test.ts` checks the import and style sheet rules in part.

## Style

- Write comments, interface text and commit messages in simple, short English (ASD-STE100). The
  tutorial book is different: it uses natural, plain English for adults (`docs/book-plan.md`).
- Start each source file with a comment that tells its purpose. Give exported functions and types
  a `/** */` comment. Explain why, not only what.
- Write `.ts` or `.tsx` in import paths, and use `import type` for types.
- CSS classes start with `ss-`. Use the colour and size variables of `src/app/base.css`, and
  support light and dark mode.
- Tests are in `test/`, with the same folders as `src/`. Test components through roles and
  labels, as a user finds them, and use the fake engine.
- Commit subjects are one sentence that starts with a verb and tells the effect, for example
  "Export audio as a WAV file".

## The tutorial book

A book with interactive applets for people who are not musicians, for example to compose a loop
for a game. It has ten chapters and five reference pages. `docs/book-plan.md` has the rules for
the text, the design and what is left to do.

- The text is in `book/`, one HTML file for each page. An element with `data-applet="name"` gets
  the applet of that name from `src/book/applets.tsx`.
- Add each new page to `src/siteServer.ts` and to `tutorial.html`, and give it the footer with the
  copyright notice. Tests check this.
- All chapters work on one song, which `src/app/bookSong.ts` saves. Each part of it is a track with
  a fixed id (`src/book/parts.ts`), so that a later chapter finds it. Do not change these ids.
- A chapter must also work if the reader skipped the ones before it.
- After chapter 9, the song can have sections. Write notes only in the bars that `regionAt`
  (`src/book/writing.ts`) gives. Otherwise linked copies get the same notes two times.
- `src/book/harmony.ts` calculates the chords of each scale, and reads the reader's chords from the
  notes. `src/music/guides.ts` has the moods and the tags. A new scale or chord needs a text there, and a scale
  without seven notes also needs an entry in `CHORD_SOURCES`.
- Ask with `useQuestion`, not with `confirm`, before an applet removes work of the reader.
