// Finds the Chromium that the scripts use.

import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Find the browser: CHROMIUM_PATH, else the newest one that Playwright installed. */
export function findChromium(): string {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  const root = join(homedir(), ".cache/ms-playwright");
  const revision = (folder: string) => Number(folder.slice("chromium-".length));
  const path = (existsSync(root) ? readdirSync(root) : [])
    .filter((folder) => /^chromium-\d+$/.test(folder))
    .sort((a, b) => revision(b) - revision(a))
    .map((folder) => join(root, folder, "chrome-linux64/chrome"))
    .find((file) => existsSync(file));
  if (!path) throw new Error(`No Chromium in ${root}. Set CHROMIUM_PATH.`);
  return path;
}
