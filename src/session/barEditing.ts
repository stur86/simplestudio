// The edits of whole bars, for the Song Map tab.

import type { BarRange } from "../editor/geometry.ts";
import { copyOfBars, nextPlaceOfBars } from "../song/barCommands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import type { Session } from "./session.ts";
import { barsOfPlacement } from "./songFacts.ts";
import type { StateKeeper } from "./stateKeeper.ts";

/** What the edits need from their session. */
export interface BarEditingOptions {
  getSong: () => Song;
  keeper: StateKeeper;
  send: Session["send"];
  newId: () => string;
}

/** The functions of a session that edit bars. */
export type BarEditing = Pick<
  Session,
  "selectBars" | "copyBars" | "cutBars" | "pasteBars" | "deleteBars" | "insertBar" | "moveBars"
>;

/** Make the edits for one session. They hold the copied bars. */
export function createBarEditing({ getSong, keeper, send, newId }: BarEditingOptions): BarEditing {
  const { getState, update, asOneChange } = keeper;
  let clip: Song | null = null;

  /**
   * Send a command, select bars after it, and tell if it cut copies of sections.
   *
   * @param removed - The bars that go away on purpose.
   */
  function change(command: SongCommand, selected: BarRange | null, removed?: BarRange): void {
    const before = getSong();
    asOneChange(() => {
      if (!send(command)) return;
      const cutCount = countCutCopies(before, getSong(), removed);
      update({ selectedBars: selected, message: cutCount > 0 ? { text: cutText(cutCount), isError: false } : null });
    });
  }

  /** Keep a copy of the selected bars. */
  function copyBars(): void {
    const { selectedBars } = getState();
    if (!selectedBars) return;
    clip = copyOfBars(getSong(), selectedBars.from, selectedBars.to - selectedBars.from);
    update({ canPasteBars: true });
  }

  /** Remove the selected bars. Then nothing is selected, so that a paste cannot go over other bars. */
  function deleteBars(): void {
    const { selectedBars } = getState();
    if (!selectedBars) return;
    const { from, to } = selectedBars;
    change({ type: "removeBars", bar: from, bars: to - from }, null, selectedBars);
  }

  return {
    selectBars: (selectedBars) => update({ selectedBars }),
    copyBars,
    deleteBars,
    cutBars: () => {
      asOneChange(() => {
        copyBars();
        deleteBars();
      });
    },
    pasteBars: (place) => {
      // The state forgets the copy with its song, because the tracks of another song do not fit.
      if (!clip || !getState().canPasteBars) return;
      const { selectedBars } = getState();
      const replace = place === "over";
      if (replace && !selectedBars) return;
      const bar = (replace ? selectedBars?.from : selectedBars?.to) ?? getSong().bars;
      const pasted = { from: bar, to: bar + clip.bars };
      change({ type: "pasteBars", bar, clip, id: newId(), replace }, pasted, replace ? pasted : undefined);
    },
    insertBar: (side) => {
      const { selectedBars } = getState();
      if (!selectedBars) return;
      const bar = side === "before" ? selectedBars.from : selectedBars.to;
      change({ type: "insertBars", bar, bars: 1 }, { from: bar, to: bar + 1 });
    },
    moveBars: (direction) => {
      const { selectedBars } = getState();
      if (!selectedBars) return;
      const bars = selectedBars.to - selectedBars.from;
      const toBar = nextPlaceOfBars(getSong(), selectedBars.from, bars, direction);
      if (toBar === null) return;
      change({ type: "moveBars", bar: selectedBars.from, bars, toBar }, { from: toBar, to: toBar + bars });
    },
  };
}

/**
 * Count the copies of sections that a change made into free notes.
 *
 * @param removed - The bars that went away on purpose.
 */
export function countCutCopies(before: Song, after: Song, removed: BarRange | undefined): number {
  const keptIds = new Set(after.placements.map(({ id }) => id));
  return before.placements.filter(({ id }) => {
    const bars = barsOfPlacement(before, id);
    const isRemoved = removed && bars && bars.from >= removed.from && bars.to <= removed.to;
    return !keptIds.has(id) && !isRemoved;
  }).length;
}

/** Tell what happened to cut copies of sections. */
function cutText(count: number): string {
  return count === 1
    ? "This cut through a section, so that copy is now free notes."
    : `This cut through ${count} copies of sections, so they are now free notes.`;
}
