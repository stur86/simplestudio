# Simple Studio

A simple music composition tool, with note, chord and drum tracks, sections and your own
instruments. Use it in your browser, read the tutorial book or download the program at
**[stur86.github.io/simplestudio](https://stur86.github.io/simplestudio/)**.

The same code makes two products:

- The standalone program: the studio with its own server, which also lets AI agents in.
- The website: a homepage, the studio, and the tutorial book, in which a reader composes
  a first song. It is only files, so agents cannot use it.

Run `bun install` first.

- `bun run dev`: start the standalone program. `bun run start` does not watch for changes.
- `bun run dev:site`: start the website.
- `bun run build:app`: write the standalone program to `dist/app/simple-studio`, as one
  executable for this type of computer. It does not need Bun.
- `bun run build:site`: write the website to `dist/site/`, for any web server.
- `bun run build:downloads`: write the standalone program for Windows, macOS and Linux to
  `dist/downloads/`, as zip files. The first build gets parts for the other systems from the internet.
  The Windows program gets its icon from `scripts/windows-icon.png`.
- `bun run build`: do both builds.
- `bun test` and `bun run typecheck`: check the code.
- `bun run pictures`: make the pictures of the studio on the homepage again.
- `bun run check:sound`: check the sound in a headless Chromium (from Playwright).

`src/studio` is the program around one `Session` (`src/session`), which holds the open
song and the view. The editor (`src/editor`) and the applets (`src/applets`) do not need
the program, so other pages can use them.

`src/app/standaloneStudio.tsx` and `src/app/siteStudio.tsx` start the studio of each product.
Only the first one imports the connection for agents.

## Desktop experiment

After `bun install`, run `bun run desktop` to open the studio in a native window.
Use `bun run build:desktop` to compile `dist/app/simple-studio-desktop` for this computer.
The executable includes Bun and the webview binding. It uses the system webview
(GTK 4 and WebKitGTK 6 on Linux, WebView2 on Windows, WebKit on macOS).
On Ubuntu 24.04 the WebKit package is `libwebkitgtk-6.0-4`.

From WSL on x64 Windows, use `bun run desktop:wsl` to build and launch the Windows
executable. This uses WebView2 and Windows audio directly, avoiding the WSLg audio
bridge. The Windows app has its own storage. Download songs from the Linux app
before switching and use File → Open file in the Windows app.

The studio starts blank unless you send it a song from the book. File → Recover last
session opens the previous autosave when available. Edits update the autosave, so
use File → Save to keep a named copy across sessions.

The window starts its own local server for the studio and MCP. Close any other
studio server on port 3000 first, or choose another port with `PORT=3001 bun run desktop`.
Closing the window stops the server. The webview has separate storage from your
browser, so save a copy of your song before switching.

The desktop build is experimental and separate from the release downloads.
The patch for webview-bun 2.4.0 narrows the native pointer type for TypeScript.

## Releases

The download buttons of the homepage go to the files of the newest release on GitHub. Visitors can
get them only if the repository is public and has a release. To make one:

1. Set the new `version` in `package.json` and in the download part of `index.html`, and merge it
   into `master`. A test checks that they agree.
2. Push a tag with the same version: `git tag v0.1.0 && git push origin v0.1.0`.

`.github/workflows/release.yml` then runs the tests, builds the programs, starts each one on its own
system, and makes the release. Do not change the names of the files, because the homepage uses them.
Last, it builds the website and puts it on GitHub Pages. The release does not wait for the checks on
macOS, because GitHub sometimes has no free Mac. Look at their result after the release.

GitHub Pages needs this setup one time, before the first release:

1. In Settings > Pages, set the source to "GitHub Actions".
2. In Settings > Environments > `github-pages`, permit deployments from the tags `v*`.

## Agents

An AI agent on the same computer can read and change the open song, and export it as sound or JSON,
through MCP. Start the standalone program, open its page, and add the address to the agent:

- Claude Code: `claude mcp add --transport http simple-studio http://127.0.0.1:3000/mcp`
- Codex: `codex mcp add simple-studio --url http://127.0.0.1:3000/mcp`. Codex waits 60 seconds
  for a tool; for the export of very long songs, set a higher `tool_timeout_sec`.

`src/agent/tools.ts` lists the tools. The server (`src/server`) sends each call to the page
that the user used last, and the page runs it on its session (`src/agent/runTool.ts`). Thus the
user sees each change, and can undo it. Exported files go to `~/.cache/simple-studio/exports`;
the newest 20 stay. Only this computer has access.
