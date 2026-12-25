// The drags of a roll as data: what each one changes when its pointer moves.
//
// An edit always calculates its commands from the song at the press. So the parent can
// replace the previous step of the gesture, and rounding errors do not add up.

import { getChord, SINGLE_NOTE } from "../music/chords.ts";
import type { NewNote, SongCommand } from "../song/commands.ts";
import type { Song } from "../song/model.ts";
import { barTicks, flattenSong, placementAt, songTicks } from "../song/query.ts";
import type { FlatNote } from "../song/query.ts";
import { drawNote, moveNotes, resizeNotes } from "./edits.ts";
import type { NoteRef, RollArea } from "./edits.ts";
import { GRIDS, snapTick } from "./geometry.ts";
import type { PianoRollProps } from "./PianoRoll.tsx";
import type { RollPoint } from "./rollPoint.ts";
import type { PitchWindow } from "./trackView.ts";

/** The highest MIDI pitch. */
const HIGHEST_PITCH = 127;

/** Velocity of a drawn note. */
export const DRAWN_VELOCITY = 0.8;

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
type RollSettings = Pick<PianoRollProps, "song" | "trackId" | "range" | "grid" | "chord" | "newId">;

/** A drag that adds notes, with what it adds at the press. */
interface AddingDrag {
  drag: EditDrag;
  /** The tick at which the first notes start. */
  start: number;
  /** The notes of the press: one, or a chord. */
  added: { id: string; pitch: number }[];
}

/** Make the drag that draws a note, or a chord on it, from a point of the roll. */
export function createDrawDrag(
  settings: RollSettings,
  base: DragBase,
  { tick, pitch }: RollPoint,
): AddingDrag {
  const { song, trackId, range, newId } = settings;
  const grid = GRIDS[settings.grid];
  // The right edge of the surface belongs to the last step, not to the one after it.
  const start = snapTick(Math.min(tick, range.to * barTicks(song) - 1), grid, "floor");
  const root = { id: newId(), pitch };
  const added = [root];
  for (const step of getChord(settings.chord ?? SINGLE_NOTE.id).steps.slice(1)) {
    const voice = pitch + step;
    // A second note at the same place would only make the first one louder.
    if (voice > HIGHEST_PITCH || isSounding(song, trackId, voice, start)) continue;
    added.push({ id: newId(), pitch: voice });
  }
  const commandsAt = (point: RollPoint) => {
    const end = snapTick(point.tick, grid, "round");
    return added.map((note) =>
      drawNote({ ...note, trackId, start, end, grid, velocity: DRAWN_VELOCITY }),
    );
  };
  return { drag: createEditDrag(base, newId(), root, commandsAt), start, added };
}

/** Tell if a track already has a note of this pitch at a tick. */
export function isSounding(song: Song, trackId: string, pitch: number, tick: number): boolean {
  return flattenSong(song).some(
    (note) =>
      note.trackId === trackId &&
      note.pitch === pitch &&
      note.start <= tick &&
      tick < note.start + note.length,
  );
}

/** Length of a hit on a drum track in ticks. A drum sounds to its end after a short note. */
const HIT_LENGTH = 6;

/** Make the drag that puts a hit on each grid step of one row, for a drum track. */
export function createPaintDrag(
  settings: RollSettings,
  base: DragBase,
  { tick, pitch }: RollPoint,
): AddingDrag {
  const { song, trackId, range, newId } = settings;
  const grid = GRIDS[settings.grid];
  const start = snapTick(Math.min(tick, range.to * barTicks(song) - 1), grid, "floor");
  const taken = new Set(
    flattenSong(song)
      .filter((note) => note.trackId === trackId && note.pitch === pitch)
      .map((note) => note.start),
  );
  // Each step keeps its id, so that the same hits give the same commands.
  const ids = new Map([[start, newId()]]);
  const idAt = (step: number) => {
    const id = ids.get(step) ?? newId();
    ids.set(step, id);
    return id;
  };

  const commandsAt = (point: RollPoint): SongCommand[] => {
    const end = snapTick(Math.min(songTicks(song) - 1, Math.max(0, point.tick)), grid, "floor");
    // Two steps in linked copies can be the same stored note.
    const homes = new Set<string>();
    const notes: NewNote[] = [];
    for (let step = Math.min(start, end); step <= Math.max(start, end); step += grid) {
      const home = homeOf(song, trackId, step);
      if (taken.has(step) || homes.has(home)) continue;
      homes.add(home);
      notes.push({ id: idAt(step), pitch, start: step, length: HIT_LENGTH, velocity: DRAWN_VELOCITY });
    }
    return notes.length > 0 ? [{ type: "addNotes", trackId, notes }] : [];
  };
  const first = { id: idAt(start), pitch };
  return { drag: createEditDrag(base, newId(), first, commandsAt), start, added: [first] };
}

/** Name the place where the song stores a note at a tick. */
function homeOf(song: Song, trackId: string, tick: number): string {
  const placement = placementAt(song, trackId, tick);
  return placement ? `${placement.sectionId} ${tick - placement.bar * barTicks(song)}` : `${tick}`;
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
