// Tests the rule that keeps the sound engine replaceable: only the files that start a page name it.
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

test("only the files that start the studio and the book import the Web Audio engine", async () => {
  expect(await importers(/\/webAudio\.ts$/)).toEqual(["app/book.tsx", "app/startStudio.tsx"]);
});

test("outside src/engine, only the engine interface and the Web Audio engine are imported", async () => {
  const users = await importers(/engine\/(?!engine\.ts$|webAudio\.ts$)/);
  expect(users.filter((path) => !path.startsWith("engine/"))).toEqual([]);
});

test("only the standalone program imports the connection for agents", async () => {
  const users = await importers(/\/agent\/|\/standaloneStudio\.tsx$/);
  const pages = users.filter((path) => !/^(agent|server)\/|^server\.ts$/.test(path));
  expect(pages).toEqual(["app/standaloneStudio.tsx"]);
});

/** Read a file of the project. */
const read = (path: string) => Bun.file(`${SRC}/../${path}`).text();

test("each page loads one style sheet, because the dev server changes the order of several", async () => {
  const start = await read("src/app/startStudio.tsx");
  expect(start.match(/import "[^"]*\.css"/g)).toEqual(['import "./main.css"']);
  for (const page of ["index.html", "tutorial.html", "book/parts.html", "book/tempo.html", "book/drums.html"]) {
    expect((await read(page)).match(/rel="stylesheet"/g)).toHaveLength(1);
  }
  for (const [page, entry] of [["studio.html", "siteStudio"], ["standalone.html", "standaloneStudio"]]) {
    const html = await read(page!);
    expect(html).not.toContain('rel="stylesheet"');
    expect(html).toContain(`./src/app/${entry}.tsx`);
    expect(await read(`src/app/${entry}.tsx`)).not.toContain(".css");
  }
  expect(await read("src/app/book.tsx")).not.toContain(".css");
});
