// What a session must know about a song and its commands. Pure functions only.

import type { NoteRef } from "../editor/edits.ts";
import type { BarRange } from "../editor/geometry.ts";
import { placeDrop } from "../editor/sectionDrag.ts";
import type { SectionDrop } from "../editor/sectionDrag.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { nextFreeBar, placementAt } from "../song/query.ts";

/** Give the bars of a copy of a section; null if it is not in the song. */
export function barsOfPlacement(song: Song, placementId: string): BarRange | null {
  const placement = song.placements.find(({ id }) => id === placementId);
  const section = song.sections.find(({ id }) => id === placement?.sectionId);
  return placement && section ? { from: placement.bar, to: placement.bar + section.bars } : null;
}

/**
 * Give the drop that copies a section to the next place after it. Null if the section
 * would replace notes at all places, or fits at none.
 */
export function copyDropAfter(
  song: Song,
  placementId: string,
  mode: "link" | "independent",
): SectionDrop | null {
  const placement = song.placements.find(({ id }) => id === placementId);
  const bars = barsOfPlacement(song, placementId);
  if (!placement || !bars) return null;
  const bar = nextFreeBar(song, placement.sectionId, bars.to);
  if (bar === null) return null;
  const drop = placeDrop(song, placementId, bar, mode);
  // If all places have notes, `nextFreeBar` gives the first of them.
  return drop.covered.length + drop.coveredChords.length === 0 ? drop : null;
}

/**
 * Name the control that sends many quick changes, such as a slider, so that these
 * become one undo step. Null for all other commands.
 */
export function burstControl(commands: SongCommand | SongCommand[]): string | null {
  const [command, ...others] = Array.isArray(commands) ? commands : [commands];
  if (!command || others.length > 0) return null;
  if (command.type === "updateInstrument") return `instrument ${command.instrument.id}`;
  if (command.type !== "setMix" || command.volume === undefined) return null;
  // The next change of the volume replaces this one, and would lose a mute or a solo.
  const isOnlyVolume = command.muted === undefined && command.solo === undefined;
  return isOnlyVolume ? `volume ${command.trackId}` : null;
}

/**
 * Name the notes of paste commands, each in the copy of a section where it was put. A
 * note in a section is also in the other copies, which the user did not paste into.
 */
export function refsAfterPaste(song: Song, commands: readonly SongCommand[]): NoteRef[] {
  return commands.flatMap((command) => {
    if (command.type !== "addNotes") return [];
    return command.notes.map(({ id, start }) => ({
      noteId: id,
      placementId: placementAt(song, command.trackId, start)?.id ?? null,
    }));
  });
}
