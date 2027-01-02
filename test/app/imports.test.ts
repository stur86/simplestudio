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

test("only the standalone and desktop pages import the connection for agents", async () => {
  const users = await importers(/\/agent\/|\/standaloneStudio\.tsx$/);
  const pages = users.filter((path) => !/^(agent|server)\/|^server\.ts$/.test(path));
  expect(pages).toEqual(["app/desktopStudio.tsx", "app/standaloneStudio.tsx"]);
});

test("the desktop page builds without browser storage or autosave", async () => {
  const result = await Bun.build({ entrypoints: [`${SRC}/app/desktopStudio.tsx`], target: "browser" });
  expect(result.success).toBe(true);
  const js = result.outputs.find((file) => file.path.endsWith(".js"));
  expect(js).toBeDefined();
  const text = await js!.text();
  expect(text).not.toContain("localStorage");
  expect(text).not.toContain("simplestudio.song");
});

test("only the entry points of the studio choose where the saved songs are", async () => {
  expect(await importers(/\/browserLibrary\.ts$/)).toEqual(["app/siteStudio.tsx", "app/standaloneStudio.tsx"]);
});

/** The pages of the book, as paths from the root of the project. */
async function bookPages(): Promise<string[]> {
  return (await Array.fromAsync(new Glob("book/*.html").scan(`${SRC}/..`))).sort();
}

/** Read a file of the project. */
const read = (path: string) => Bun.file(`${SRC}/../${path}`).text();

test("each page loads one style sheet, because the dev server changes the order of several", async () => {
  const start = await read("src/app/startStudio.tsx");
  expect(start.match(/import "[^"]*\.css"/g)).toEqual(['import "./main.css"']);
  for (const page of ["index.html", "tutorial.html", ...(await bookPages())]) {
    expect((await read(page)).match(/rel="stylesheet"/g)).toHaveLength(1);
  }
  for (const [page, entry] of [["studio.html", "siteStudio"], ["standalone.html", "standaloneStudio"], ["desktop.html", "desktopStudio"]]) {
    const html = await read(page!);
    expect(html).not.toContain('rel="stylesheet"');
    expect(html).toContain(`./src/app/${entry}.tsx`);
    expect(await read(`src/app/${entry}.tsx`)).not.toContain(".css");
  }
  expect(await read("src/app/book.tsx")).not.toContain(".css");
});

test("each page of the book is on the server and in the contents, and its links go to a page", async () => {
  const pages = await bookPages();
  const server = await read("src/siteServer.ts");
  const contents = await read("tutorial.html");
  expect(pages.length).toBeGreaterThan(10);
  for (const page of pages) {
    expect(server).toContain(`"/${page}": `);
    expect(contents).toContain(`href="./${page}"`);
    for (const [, link] of (await read(page)).matchAll(/href="\.\/([^"]+)"/g)) {
      expect(pages).toContain(`book/${link}`);
    }
  }
});

test("the homepage has a link to each page of the book", async () => {
  const home = await read("index.html");
  for (const page of await bookPages()) expect(home).toContain(`href="./${page}"`);
});

test("the homepage and each page of the book have the copyright notice in the footer", async () => {
  for (const page of ["index.html", "tutorial.html", ...(await bookPages())]) {
    const footer = (await read(page)).match(/<footer[^]*<\/footer>/)?.[0];
    expect(footer, page).toContain("© 2026 Simone Sturniolo. Made with Bun and Claude.");
  }
});
