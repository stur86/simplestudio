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
- `bun run build`: build both, to `dist/app` and `dist/site`.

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
- `src/player`: plays a song on an engine, and makes WAV files.
- `src/session`: what the user sees of the open song (tab, tool, selection), and all menu actions.
- `src/ui`, `src/applets`, `src/editor`: common controls, instrument controls, the song editor.
- `src/studio`: the program around one session, with its menus and dialogs.
- `src/book`: the applets of the tutorial book, and the parts of the reader's song.
- `src/agent`: the agent tools, which run in the page. `src/server`: the MCP endpoint, which sends
  the calls to the page.

## Rules

- Change a song only with a `SongCommand` (`src/song/commands.ts`), through the session or the
  store. Commands are plain data, and `applyCommand` never changes its argument. One `dispatch`
  is one undo step.
- Add menu items and shortcuts in `src/session/actions.ts`. The menu bar, the right-click menus
  and the keys all use that list.
- Only `src/app/startStudio.tsx` and `src/app/book.tsx` import `webAudio.ts`. Other code uses the `Engine` interface.
- Only `standaloneStudio.tsx` imports `src/agent` into a page. The website must not contain it.
- `src/editor` and `src/applets` must not import `src/studio`.
- Each page loads one style sheet, because the dev server changes the order of several. Add new
  style files to `src/app/main.css` (studio) or `src/app/book.css` (book) with `@import`. The order matters.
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

`docs/book-plan.md` has the full plan and its status. The text of a chapter is in `book/`. An
element with `data-applet="name"` gets the applet of that name from `src/book/applets.tsx`.
Add each new page to `src/siteServer.ts` and to `tutorial.html`.

All chapters work on one song, which `src/app/bookSong.ts` saves. Each part of it is a track with
a fixed id (`src/book/parts.ts`), so that a later chapter finds it. Do not change these ids.

This is a plan for the coming tutorial book; update this section once it's done.

The core idea is a book with interactive applets (using the components of Simple Studio) that teaches the basics of composition/music theory and lets the user build a small song.

Most important: the style should be simple, direct, basic. This is aimed at non-professionals aiming to e.g. compose a bit of music for a game, not actual aspiring composers.

It should cover the core ideas in general, though pointing at Simple Studio for examples. I'm no expert so I don't know the exact key concepts but I can imagine something going about:

- tempo, bars, beat
- core melody
- accompainment
- scales, how to pick one, how to use it
- chords, how/when to pick them
- chord progressions
- drumline

Particularly useful would also be to have reference pages/table listing all the scales and chords supported by SimpleStudio and a guide to how/when to use them (mood etc).
