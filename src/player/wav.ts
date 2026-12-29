// Sound as a WAV file: a short header, then the samples as 16-bit integers. Also measures such files.

import type { Audio } from "./renderSong.ts";

const HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;
const LARGEST_SAMPLE = 0x7fff;

/** Write one channel of sound as a WAV file. Samples outside -1..1 are cut to that range. */
export function encodeWav({ samples, sampleRate }: Audio): ArrayBuffer {
  const dataBytes = samples.length * BYTES_PER_SAMPLE;
  const file = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(file);

  writeText(view, 0, "RIFF");
  view.setUint32(4, file.byteLength - 8, true);
  writeText(view, 8, "WAVEfmt ");
  view.setUint32(16, 16, true); // Bytes in this part of the header.
  view.setUint16(20, 1, true); // Integers without compression.
  view.setUint16(22, 1, true); // Channels.
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * BYTES_PER_SAMPLE, true); // Bytes in one second.
  view.setUint16(32, BYTES_PER_SAMPLE, true);
  view.setUint16(34, 8 * BYTES_PER_SAMPLE, true);
  writeText(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  samples.forEach((sample, index) => {
    const limited = Math.min(1, Math.max(-1, sample));
    const offset = HEADER_BYTES + index * BYTES_PER_SAMPLE;
    view.setInt16(offset, Math.round(limited * LARGEST_SAMPLE), true);
  });
  return file;
}

/** Write text with one byte for each character. */
function writeText(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

/** How loud a sound is. */
export interface Loudness {
  seconds: number;
  /** Highest level, 0..1. */
  peak: number;
  /** Mean level (RMS), in dB below the full level. Null for silence. */
  meanDb: number | null;
}

/**
 * Measure a WAV file from `encodeWav`, or a part of it.
 *
 * @param from - Start of the part, in seconds.
 * @param to - End of the part. The end of the file is possibly earlier.
 */
export function measureWav(wav: Uint8Array, from = 0, to = Infinity): Loudness {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  const sampleRate = view.getUint32(24, true);
  const total = (wav.byteLength - HEADER_BYTES) / BYTES_PER_SAMPLE;
  const first = Math.min(total, Math.round(from * sampleRate));
  const last = Math.min(total, Math.round(to * sampleRate));
  let peak = 0;
  let sum = 0;
  for (let index = first; index < last; index++) {
    const sample = Math.abs(view.getInt16(HEADER_BYTES + index * BYTES_PER_SAMPLE, true) / LARGEST_SAMPLE);
    peak = Math.max(peak, sample);
    sum += sample * sample;
  }
  return {
    seconds: Number(((last - first) / sampleRate).toFixed(2)),
    peak: Number(peak.toFixed(3)),
    meanDb: sum === 0 ? null : Number((10 * Math.log10(sum / (last - first))).toFixed(1)),
  };
}
