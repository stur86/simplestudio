// Names for the files of a song.

/** Make a file name from a title, without the characters that some systems do not permit. */
export function fileNameFor(title: string, extension: string): string {
  const name = title.replace(/[^\p{L}\p{N} _-]/gu, "").trim();
  return `${name || "song"}.${extension}`;
}
