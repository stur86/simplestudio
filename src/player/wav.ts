// Sound as a WAV file: a short header, then the samples as 16-bit integers.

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
