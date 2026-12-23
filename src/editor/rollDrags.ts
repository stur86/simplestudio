// The drags of a roll as data: what each one changes when its pointer moves.
//
// An edit always calculates its commands from the song at the press. So the parent can
// replace the previous step of the gesture, and rounding errors do not add up.

import type { SongCommand } from "../song/commands.ts";
import { barTicks } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { drawNote, moveNotes, resizeNotes } from "./edits.ts";
import type { NoteRef, RollArea } from "./edits.ts";
import { GRIDS, snapTick } from "./geometry.ts";
import type { PianoRollProps } from "./PianoRoll.tsx";
import type { RollPoint } from "./rollPoint.ts";
import type { PitchWindow } from "./trackView.ts";

/** Velocity of a drawn note. */
const DRAWN_VELOCITY = 0.8;

/** What every drag has. */
interface DragBase {
  pointerId: number;
  /** The rows at the press. */
  pitches: PitchWindow;
}

/** A drag that changes notes. */
export interface EditDrag extends DragBase {
  kind: "edit";
  gesture: string;
  /** Give the whole change since the press, for a pointer at `point`. */
  commandsAt: (point: RollPoint) => SongCommand[];
  /** The last commands as text; null before the first call of `onEdit`. */
  lastSent: string | null;
  /** The note under the pointer, with its pitch at the press. */
  note: { id: string; pitch: number };
  /** The pitch that the user heard last. */
  heardPitch: number;
}

/** A drag that selects an area. */
export interface AreaDrag extends DragBase {
  kind: "area";
  from: RollPoint;
  /** Null until the pointer moves. */
  area: RollArea | null;
}

/** The song and the settings at the press. */
type RollSettings = Pick<PianoRollProps, "song" | "trackId" | "range" | "grid" | "newId">;

/** Make the drag that draws a note from a point of the roll. */
export function createDrawDrag(
  settings: RollSettings,
  base: DragBase,
  { tick, pitch }: RollPoint,
): { drag: EditDrag; start: number } {
  const { song, trackId, range, newId } = settings;
  const grid = GRIDS[settings.grid];
  // The right edge of the surface belongs to the last step, not to the one after it.
  const start = snapTick(Math.min(tick, range.to * barTicks(song) - 1), grid, "floor");
  const id = newId();
  const commandsAt = (point: RollPoint) => {
    const end = snapTick(point.tick, grid, "round");
    return [drawNote({ id, trackId, pitch, start, end, grid, velocity: DRAWN_VELOCITY })];
  };
  return { drag: createEditDrag(base, newId(), { id, pitch }, commandsAt), start };
}

/** Make the drag that moves or resizes notes, for a press on one of them. */
export function createChangeDrag(
  settings: RollSettings,
  base: DragBase,
  press: { point: RollPoint; note: FlatNote; refs: NoteRef[]; isResize: boolean },
): EditDrag {
  const { song, newId } = settings;
  const { note, refs, isResize } = press;
  const grid = GRIDS[settings.grid];
  const commandsAt = (point: RollPoint) => {
    const ticks = snapTick(point.tick - press.point.tick, grid, "round");
    return isResize
      ? resizeNotes(song, refs, ticks, grid)
      : moveNotes(song, refs, { ticks, pitch: point.pitch - press.point.pitch });
  };
  return createEditDrag(base, newId(), { id: note.noteId, pitch: note.pitch }, commandsAt);
}

/** Make an edit drag that did not report anything yet. */
function createEditDrag(
  base: DragBase,
  gesture: string,
  note: EditDrag["note"],
  commandsAt: EditDrag["commandsAt"],
): EditDrag {
  return {
    ...base,
    kind: "edit",
    gesture,
    commandsAt,
    lastSent: null,
    note,
    heardPitch: note.pitch,
  };
}

/** Give the pitch of a note after commands that move it, or its old pitch. */
export function pitchAfter(commands: SongCommand[], note: { id: string; pitch: number }): number {
  for (const command of commands) {
    if (command.type !== "updateNotes") continue;
    const change = command.changes.find(({ noteId }) => noteId === note.id);
    if (change?.pitch !== undefined) return change.pitch;
  }
  return note.pitch;
}

/** Give the area between two points, in any order. */
export function areaBetween(a: RollPoint, b: RollPoint): RollArea {
  return {
    fromTick: Math.min(a.tick, b.tick),
    toTick: Math.max(a.tick, b.tick),
    lowPitch: Math.min(a.pitch, b.pitch),
    highPitch: Math.max(a.pitch, b.pitch),
  };
}
