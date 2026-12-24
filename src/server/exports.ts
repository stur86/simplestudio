// The sound files that agents ask for.

import { mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileNameFor } from "../song/fileName.ts";

/** The number of files that stay. Each has some megabytes. */
const MAX_FILES = 20;

/** The names of the files that this module writes: the time first, so names sort by age. */
const OWN_FILE = /^\d{8}-\d{9} .*\.wav$/;

const HEADER_BYTES = 44;

/** Write a WAV file into a folder, and remove the oldest ones there. Gives its path. */
export async function saveExport(
  folder: string,
  title: string,
  wav: Uint8Array,
  now = new Date(),
): Promise<string> {
  await mkdir(folder, { recursive: true });
  const time = now.toISOString().replace(/[-:.Z]/g, "").replace("T", "-");
  const path = join(folder, `${time} ${fileNameFor(title, "wav")}`);
  await Bun.write(path, wav);
  const files = (await readdir(folder)).filter((name) => OWN_FILE.test(name)).sort();
  await Promise.all(files.slice(0, -MAX_FILES).map((name) => rm(join(folder, name), { force: true })));
  return path;
}

/** Measure a WAV file from `encodeWav`. */
export function measureWav(wav: Uint8Array): {
  seconds: number;
  /** Highest level, 0..1. */
  peak: number;
  /** Mean level (RMS), in dB below the full level. */
  meanDb: number;
} {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const sampleRate = view.getUint32(24, true);
  const count = (wav.byteLength - HEADER_BYTES) / 2;
  let peak = 0;
  let sum = 0;
  for (let offset = HEADER_BYTES; offset < wav.byteLength; offset += 2) {
    const sample = Math.abs(view.getInt16(offset, true) / 0x7fff);
    peak = Math.max(peak, sample);
    sum += sample * sample;
  }
  return {
    seconds: Number((count / sampleRate).toFixed(2)),
    peak: Number(peak.toFixed(3)),
    meanDb: Number((10 * Math.log10(sum / count)).toFixed(1)),
  };
}
