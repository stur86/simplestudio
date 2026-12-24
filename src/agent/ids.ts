// Short ids for an agent, and the search for the part of a song that an id names.

import { ToolError } from "./toolError.ts";
import type { NoteRef } from "../editor/edits.ts";
import type { Instrument } from "../instruments/model.ts";
import type { Placement, Section, Song, Track } from "../song/model.ts";
import { flattenSong } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";

/** The ids that this program makes: 32 digits. */
const LONG_ID = /^[0-9a-f]{32}$/;
const SHORT_LENGTH = 10;

/**
 * Shorten an id, because an agent reads many of them and long ones cost time. Ids from
 * other sources stay as they are. Some ids have two parts, with "~" between them.
 */
export function shortId(id: string): string {
  const parts = id.split("~");
  return parts.map((part) => (LONG_ID.test(part) ? part.slice(0, SHORT_LENGTH) : part)).join("~");
}

/** Give the id of a note in one copy of a section, or of a free note. */
export function noteRefId({ noteId, placementId }: NoteRef): string {
  return placementId === null ? shortId(noteId) : `${shortId(noteId)}@${shortId(placementId)}`;
}

/** Find a track by its id. */
export function findTrack(song: Song, id: string): Track {
  return findOne(song.tracks, id, "track");
}

/** Find an instrument by its id or its name. */
export function findInstrument(song: Song, idOrName: string): Instrument {
  return findOne(song.instruments, idOrName, "instrument", ({ name }) => name);
}

/** Find a section by its id or its name. */
export function findSection(song: Song, idOrName: string): Section {
  return findOne(song.sections, idOrName, "section", ({ name }) => name);
}

/** Find a copy of a section by its id. */
export function findCopy(song: Song, id: string): Placement {
  return findOne(song.placements, id, "copy of a section");
}

/** Find notes by their ids, in the same order. */
export function findNotes(song: Song, ids: readonly string[]): FlatNote[] {
  const notesById = new Map<string, FlatNote[]>();
  for (const note of flattenSong(song)) {
    // The full id is also correct, if it is different.
    for (const id of new Set([noteRefId(note), note.key])) {
      notesById.set(id, [...(notesById.get(id) ?? []), note]);
    }
  }
  return ids.map((id) => onlyOne(notesById.get(id) ?? [], id, "note"));
}

/** Find the one part with an id, or else the one with a name. Capitals do not count in a name. */
function findOne<T extends { id: string }>(
  parts: readonly T[],
  idOrName: string,
  kind: string,
  nameOf?: (part: T) => string,
): T {
  const byId = parts.filter(({ id }) => id === idOrName || shortId(id) === idOrName);
  if (byId.length > 0 || !nameOf) return onlyOne(byId, idOrName, kind);
  const name = idOrName.toLowerCase();
  return onlyOne(parts.filter((part) => nameOf(part).toLowerCase() === name), idOrName, kind);
}

/** Give the only part of a list, or tell the agent why that is not possible. */
function onlyOne<T>(parts: readonly T[], wanted: string, kind: string): T {
  const [first, second] = parts;
  if (first === undefined) throw new ToolError(`There is no ${kind} "${wanted}" in the song.`);
  if (second !== undefined) throw new ToolError(`More than one ${kind} is "${wanted}". Use an id.`);
  return first;
}
