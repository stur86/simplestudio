// Tests the downloads of the homepage: the buttons, and the zip files.
import { expect, test } from "bun:test";
import { crc32, inflateRawSync } from "node:zlib";
import { DOWNLOADS, RELEASE_URL, zipProgram } from "../../scripts/build-downloads.ts";

test("the homepage has a button for each program, and no other downloads", async () => {
  const home = await Bun.file(`${import.meta.dir}/../../index.html`).text();
  const links = [...home.matchAll(/href="([^"]+\.zip)"/g)].map(([, link]) => link!);
  expect(links.sort()).toEqual(DOWNLOADS.map(({ zip }) => RELEASE_URL + zip).sort());
});

test("the homepage tells the version in package.json, which is also the tag of the release", async () => {
  const root = `${import.meta.dir}/../..`;
  const { version } = await Bun.file(`${root}/package.json`).json();
  const home = await Bun.file(`${root}/index.html`).text();
  expect(home).toContain(`The newest version is <strong>${version}</strong>.`);
});

test("the release workflow starts each program", async () => {
  const workflow = await Bun.file(`${import.meta.dir}/../../.github/workflows/release.yml`).text();
  const started = [...workflow.matchAll(/zip: (simple-studio[\w-]+)/g)].map(([, name]) => `${name}.zip`);
  expect(started.sort()).toEqual(DOWNLOADS.map(({ zip }) => zip as string).sort());
});

test("a zip file has the program, and the permission to run it", async () => {
  const data = Buffer.from("a program ".repeat(100));
  const zip = Buffer.from(await zipProgram("simple-studio", data));

  // The end of the file tells where the entry is, and the entry where the data is.
  const end = zip.length - 22;
  expect(zip.toString("latin1", end, end + 4)).toBe("PK\x05\x06");
  const entry = zip.readUInt32LE(end + 16);
  expect(zip.toString("latin1", entry, entry + 4)).toBe("PK\x01\x02");
  expect(entry + zip.readUInt32LE(end + 12)).toBe(end);
  expect(zip.toString("latin1", entry + 46, end)).toBe("simple-studio");
  expect(zip.readUInt32LE(entry + 38) >>> 16).toBe(0o100755);
  expect(zip.readUInt32LE(entry + 16)).toBe(crc32(data));

  const start = 30 + "simple-studio".length;
  expect(zip.readUInt32LE(entry + 20)).toBe(entry - start);
  expect(inflateRawSync(zip.subarray(start, entry)).equals(data)).toBe(true);
});
