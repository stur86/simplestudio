// Only desktop.html imports this entry point.
import { startPageLink } from "../agent/pageLink.ts";
import { MCP_PATH } from "../agent/protocol.ts";
import { createToolRunner } from "../agent/runTool.ts";
import { parseSong, serialiseSong } from "../song/file.ts";
import { SongError } from "../song/model.ts";
import type { DocumentFiles } from "../studio/documentFiles.ts";
import { startStudio } from "./startStudio.tsx";

const token = location.hash.slice(1);
if (!token) throw new Error("Open the desktop window to use this page.");

async function request(path: string, body?: string | Blob) {
  const response = await fetch("/desktop/" + path, {
    method: "POST", headers: { "X-Studio-Window": token }, body,
  });
  if (!response.ok) throw new SongError("storage", await response.text());
  return response.json();
}

declare global {
  interface Window {
    studioTitle?(key: string, title: string): Promise<null>;
    studioQuit?(key: string): Promise<null>;
  }
}

const files: DocumentFiles = {
  window: {
    setTitle: (title) => { void window.studioTitle?.(token, title); },
    onCloseRequest(handler) {
      window.addEventListener("studio-close", handler);
      return () => window.removeEventListener("studio-close", handler);
    },
    quit: () => { void window.studioQuit?.(token); },
  },
  async open() {
    const file = await request("open");
    return file && { id: file.id, name: file.name, song: parseSong(file.json) };
  },
  save(song, current) {
    return request(current ? "save?id=" + current.id : "save", serialiseSong(song));
  },
};

// A loop export can give two WAV files. Show only one save dialog at a time.
let pending = Promise.resolve();
function queue(path: string, body: string | Blob) {
  pending = pending.then(() => request(path, body)).catch((error) => alert(error.message));
}

// Reloading the webview also revokes access. The worker owns the actual gate.
await request("agents", "stop");
let disconnect: (() => void) | undefined;
const theme = await request("theme");
const { session, renderAudio } = startStudio({
  library: files,
  themeStorage: { getItem: () => theme, setItem: (_, value) => queue("theme", value) },
  saveFile: (name, content) => queue("audio?title=" + encodeURIComponent(name.replace(/\.wav$/, "")), content),
  agentControl: {
    enabled: false,
    async setEnabled(value) {
      this.enabled = await request("agents", value ? "start" : "stop");
      disconnect?.();
      disconnect = this.enabled ? startPageLink(createToolRunner(session, renderAudio, null)) : undefined;
    },
  },
  agentUrl: new URL(MCP_PATH, location.href).href,
  goHome: null,
});
