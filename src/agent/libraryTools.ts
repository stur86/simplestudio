// The tools of an agent for the songs that are saved under names.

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
  if (!canDiscard && !(await isSaved(session, library))) {
    throw new ToolError(
      "The open song has changes that are not saved. Use save_song first. If the user does not " +
        "want to keep them, use `discard_changes`.",
    );
  }
  session.replaceSong(song, name);
  session.tell(`Agent: opened "${name}".`);
  return { opened: name };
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
