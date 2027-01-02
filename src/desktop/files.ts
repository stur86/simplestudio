// The webview can only write to paths selected in native dialogs.
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { readSongFile } from "../server/exports.ts";
import { fileNameFor } from "../song/fileName.ts";
import { parseSong } from "../song/file.ts";
import { chooseFile } from "./dialog.ts";

/** Keep the existing document intact if writing the new one fails. */
async function write(path: string, data: string | Uint8Array): Promise<void> {
  const temp = join(dirname(path), ".studio-" + crypto.randomUUID());
  try {
    await writeFile(temp, data, { flag: "wx", mode: 0o600 });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

export function desktopFiles(settings: string, choose = chooseFile) {
  const paths = new Map<string, string>();
  function remember(path: string) {
    const id = crypto.randomUUID();
    paths.set(id, path);
    return { id, name: basename(path) };
  }

  return async (request: Request): Promise<Response> => {
    try {
      const url = new URL(request.url);
      switch (url.pathname) {
        case "/desktop/theme": {
          const theme = await request.text();
          if (!theme) {
            const saved = await readFile(settings, "utf8").catch(() => "System");
            return Response.json(saved);
          }
          if (!["System", "Light", "Dark"].includes(theme)) throw new Error("Unknown theme.");
          await mkdir(dirname(settings), { recursive: true });
          await write(settings, theme);
          return Response.json(theme);
        }
        case "/desktop/open": {
          const path = await choose();
          if (!path) return Response.json(null);
          const json = await readSongFile(path);
          parseSong(json);
          return Response.json({ ...remember(path), json });
        }
        case "/desktop/save": {
          const json = await request.text();
          const song = parseSong(json);
          const id = url.searchParams.get("id");
          if (id !== null) {
            const path = paths.get(id);
            if (!path) throw new Error("Choose Save as to select the file again.");
            await write(path, json);
            return Response.json({ id, name: basename(path) });
          }
          const path = await choose(fileNameFor(song.title, "json"));
          if (!path) return Response.json(null);
          await write(path, json);
          return Response.json(remember(path));
        }
        case "/desktop/audio": {
          const bytes = await request.bytes();
          const path = await choose(fileNameFor(url.searchParams.get("title") ?? "", "wav"));
          if (path) await write(path, bytes);
          return Response.json(null);
        }
        default: return new Response(null, { status: 404 });
      }
    } catch (error) {
      return new Response(error instanceof Error ? error.message : String(error), { status: 400 });
    }
  };
}
