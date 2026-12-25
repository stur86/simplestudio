// What a drag in the section lane would do, and the commands that do it. No screen
// code: the lane, the preview and the session all use the same answer.

import { findById } from "../song/checks.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { barTicks, checkPlacement, placementAt } from "../song/query.ts";
import type { FlatChord, FlatNote } from "../song/query.ts";

/**
 * What a drag does: "create" makes a new section, "link" places a linked copy, and
 * "independent" places a copy that is a section of its own.
 */
export type DropMode = "create" | "move" | "link" | "independent";

/** The result that a drag would have if the user released the pointer now. */
export interface SectionDrop {
  mode: DropMode;
  /** First bar, from 0. */
  bar: number;
  /** Length in bars. */
  bars: number;
  /** In song order. */
  trackIds: string[];
  /** The dragged section; null for "create". */
  sectionId: string | null;
  /** The dragged copy; null for "create". */
  placementId: string | null;
  /** Why the drop is not possible; null if it is. */
  problem: "overlap" | "outside-song" | null;
  /** Free notes that the drop would replace. Empty if there is a problem. */
  covered: FlatNote[];
  /** Free chords that the drop would replace. Empty if there is a problem. */
  coveredChords: FlatChord[];
}

/** One bar of one track. */
export interface LanePoint {
  /** From 0. It can be outside the song. */
  bar: number;
  trackId: string;
}

/** Choose what a drag of a section does. Shift wins over Ctrl and Cmd. */
export function dropMode(keys: {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}): Exclude<DropMode, "create"> {
  if (keys.shiftKey) return "link";
  return keys.ctrlKey || keys.metaKey ? "independent" : "move";
}

/**
 * Tell what a drag between two places would make: a new section with all bars and
 * all tracks between them, both ends included.
 *
 * @throws SongError "not-found" for an unknown track.
 */
export function createDrop(song: Song, from: LanePoint, to: LanePoint): SectionDrop {
  // A pointer outside the song means the nearest bar in it.
  const fromBar = limit(from.bar, song.bars - 1);
  const toBar = limit(to.bar, song.bars - 1);
  const bar = Math.min(fromBar, toBar);
  const bars = Math.abs(toBar - fromBar) + 1;
  const trackIds = trackIdsBetween(song, from.trackId, to.trackId);
  return {
    mode: "create",
    bar,
    bars,
    trackIds,
    sectionId: null,
    placementId: null,
    problem: hasPlacementIn(song, trackIds, bar, bars) ? "overlap" : null,
    // The notes go into the new section, so it replaces none.
    covered: [],
    coveredChords: [],
  };
}

/**
 * Tell what a drag of a section to a bar would do.
 *
 * @param bar - The new first bar. It is limited so that the section is in the song.
 * @throws SongError "not-found" for an unknown placement.
 */
export function placeDrop(
  song: Song,
  placementId: string,
  bar: number,
  mode: Exclude<DropMode, "create">,
): SectionDrop {
  const { sectionId } = findById(song.placements, placementId, "placement");
  const section = findById(song.sections, sectionId, "section");
  const limitedBar = limit(bar, song.bars - section.bars);
  // A copy leaves the original where it is, so only a move can use its bars.
  const ignoredId = mode === "move" ? placementId : undefined;
  return {
    mode,
    bar: limitedBar,
    bars: section.bars,
    trackIds: section.parts.map(({ trackId }) => trackId),
    sectionId,
    placementId,
    ...checkPlacement(song, sectionId, limitedBar, ignoredId),
  };
}

/**
 * Give the commands that do a drop. There are none if it has a problem, or if a move
 * ends where it began.
 *
 * @param newId - Makes the ids of a new section and a new copy.
 * @returns The commands, and the copy to select after them. Without commands that is
 *   the dragged copy.
 */
export function dropCommands(
  song: Song,
  drop: SectionDrop,
  newId: () => string,
): { commands: SongCommand[]; placementId: string | null } {
  const unchanged = { commands: [], placementId: drop.placementId };
  if (drop.problem) return unchanged;
  if (drop.mode === "create") return createCommands(drop, newId);

  const dragged = findById(song.placements, drop.placementId ?? "", "placement");
  if (drop.mode !== "move") return copyCommands(drop, dragged.sectionId, newId);
  if (drop.bar === dragged.bar) return unchanged;
  const move: SongCommand = {
    type: "movePlacement",
    placementId: dragged.id,
    bar: drop.bar,
    ...replaceOption(drop),
  };
  return { commands: [move], placementId: dragged.id };
}

/** Limit a bar to 0..`last`. It is 0 if `last` is negative. */
function limit(bar: number, last: number): number {
  return Math.max(0, Math.min(bar, last));
}

/** List the tracks from one to another, both included, in song order. */
function trackIdsBetween(song: Song, trackIdA: string, trackIdB: string): string[] {
  const indexA = song.tracks.indexOf(findById(song.tracks, trackIdA, "track"));
  const indexB = song.tracks.indexOf(findById(song.tracks, trackIdB, "track"));
  return song.tracks
    .slice(Math.min(indexA, indexB), Math.max(indexA, indexB) + 1)
    .map(({ id }) => id);
}

/** Tell if a section is in a range of bars on one of the tracks. */
function hasPlacementIn(song: Song, trackIds: string[], bar: number, bars: number): boolean {
  const ticks = Array.from({ length: bars }, (_, index) => (bar + index) * barTicks(song));
  return trackIds.some((trackId) => ticks.some((tick) => placementAt(song, trackId, tick)));
}

/** Give the command that makes a new section, and its first copy. */
function createCommands(
  { trackIds, bar, bars }: SectionDrop,
  newId: () => string,
): { commands: SongCommand[]; placementId: string } {
  const sectionId = newId();
  const placementId = newId();
  return {
    commands: [{ type: "createSection", sectionId, placementId, trackIds, bar, bars }],
    placementId,
  };
}

/** Give the commands that place a linked or an independent copy, and that copy. */
function copyCommands(
  drop: SectionDrop,
  sectionId: string,
  newId: () => string,
): { commands: SongCommand[]; placementId: string } {
  const placementId = newId();
  const commands: SongCommand[] = [
    { type: "placeSection", placementId, sectionId, bar: drop.bar, ...replaceOption(drop) },
  ];
  if (drop.mode === "independent") {
    commands.push({ type: "makeIndependent", placementId, sectionId: newId() });
  }
  return { commands, placementId };
}

/** Permit a command to remove notes and chords only if the drop showed that it covers some. */
function replaceOption({ covered, coveredChords }: SectionDrop): { replace?: true } {
  return covered.length + coveredChords.length > 0 ? { replace: true } : {};
}
