// The form of the reader's song: the loop becomes section A, and the copies and the other
// sections follow it. All sections have the same length. Pure functions only.

import { applyCommand } from "../song/commands.ts";
import type { SongCommand } from "../song/commands.ts";
import type { Section, Song } from "../song/model.ts";
import { barTicks, flattenSong } from "../song/query.ts";
import { PARTS, startPart } from "./parts.ts";
import type { PartId } from "./parts.ts";
import { notesIn } from "./writing.ts";

/** The largest number of blocks. More would make a song that is long for this book. */
export const MAX_BLOCKS = 8;

/** The forms that the book offers: each letter is a section. */
export const FORMS: readonly { readonly form: string; readonly name: string }[] = [
  { form: "AABA", name: "A A B A: the classic song" },
  { form: "ABAB", name: "A B A B: verse and chorus" },
  { form: "ABA", name: "A B A: there and back" },
  { form: "AAB", name: "A A B: a longer loop" },
];

/** Collects commands, and knows the song after them. */
function recorder(start: Song) {
  let song = start;
  const commands: SongCommand[] = [];
  return {
    commands,
    getSong: () => song,
    run(command: SongCommand): void {
      commands.push(command);
      song = applyCommand(song, command);
    },
  };
}

/** Give the ids of the sections in the order in which they play. */
export function orderOf(song: Song): string[] {
  return song.placements.map(({ sectionId }) => sectionId);
}

/** Find a section of the song. */
export function sectionOf(song: Song, sectionId: string): Section {
  const section = song.sections.find(({ id }) => id === sectionId);
  if (!section) throw new Error("This section is not in the song.");
  return section;
}

/**
 * Make the commands that turn the loop into section A. The song also gets the parts that are
 * missing, because a section holds only the tracks that were there when it was made.
 */
export function startSections(song: Song, newId: () => string): SongCommand[] {
  if (song.sections.length > 0) return [];
  const steps = recorder(song);
  for (const { id } of PARTS) {
    for (const command of startPart(steps.getSong(), id, newId)) steps.run(command);
  }
  steps.run({
    type: "createSection",
    sectionId: newId(),
    placementId: newId(),
    trackIds: PARTS.map(({ id }) => id),
    bar: 0,
    bars: song.bars,
  });
  return steps.commands;
}

/** Make the commands that play the sections in another order. One that is not in it goes away. */
export function setOrder(song: Song, order: readonly string[], newId: () => string): SongCommand[] {
  const old = song.placements;
  const { bars } = song.sections[0]!;
  const steps = recorder(song);
  // The new copies go after the old ones first, so that nothing overlaps, and no section
  // loses its last copy before it has a new one.
  steps.run({ type: "setBars", bars: (old.length + order.length) * bars });
  const placementIds = order.map((sectionId, index) => {
    const placementId = newId();
    steps.run({ type: "placeSection", placementId, sectionId, bar: (old.length + index) * bars });
    return placementId;
  });
  for (const { id } of old) steps.run({ type: "removePlacement", placementId: id });
  placementIds.forEach((placementId, index) => {
    steps.run({ type: "movePlacement", placementId, bar: index * bars });
  });
  steps.run({ type: "setBars", bars: order.length * bars });
  return steps.commands;
}

/** Make the commands that add a new section at the end, as a copy of another one. */
export function addSection(song: Song, sourceId: string, newId: () => string): SongCommand[] {
  const steps = recorder(song);
  const { bars } = sectionOf(song, sourceId);
  const placementId = newId();
  steps.run({ type: "setBars", bars: song.bars + bars });
  steps.run({ type: "placeSection", placementId, sectionId: sourceId, bar: song.bars });
  steps.run({ type: "makeIndependent", placementId, sectionId: newId() });
  return steps.commands;
}

/** Make the commands that give the song a form, for example "AABA". Missing sections are copies of A. */
export function formCommands(song: Song, form: string, newId: () => string): SongCommand[] {
  const steps = recorder(song);
  const run = (commands: SongCommand[]) => commands.forEach(steps.run);
  run(startSections(song, newId));
  const letters = [...new Set(form)];
  while (steps.getSong().sections.length < letters.length) {
    run(addSection(steps.getSong(), steps.getSong().sections[0]!.id, newId));
  }
  const ids = steps.getSong().sections.map(({ id }) => id);
  run(setOrder(steps.getSong(), [...form].map((letter) => ids[letters.indexOf(letter)]!), newId));
  return steps.commands;
}

/** Make the commands that keep only the first section, as a loop without sections. */
export function backToLoop(song: Song): SongCommand[] {
  const [first, ...others] = song.placements;
  if (!first) return [];
  const { bars } = sectionOf(song, first.sectionId);
  return [
    ...others.map(({ id }): SongCommand => ({ type: "removePlacement", placementId: id })),
    { type: "removeBracket", placementId: first.id },
    { type: "setBars", bars },
  ];
}

/** Tell what a section plays on one part, as text that does not depend on ids. */
function contentOf(song: Song, sectionId: string, partId: PartId): string {
  const part = sectionOf(song, sectionId).parts.find(({ trackId }) => trackId === partId);
  return (part?.notes ?? [])
    .map(({ pitch, start, length }) => `${start}/${pitch}/${length}`)
    .sort()
    .join(" ");
}

/** Tell if a part has notes in a section. */
export function playsIn(song: Song, sectionId: string, partId: PartId): boolean {
  return contentOf(song, sectionId, partId) !== "";
}

/** Tell if a part is the same in two sections. */
export function isSameIn(song: Song, sectionA: string, sectionB: string, partId: PartId): boolean {
  return contentOf(song, sectionA, partId) === contentOf(song, sectionB, partId);
}

/** Make the commands that take a part out of a section, or copy it from the first section. */
export function setPlaysIn(
  song: Song,
  sectionId: string,
  partId: PartId,
  isOn: boolean,
  newId: () => string,
): SongCommand[] {
  const placement = song.placements.find((other) => other.sectionId === sectionId)!;
  const { bars } = sectionOf(song, sectionId);
  if (!isOn) {
    const noteIds = notesIn(song, partId, { from: placement.bar, to: placement.bar + bars }).map(
      ({ noteId }) => noteId,
    );
    return noteIds.length > 0 ? [{ type: "removeNotes", noteIds }] : [];
  }
  const source = sectionOf(song, song.sections[0]!.id).parts.find(({ trackId }) => trackId === partId);
  const offset = placement.bar * barTicks(song);
  const notes = (source?.notes ?? []).map((note) => ({ ...note, id: newId(), start: note.start + offset }));
  return notes.length > 0 ? [{ type: "addNotes", trackId: partId, notes }] : [];
}

/** Make the commands that remove all notes of a part, and keep its track. */
export function clearPart(song: Song, trackId: PartId): SongCommand[] {
  const noteIds = flattenSong(song)
    .filter((note) => note.trackId === trackId)
    .map(({ noteId }) => noteId);
  // A note of a section is there once for each copy.
  return noteIds.length > 0 ? [{ type: "removeNotes", noteIds: [...new Set(noteIds)] }] : [];
}

/** Make the commands that remove a part from the song. */
export function removePart(song: Song, trackId: PartId): SongCommand[] {
  // The sections need the track: a new one would not be a part of them.
  return song.sections.length > 0 ? clearPart(song, trackId) : [{ type: "removeTrack", trackId }];
}
