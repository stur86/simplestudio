# Simple Studio

A simple music composition tool: a homepage, and the studio program.

- `bun install`, then `bun run dev`: start the pages.
- `bun run build`: write both pages to `dist/`, for any web server.
- `bun test` and `bun run typecheck`: check the code.
- `bun run check:sound`: check the sound in a headless Chromium (from Playwright).

`src/studio` is the program around one `Session` (`src/session`), which holds the open
song and the view. The editor (`src/editor`) and the applets (`src/applets`) do not need
the program, so other pages can use them.
