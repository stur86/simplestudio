// The tools of an agent for saved songs, and for songs from the text of a file.

import type { Session } from "../session/session.ts";
import { parseSong, serialiseSong } from "../song/file.ts";
import type { SongLibrary } from "../song/library.ts";
import type { Song } from "../song/model.ts";
import { ToolError } from "./toolError.ts";
import type { ToolArgs } from "./tools.ts";

/** List the saved songs, the newest first. */
export async function listSongs(session: Session, library: SongLibrary): Promise<object> {
  const { savedName } = session.getState();
  const songs = await library.list();
  return {
    songs: songs.map(({ name, savedAt }) => ({
      name,
      saved_at: savedAt === null ? null : new Date(savedAt).toISOString(),
      ...(name === savedName && { is_open: true }),
    })),
  };
}

/** Save the open song under a name. */
export async function saveSong(
  session: Session,
  library: SongLibrary,
  { name: wanted, replace = false }: ToolArgs<"save_song">,
): Promise<object> {
  const { savedName } = session.getState();
  const name = (wanted ?? savedName ?? "").trim();
  if (name === "") throw new ToolError("The song has no saved name yet. Give a name.");
  if (name !== savedName && !replace && (await library.list()).some((other) => other.name === name)) {
    throw new ToolError(`There is already another saved song "${name}". Use another name, or \`replace\`.`);
  }
  await library.save(name, session.getSong());
  session.setSavedName(name);
  session.tell(`Agent: saved the song as "${name}".`);
  return { saved_as: name };
}

/** Open a saved song in place of the open one, if nothing is lost. */
export async function openSong(
  session: Session,
  library: SongLibrary,
  { name, discard_changes: canDiscard = false }: ToolArgs<"open_song">,
): Promise<object> {
  // First, so that a wrong name is the first error.
  const song = await library.load(name);
  if (!canDiscard) await checkSaved(session, library);
  session.replaceSong(song, name);
  session.tell(`Agent: opened "${name}".`);
  return { opened: name };
}

/** Delete a saved song. The open song stays open, also if it is the deleted one. */
export async function deleteSong(
  session: Session,
  library: SongLibrary,
  { name }: ToolArgs<"delete_song">,
): Promise<object> {
  // The library says nothing about a wrong name.
  if (!(await library.list()).some((song) => song.name === name)) {
    throw new ToolError(`There is no saved song "${name}". Use the exact name from list_songs.`);
  }
  await library.remove(name);
  const isOpen = session.getState().savedName === name;
  if (isOpen) session.setSavedName(null);
  session.tell(`Agent: deleted the saved song "${name}".`);
  return { deleted: name, ...(isOpen && { note: "This song is still open, but it is not saved now." }) };
}

/** Tell how full the place of the saved songs is. */
export async function checkStorage(library: SongLibrary): Promise<object> {
  const { used, limit, songs } = await library.measure();
  return {
    used_kb: kilobytes(used),
    limit_kb: kilobytes(limit),
    free_kb: kilobytes(Math.max(0, limit - used)),
    songs: songs.map(({ name, size }) => ({ name, kb: kilobytes(size) })),
  };
}

/** Give a size in kB, with one decimal. */
function kilobytes(size: number): number {
  return Math.round((size / 1024) * 10) / 10;
}

/** Open a song from the text of a file, if nothing is lost. */
export async function importSong(
  session: Session,
  library: SongLibrary | null,
  { json, discard_changes: canDiscard = false }: ToolArgs<"import_song">,
): Promise<object> {
  // The server puts the content of `file` here.
  if (json === undefined) throw new ToolError("Give `file` or `json`.");
  const song = parseSong(json);
  if (!canDiscard) await checkSaved(session, library);
  // It has no saved name, so that a save cannot go over another song.
  session.replaceSong(song);
  session.tell(`Agent: opened the song "${song.title}" from a file.`);
  return { opened: song.title, tracks: song.tracks.length, bars: song.bars };
}

/** Refuse to go on if changes of the open song would be lost. */
async function checkSaved(session: Session, library: SongLibrary | null): Promise<void> {
  if (!library) {
    if (session.getSong().tracks.length === 0) return;
    throw new ToolError("Export the open song first or explicitly allow discard_changes.");
  }
  if (await isSaved(session, library)) return;
  throw new ToolError(
    "The open song has changes that are not saved. Use save_song first. If the user does not " +
      "want to keep them, use `discard_changes`.",
  );
}

/** Tell if the open song is empty, or equal to its saved copy. */
async function isSaved(session: Session, library: SongLibrary): Promise<boolean> {
  const song = session.getSong();
  if (song.tracks.length === 0) return true;
  const { savedName } = session.getState();
  if (savedName === null) return false;
  // The user can have deleted the copy.
  const saved = await library.load(savedName).catch(() => null);
  return saved !== null && textOf(saved) === textOf(session.getSong());
}

/** Give a text that is the same for equal songs. The order of the fields changes when a song is read. */
function textOf(song: Song): string {
  return serialiseSong(parseSong(serialiseSong(song)));
}
