# Simple Studio

A simple music composition tool: a homepage, and the studio program.

- `bun install`, then `bun run dev`: start the pages.
- `bun run build`: write both pages to `dist/`, for any web server.
- `bun test` and `bun run typecheck`: check the code.
- `bun run check:sound`: check the sound in a headless Chromium (from Playwright).

`src/studio` is the program around one `Session` (`src/session`), which holds the open
song and the view. The editor (`src/editor`) and the applets (`src/applets`) do not need
the program, so other pages can use them.

## Agents

An AI agent on the same computer can read and change the open song, and export its sound,
through MCP. Start the server, open the studio page, and add the address to the agent:

- Claude Code: `claude mcp add --transport http simple-studio http://localhost:3000/mcp`
- Codex: `codex mcp add simple-studio --url http://localhost:3000/mcp`. Codex waits 60 seconds
  for a tool; for the export of very long songs, set a higher `tool_timeout_sec`.

`src/agent/tools.ts` lists the tools. The server (`src/server`) sends each call to the page
that the user used last, and the page runs it on its session (`src/agent/runTool.ts`). Thus the
user sees each change, and can undo it. Exported files go to `~/.cache/simple-studio/exports`;
the newest 20 stay. Only this computer has access. The files of `bun run build` have no server,
so agents cannot use them.
