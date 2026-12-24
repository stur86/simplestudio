// Tests the rule that keeps the sound engine replaceable: only the entry point names it.
import { expect, test } from "bun:test";
import { Glob } from "bun";

const SRC = `${import.meta.dir}/../../src`;

/** Files under src/ that import a module whose path matches the pattern. */
async function importers(pattern: RegExp): Promise<string[]> {
  const found: string[] = [];
  for await (const path of new Glob("**/*.{ts,tsx}").scan(SRC)) {
    const text = await Bun.file(`${SRC}/${path}`).text();
    const imports = [...text.matchAll(/(?:from|import)\s*\(?\s*"([^"]+)"/g)].map((m) => m[1]!);
    if (imports.some((specifier) => pattern.test(specifier))) found.push(path);
  }
  return found.sort();
}

test("only app/main.tsx imports the Web Audio engine", async () => {
  expect(await importers(/\/webAudio\.ts$/)).toEqual(["app/main.tsx"]);
});

test("outside src/engine, only the engine interface and the Web Audio engine are imported", async () => {
  const users = await importers(/engine\/(?!engine\.ts$|webAudio\.ts$)/);
  expect(users.filter((path) => !path.startsWith("engine/"))).toEqual([]);
});

test("each page loads one style sheet, because the dev server changes the order of several", async () => {
  const main = await Bun.file(new URL("../../src/app/main.tsx", import.meta.url)).text();
  const home = await Bun.file(new URL("../../index.html", import.meta.url)).text();
  const studio = await Bun.file(new URL("../../studio.html", import.meta.url)).text();
  expect(main.match(/import "[^"]*\.css"/g)).toEqual(['import "./main.css"']);
  expect(home.match(/rel="stylesheet"/g)).toHaveLength(1);
  expect(studio).not.toContain('rel="stylesheet"');
});
