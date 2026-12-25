// Builds the standalone program for each type of computer: `bun run build:downloads`. Each one is
// a zip file in `dist/downloads`. The release workflow puts them in a release on GitHub, and the
// homepage links to the newest one.

import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { crc32, deflateRaw } from "node:zlib";
import { withIcon } from "./windows-icon.ts";

const ROOT = join(import.meta.dir, "..");
const FOLDER = join(ROOT, "dist/downloads");
/** The icon of the pages, as an image of 256 by 256 pixels. */
const ICON_FILE = join(import.meta.dir, "windows-icon.png");

/** The address of the files of the newest release. */
export const RELEASE_URL = "https://github.com/stur86/simplestudio/releases/latest/download/";

/** The programs that the homepage offers. The target is the name that Bun has for the computer. */
export const DOWNLOADS = [
  { zip: "simple-studio-windows.zip", target: "bun-windows-x64", program: "simple-studio.exe" },
  { zip: "simple-studio-mac-apple.zip", target: "bun-darwin-arm64", program: "simple-studio" },
  { zip: "simple-studio-mac-intel.zip", target: "bun-darwin-x64", program: "simple-studio" },
  { zip: "simple-studio-linux.zip", target: "bun-linux-x64", program: "simple-studio" },
  { zip: "simple-studio-linux-arm.zip", target: "bun-linux-arm64", program: "simple-studio" },
] as const;

/**
 * Put one program in a zip file. The file keeps the permission to run it, which macOS and
 * Linux need. It is made here because not all computers have a `zip` command.
 */
export async function zipProgram(name: string, data: Uint8Array): Promise<Uint8Array> {
  const packed = await promisify(deflateRaw)(data);
  const nameBytes = Buffer.from(name);

  // The fields that the two headers of the file have in common.
  const shared = Buffer.alloc(26);
  shared.writeUInt16LE(20, 0); // The version that a reader needs.
  shared.writeUInt16LE(8, 4); // The method: deflate.
  shared.writeUInt16LE(0x21, 8); // 1 January 1980, so that equal programs give equal files.
  shared.writeUInt32LE(crc32(data), 10);
  shared.writeUInt32LE(packed.length, 14);
  shared.writeUInt32LE(data.length, 18);
  shared.writeUInt16LE(nameBytes.length, 22);

  const local = Buffer.concat([Buffer.from("PK\x03\x04"), shared, nameBytes]);
  const more = Buffer.alloc(14);
  more.writeUInt32LE((0o100755 << 16) >>> 0, 6); // A file that all users can run.
  const madeBy = Buffer.from([20, 3]); // Unix, else the permission has no effect.
  const entry = Buffer.concat([Buffer.from("PK\x01\x02"), madeBy, shared, more, nameBytes]);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(entry.length, 12);
  end.writeUInt32LE(local.length + packed.length, 16);
  return Buffer.concat([local, packed, entry, end]);
}

/** Build one program, and write its zip file. */
async function buildDownload(folder: string, download: (typeof DOWNLOADS)[number]): Promise<void> {
  const { zip, target, program } = download;
  const file = join(folder, target, program);
  // The same command as for this computer. The last value of an option counts.
  const build = Bun.spawn(["bun", "run", "build:app", `--target=${target}`, `--outfile=${file}`], {
    cwd: ROOT,
    stdout: "ignore",
    stderr: "pipe",
  });
  const errors = await new Response(build.stderr).text();
  if ((await build.exited) !== 0) throw new Error(`${target} does not build.\n${errors}`);
  const built = await Bun.file(file).bytes();
  const isWindows = target.startsWith("bun-windows");
  const data = await zipProgram(program, isWindows ? withIcon(built, await Bun.file(ICON_FILE).bytes()) : built);
  await Bun.write(join(FOLDER, zip), data);
  console.log(`${zip}  ${(data.length / 1e6).toFixed(0)} MB`);
}

if (import.meta.main) {
  await mkdir(join(ROOT, "dist"), { recursive: true });
  const folder = await mkdtemp(join(ROOT, "dist/downloads-"));
  try {
    await Promise.all(DOWNLOADS.map((download) => buildDownload(folder, download)));
  } finally {
    await rm(folder, { recursive: true });
  }
}
