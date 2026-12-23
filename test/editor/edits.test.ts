// Tests the edits: notes in an area, and moves, length changes and drawn notes as commands.
import { describe, expect, test } from "bun:test";
import {
  drawNote,
  moveNotes,
  resizeNotes,
  selectArea,
  type DrawnNote,
  type NoteRef,
} from "../../src/editor/edits.ts";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { SongError, type Song } from "../../src/song/model.ts";
import { flattenSong, type FlatNote } from "../../src/song/query.ts";
import { deepFreeze, expectValidSong } from "../song/songRules.ts";

const PRESET = PRESETS[0]!.id;

const F1: NoteRef = { noteId: "f1", placementId: null };
const F2: NoteRef = { noteId: "f2", placementId: null };
const CORNER: NoteRef = { noteId: "corner", placementId: null };
/** The section note, as the user sees it in the second copy. */
const S1_COPY_2: NoteRef = { noteId: "s1", placementId: "verse-2" };

/**
 * Make a frozen song of 8 bars of 96 ticks (768 ticks).
 *
 *   lead: f1 at 10; the section "verse" in bars 1 and 4, with s1 at 120 and 408
 *   bass: corner at 0 with pitch 127; f2 at 700
 */
function makeSong(): Song {
  const note = (id: string, start: number, length: number, pitch: number) => ({
    id,
    start,
    length,
    pitch,
    velocity: 0.5,
  });
  const commands: SongCommand[] = [
    { type: "addTrack", trackId: "lead", presetId: PRESET },
    { type: "addTrack", trackId: "bass", presetId: PRESET },
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["lead"],
      bar: 1,
      bars: 1,
    },
    { type: "placeSection", placementId: "verse-2", sectionId: "verse", bar: 4 },
    { type: "addNotes", trackId: "lead", notes: [note("f1", 10, 20, 60), note("s1", 120, 12, 64)] },
    {
      type: "addNotes",
      trackId: "bass",
      notes: [note("corner", 0, 10, 127), note("f2", 700, 30, 50)],
    },
  ];
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars: 8 })));
}

/** Apply the only command, which must be updateNotes, and check the new song. */
function applyOnly(song: Song, commands: SongCommand[]): Song {
  expect(commands.map(({ type }) => type)).toEqual(["updateNotes"]);
  const result = applyCommand(song, commands[0]!);
  expectValidSong(result);
  return result;
}

/** Get a value of a sounding note by its key: `noteId` or `noteId@placementId`. */
function sounding(song: Song, key: string): FlatNote {
  const found = flattenSong(song).find((note) => note.key === key);
  if (!found) throw new Error(`No note sounds with the key "${key}".`);
  return found;
}

function expectNotFound(action: () => unknown): void {
  let error: unknown;
  try {
    action();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(SongError);
  expect((error as SongError).code).toBe("not-found");
}

/** References that have no note in the song. */
const UNKNOWN_REFS: [string, NoteRef][] = [
  ["an unknown note", { noteId: "missing", placementId: null }],
  ["an unknown copy", { noteId: "s1", placementId: "missing" }],
  ["a section note without a copy", { noteId: "s1", placementId: null }],
  ["a free note with a copy", { noteId: "f1", placementId: "verse-1" }],
];

describe("selectArea", () => {
  /** Make a list entry that lasts from tick 100 to 120 at pitch 60. */
  function flat(noteId: string, changes: Partial<FlatNote> = {}): FlatNote {
    const placementId = changes.placementId ?? null;
    return {
      key: placementId ? `${noteId}@${placementId}` : noteId,
      noteId,
      trackId: "lead",
      placementId,
      sectionId: placementId ? "verse" : null,
      pitch: 60,
      start: 100,
      length: 20,
      velocity: 0.5,
      ...changes,
    };
  }

  const cases: [string, number, number, number, number, boolean][] = [
    // name, fromTick, toTick, lowPitch, highPitch, selected
    ["is around the note", 0, 200, 50, 70, true],
    ["is inside the note", 105, 110, 60, 60, true],
    ["contains only the first tick of the note", 90, 101, 50, 70, true],
    ["ends where the note starts", 90, 100, 50, 70, false],
    ["contains only the last tick of the note", 119, 130, 50, 70, true],
    ["starts where the note ends", 120, 130, 50, 70, false],
    ["has the pitch of the note as its lowest", 0, 200, 60, 70, true],
    ["has the pitch of the note as its highest", 0, 200, 50, 60, true],
    ["is one semitone above the note", 0, 200, 61, 70, false],
    ["is one semitone below the note", 0, 200, 50, 59, false],
  ];
  test.each(cases)("area that %s", (_name, fromTick, toTick, lowPitch, highPitch, selected) => {
    const refs = selectArea([flat("a")], { fromTick, toTick, lowPitch, highPitch });
    expect(refs).toEqual(selected ? [{ noteId: "a", placementId: null }] : []);
  });

  const everything = { fromTick: 0, toTick: 768, lowPitch: 0, highPitch: 127 };

  test("lists a note with two copies once, as the first in the given order", () => {
    const notes = [
      flat("s", { placementId: "late", start: 400 }),
      flat("a"),
      flat("s", { placementId: "early", start: 200 }),
    ];
    expect(selectArea(notes, everything)).toEqual([
      { noteId: "s", placementId: "late" },
      { noteId: "a", placementId: null },
    ]);
  });

  test("gives the second copy if only that copy touches the area", () => {
    const area = { ...everything, fromTick: 384, toTick: 480 };
    expect(selectArea(flattenSong(makeSong()), area)).toEqual([S1_COPY_2]);
  });
});

describe("moveNotes", () => {
  test("moves all notes in time and pitch with one command", () => {
    const song = makeSong();
    const moved = applyOnly(song, moveNotes(song, [F1, F2], { ticks: 5, pitch: 2 }));
    expect(sounding(moved, "f1")).toEqual({ ...sounding(song, "f1"), start: 15, pitch: 62 });
    expect(sounding(moved, "f2")).toEqual({ ...sounding(song, "f2"), start: 705, pitch: 52 });
    expect(sounding(moved, "corner")).toEqual(sounding(song, "corner"));
  });

  test("moves a section note from its second copy, in all copies", () => {
    const song = makeSong();
    const moved = applyOnly(song, moveNotes(song, [S1_COPY_2], { ticks: 10, pitch: -4 }));
    expect(sounding(moved, "s1@verse-1")).toMatchObject({ start: 130, pitch: 60, length: 12 });
    expect(sounding(moved, "s1@verse-2")).toMatchObject({ start: 418, pitch: 60, length: 12 });
  });

  const limits: [string, { ticks: number; pitch: number }, number[], number[]][] = [
    // name, movement, start and pitch of f1, start and pitch of f2
    ["the start of the song", { ticks: -50, pitch: 0 }, [0, 60], [690, 50]],
    ["the last tick of the song", { ticks: 100, pitch: 0 }, [77, 60], [767, 50]],
    ["the highest pitch", { ticks: 0, pitch: 100 }, [10, 127], [700, 117]],
    ["the lowest pitch", { ticks: 0, pitch: -100 }, [10, 10], [700, 0]],
  ];
  test.each(limits)("stops the group at %s", (_name, by, f1, f2) => {
    const song = makeSong();
    const moved = applyOnly(song, moveNotes(song, [F1, F2], by));
    const place = (key: string) => [sounding(moved, key).start, sounding(moved, key).pitch];
    expect(place("f1")).toEqual(f1);
    expect(place("f2")).toEqual(f2);
  });

  test("uses the place in the second copy for the limit at the start", () => {
    const song = makeSong();
    const moved = applyOnly(song, moveNotes(song, [S1_COPY_2], { ticks: -1000, pitch: 0 }));
    expect(sounding(moved, "s1")).toMatchObject({ start: 0, placementId: null });
  });

  test("uses the place in the second copy for the limit at the end", () => {
    const song = makeSong();
    const moved = applyOnly(song, moveNotes(song, [F1, S1_COPY_2], { ticks: 1000, pitch: 0 }));
    expect(sounding(moved, "f1").start).toBe(369);
    expect(sounding(moved, "s1").start).toBe(767);
  });

  test("still changes the pitch if the time cannot change", () => {
    const song = makeSong();
    const moved = applyOnly(song, moveNotes(song, [CORNER], { ticks: -5, pitch: -3 }));
    expect(sounding(moved, "corner")).toMatchObject({ start: 0, pitch: 124 });
  });

  test("gives no command without notes", () => {
    expect(moveNotes(makeSong(), [], { ticks: 5, pitch: 5 })).toEqual([]);
  });

  test("gives no command for a movement of 0", () => {
    expect(moveNotes(makeSong(), [F1], { ticks: 0, pitch: 0 })).toEqual([]);
  });

  test("gives no command if the limits stop all movement", () => {
    expect(moveNotes(makeSong(), [CORNER, F2], { ticks: -5, pitch: 3 })).toEqual([]);
  });

  test.each(UNKNOWN_REFS)("raises not-found for %s", (_name, ref) => {
    expectNotFound(() => moveNotes(makeSong(), [F2, ref], { ticks: 1, pitch: 1 }));
  });
});

describe("resizeNotes", () => {
  test.each([
    ["longer", 6, 26, 36],
    ["shorter", -8, 12, 22],
  ])("makes all notes %s by the same amount with one command", (_name, by, f1, f2) => {
    const song = makeSong();
    const resized = applyOnly(song, resizeNotes(song, [F1, F2], by, 6));
    expect(sounding(resized, "f1")).toEqual({ ...sounding(song, "f1"), length: f1 });
    expect(sounding(resized, "f2")).toEqual({ ...sounding(song, "f2"), length: f2 });
  });

  test("changes a section note from its second copy, in all copies", () => {
    const song = makeSong();
    const resized = applyOnly(song, resizeNotes(song, [S1_COPY_2], 6, 6));
    expect(sounding(resized, "s1@verse-1")).toMatchObject({ start: 120, length: 18 });
    expect(sounding(resized, "s1@verse-2")).toMatchObject({ start: 408, length: 18 });
  });

  test("a note that becomes longer than the song is cut at the end", () => {
    const song = makeSong();
    const resized = applyOnly(song, resizeNotes(song, [F2], 100, 6));
    expect(sounding(resized, "f2")).toMatchObject({ start: 700, length: 68 });
  });

  test.each([
    ["the minimum length", 12, 12],
    ["1 if the minimum length is 0", 0, 1],
  ])("does not make a note shorter than %s", (_name, minLength, length) => {
    const song = makeSong();
    const resized = applyOnly(song, resizeNotes(song, [F1], -100, minLength));
    expect(sounding(resized, "f1").length).toBe(length);
  });

  test("a note below the minimum length grows from its present length", () => {
    const song = makeSong();
    const resized = applyOnly(song, resizeNotes(song, [F1], 3, 48));
    expect(sounding(resized, "f1").length).toBe(23);
  });

  test("a note below the minimum length does not become shorter", () => {
    expect(resizeNotes(makeSong(), [F1], -3, 48)).toEqual([]);
  });

  test("in a group, no note becomes shorter than its own limit", () => {
    const song = makeSong();
    const resized = resizeNotes(song, [F1, F2], -10, 24).reduce(applyCommand, song);
    expect(sounding(resized, "f1").length).toBe(20);
    expect(sounding(resized, "f2").length).toBeGreaterThanOrEqual(24);
  });

  test("gives no command if the note already has the minimum length", () => {
    expect(resizeNotes(makeSong(), [F1], -3, 20)).toEqual([]);
  });

  test("gives no command for a change of 0", () => {
    expect(resizeNotes(makeSong(), [F1], 0, 48)).toEqual([]);
  });

  test("gives no command without notes", () => {
    expect(resizeNotes(makeSong(), [], 5, 6)).toEqual([]);
  });

  test.each(UNKNOWN_REFS)("raises not-found for %s", (_name, ref) => {
    expectNotFound(() => resizeNotes(makeSong(), [F2, ref], 1, 6));
  });
});

describe("drawNote", () => {
  const DRAWN: DrawnNote = {
    id: "new",
    trackId: "bass",
    pitch: 40,
    start: 48,
    end: 98,
    grid: 24,
    velocity: 0.7,
  };

  test("adds one note from the start to the end", () => {
    const command = drawNote(DRAWN);
    expect(command).toEqual({
      type: "addNotes",
      trackId: "bass",
      notes: [{ id: "new", pitch: 40, start: 48, length: 50, velocity: 0.7 }],
    });
    const song = applyCommand(makeSong(), command);
    expectValidSong(song);
    expect(sounding(song, "new")).toMatchObject({ trackId: "bass", start: 48, length: 50 });
  });

  test.each([
    ["less than one grid step after the start", 60],
    ["at the start", 48],
    ["before the start", 0],
  ])("is one grid step long if the end is %s", (_name, end) => {
    expect(drawNote({ ...DRAWN, end })).toMatchObject({ notes: [{ start: 48, length: 24 }] });
  });
});
