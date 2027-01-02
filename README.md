# Simple Studio

A simple music composition tool, with note, chord and drum tracks, sections and your own
instruments. Use it in your browser, read the tutorial book or download the program at
**[stur86.github.io/simplestudio](https://stur86.github.io/simplestudio/)**.

The same code makes three products:

- The desktop experiment: a native window with file dialogs and a local server for agents.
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

The website and standalone HTTP server use `startBrowserStudio` with browser storage.
File → Recover last session opens the previous autosave when available. File → Save
keeps a named copy in the browser.

## Desktop experiment

See the [desktop release plan and checklist](docs/desktop-release.md).

After `bun install`, run `bun run desktop` to open the studio in a native window.
Use `bun run build:desktop` to compile `dist/app/simple-studio-desktop` for this computer.
The desktop entry points are `src/desktopServer.ts` and `src/app/desktopStudio.tsx`.
Only this build includes the native file service.

The executable includes Bun and the webview binding. It uses WebView2 and Windows
PowerShell on Windows, WebKit and AppleScript on macOS, or GTK 4, WebKitGTK 6 and
Zenity on Linux. On Ubuntu 24.04 run `sudo apt install libwebkitgtk-6.0-4 zenity`.
From WSL on x64 Windows, `bun run desktop:wsl` builds and launches the Windows
executable to use Windows audio directly.

The desktop studio starts blank. File → Open (Ctrl+O) reads a JSON song. File → Save
(Ctrl+S) asks for a location once, then writes to that file. Save as chooses another
file. Audio export asks where to write each WAV. An asterisk marks unsaved changes. Closing a changed song offers Save, Discard or Cancel.
There is no desktop autosave or recovery. The theme lives in `~/.config/simple-studio/theme`.

To move songs from a browser or a previous desktop build, use File → Download file
in that version, then File → Open in the new desktop app. Existing browser data is
left in place.

The window uses a local server. MCP starts off. Use AI → Connect an agent → Run server
to enable it for this session, and Stop server to disable it. Each desktop instance tries port
3000 (or the port you set with `PORT=3001 bun run desktop`). If it is busy, the
operating system assigns a free port. Use the MCP address shown in the AI menu
of the window you want to control. Closing a window stops its own server.
Desktop agents can import and export JSON. The named library tools are available
only on the standalone HTTP server.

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
