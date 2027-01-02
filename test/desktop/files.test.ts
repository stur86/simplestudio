import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopFiles } from "../../src/desktop/files.ts";
import { createSong } from "../../src/song/commands.ts";
import { serialiseSong } from "../../src/song/file.ts";

let dir: string;
let path: string;
let files: ReturnType<typeof desktopFiles>;
const choices: (string | null)[] = [];
const song = serialiseSong(createSong({ title: "First" }));
const edit = serialiseSong(createSong({ title: "Edited" }));

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "studio-files-"));
  path = join(dir, "My song.json");
  choices.length = 0;
  files = desktopFiles(join(dir, "settings", "theme"), async () => choices.shift() ?? null);
});
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

function send(action: string, body?: string) {
  return files(new Request("http://localhost/desktop/" + action, { method: "POST", body }));
}

test("Open returns a document handle and Save updates only the selected path", async () => {
  await writeFile(path, song);
  choices.push(path);
  const file = await (await send("open")).json();
  expect(file.json).toBe(song);
  expect(file.name).toBe("My song.json");
  expect((await send("save?id=" + file.id, edit)).ok).toBe(true);
  expect(await readFile(path, "utf8")).toBe(edit);
  expect(await readdir(dir)).toEqual(["My song.json"]);
});

test("Save as writes a new file and cancelling the next dialog changes nothing", async () => {
  choices.push(path, null, null);
  const file = await (await send("save", song)).json();
  expect(file.name).toBe("My song.json");
  expect(await (await send("save", edit)).json()).toBeNull();
  expect(await (await send("open")).json()).toBeNull();
  expect(await readFile(path, "utf8")).toBe(song);
});

test("the page cannot supply a path or overwrite a song with invalid data", async () => {
  choices.push(path);
  const file = await (await send("save", song)).json();
  expect((await send("save?id=" + encodeURIComponent(path), edit)).ok).toBe(false);
  expect((await send("save?id=" + file.id, "bad")).ok).toBe(false);
  expect(await readFile(path, "utf8")).toBe(song);
});

test("theme is saved independently of songs", async () => {
  expect(await (await send("theme")).json()).toBe("System");
  expect((await send("theme", "Dark")).ok).toBe(true);
  expect(await readFile(join(dir, "settings", "theme"), "utf8")).toBe("Dark");
  expect(await (await send("theme")).json()).toBe("Dark");
});
