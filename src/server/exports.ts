// The sound files and song files that agents ask for, and the song files that they open.

import { mkdir, readdir, rm } from "node:fs/promises";
import { extname, isAbsolute, join } from "node:path";
import { fileNameFor } from "../song/fileName.ts";

/** The number of files of each type that stay. A sound file has some megabytes. */
const MAX_FILES = 20;

/** A song file is far smaller than this. */
const MAX_SONG_BYTES = 32 * 1024 * 1024;

/** The start of the names of the files that this module writes: the time, so names sort by age. */
const OWN_FILE = /^\d{8}-\d{9} /;

/**
 * Write a file into a folder, and remove the oldest ones of the same type there. Thus many sound
 * files never remove a song file.
 *
 * @returns The path of the file.
 */
export async function saveExport(
  folder: string,
  title: string,
  extension: "wav" | "json",
  content: Uint8Array | string,
  now = new Date(),
): Promise<string> {
  await mkdir(folder, { recursive: true });
  const time = now.toISOString().replace(/[-:.Z]/g, "").replace("T", "-");
  const path = join(folder, `${time} ${fileNameFor(title, extension)}`);
  await Bun.write(path, content);
  const isSameType = (name: string) => OWN_FILE.test(name) && name.endsWith(`.${extension}`);
  const files = (await readdir(folder)).filter(isSameType).sort();
  await Promise.all(files.slice(0, -MAX_FILES).map((name) => rm(join(folder, name), { force: true })));
  return path;
}

/**
 * Read a song file for an agent. The page checks its content.
 *
 * @throws Error with a text for the agent.
 */
export async function readSongFile(path: string): Promise<string> {
  // The agent does not know the folder of the server, so a short path would be a guess.
  if (!isAbsolute(path)) throw new Error("Give the full path of the file.");
  if (extname(path).toLowerCase() !== ".json") throw new Error("A song file has a name that ends with .json.");
  const file = Bun.file(path);
  if (!(await file.exists())) {
    throw new Error(`The server cannot find the file "${path}". If it is on another system, give its text as \`json\`.`);
  }
  if (file.size > MAX_SONG_BYTES) throw new Error("The file is too large for a song.");
  return file.text();
}
