// Tests what a drag in the section lane would do, and the commands that do it.
import { describe, expect, test } from "bun:test";
import {
  createDrop,
  dropCommands,
  dropMode,
  placeDrop,
  type SectionDrop,
} from "../../src/editor/sectionDrag.ts";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { SongError, type Song, type SongErrorCode } from "../../src/song/model.ts";
import { flattenSong, type FlatNote } from "../../src/song/query.ts";
import { trackWith } from "../song/build.ts";
import { deepFreeze, expectValidSong } from "../song/songRules.ts";

const PRESET = PRESETS[0]!.id;
/** Ticks in one bar of the song below. */
const BAR = 96;
const COPY_MODES = ["link", "independent"] as const;
const PLACE_MODES = ["move", ...COPY_MODES] as const;

function note(id: string, start: number) {
  return { id, pitch: 60, start, length: 12, velocity: 0.5 };
}

/**
 * Make a frozen song of 10 bars.
 *
 *   lead:  section "verse" in bars 1 and 2, with v-lead; free note f-lead in bar 4
 *   bass:  section "verse" in bars 1 and 2, with v-bass; free note f-bass in bar 4;
 *          section "hook" in bar 7
 *   drums: free note f-drums in bar 4
 */
function makeSong(): Song {
  const commands: SongCommand[] = [
    ...trackWith("lead", PRESET),
    ...trackWith("bass", PRESET),
    ...trackWith("drums", PRESET),
    {
      type: "addNotes",
      trackId: "lead",
      notes: [note("v-lead", BAR + 10), note("f-lead", 4 * BAR)],
    },
    {
      type: "addNotes",
      trackId: "bass",
      notes: [note("v-bass", 2 * BAR + 20), note("f-bass", 4 * BAR + 30)],
    },
    { type: "addNotes", trackId: "drums", notes: [note("f-drums", 4 * BAR + 5)] },
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["lead", "bass"],
      bar: 1,
      bars: 2,
    },
    {
      type: "createSection",
      sectionId: "hook",
      placementId: "hook-1",
      trackIds: ["bass"],
      bar: 7,
      bars: 1,
    },
  ];
  return deepFreeze(commands.reduce(applyCommand, createSong({ bars: 10 })));
}

/** Make a function that gives a different id at each call. */
function idMaker(): () => string {
  let count = 0;
  return () => `new-${++count}`;
}

/** Get the commands of a drop, apply them to the song, and check the result. */
function carryOut(song: Song, drop: SectionDrop) {
  const { commands, placementId } = dropCommands(song, deepFreeze(drop), idMaker());
  const after = commands.reduce(applyCommand, song);
  expectValidSong(after);
  return { commands, placementId, after };
}

function typesOf(commands: SongCommand[]): string[] {
  return commands.map(({ type }) => type);
}

/** Tell if a command permits the song to lose the covered notes. */
function hasReplace(commands: SongCommand[]): boolean {
  return commands.some((command) => "replace" in command && command.replace === true);
}

/** Find the entries of free notes in the flat list, in the order of that list. */
function freeNotes(song: Song, ...noteIds: string[]): FlatNote[] {
  return flattenSong(song).filter((flat) => noteIds.includes(flat.noteId));
}

function freeNoteIds(song: Song): string[] {
  return song.tracks.flatMap(({ notes }) => notes.map(({ id }) => id));
}

function placementOf(song: Song, placementId: string | null) {
  return song.placements.find(({ id }) => id === placementId);
}

/** List track, start and pitch of the notes that sound in one copy. */
function soundIn(song: Song, placementId: string | null) {
  return flattenSong(song)
    .filter((flat) => flat.placementId === placementId)
    .map(({ trackId, start, pitch }) => ({ trackId, start, pitch }));
}

function expectSongError(action: () => unknown, code: SongErrorCode): void {
  let error: unknown;
  try {
    action();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(SongError);
  expect((error as SongError).code).toBe(code);
}

describe("dropMode", () => {
  const none = { ctrlKey: false, metaKey: false, shiftKey: false };

  test("gives a move without keys", () => {
    expect(dropMode(none)).toBe("move");
  });

  test("gives an independent copy with Ctrl or Cmd", () => {
    expect(dropMode({ ...none, ctrlKey: true })).toBe("independent");
    expect(dropMode({ ...none, metaKey: true })).toBe("independent");
  });

  test("gives a linked copy with Shift, also with Ctrl or Cmd", () => {
    expect(dropMode({ ...none, shiftKey: true })).toBe("link");
    expect(dropMode({ ...none, shiftKey: true, ctrlKey: true })).toBe("link");
    expect(dropMode({ ...none, shiftKey: true, metaKey: true })).toBe("link");
  });
});

describe("createDrop", () => {
  test("gives one bar of one track when both ends are the same", () => {
    const point = { bar: 5, trackId: "bass" };
    expect(createDrop(makeSong(), point, point)).toEqual({
      mode: "create",
      bar: 5,
      bars: 1,
      trackIds: ["bass"],
      sectionId: null,
      placementId: null,
      problem: null,
      covered: [],
      coveredChords: [],
    });
  });

  test("gives all bars and tracks between the ends, in each direction", () => {
    const song = makeSong();
    const expected = { bar: 3, bars: 4, trackIds: ["lead", "bass", "drums"], problem: null };
    const corners = [
      [3, "lead", 6, "drums"],
      [6, "drums", 3, "lead"],
      [6, "lead", 3, "drums"],
      [3, "drums", 6, "lead"],
    ] as const;
    for (const [fromBar, fromTrack, toBar, toTrack] of corners) {
      const from = { bar: fromBar, trackId: fromTrack };
      const to = { bar: toBar, trackId: toTrack };
      expect(createDrop(song, from, to)).toMatchObject(expected);
    }
  });

  test("cuts the bars to the song at each edge", () => {
    const song = makeSong();
    const drag = (from: number, to: number) =>
      createDrop(song, { bar: from, trackId: "drums" }, { bar: to, trackId: "drums" });
    expect(drag(1, -3)).toMatchObject({ bar: 0, bars: 2, problem: null });
    expect(drag(8, 10)).toMatchObject({ bar: 8, bars: 2, problem: null });
    expect(drag(-5, 50)).toMatchObject({ bar: 0, bars: 10, problem: null });
  });

  test("does not list the notes that go into the section", () => {
    const drop = createDrop(makeSong(), { bar: 4, trackId: "lead" }, { bar: 4, trackId: "drums" });
    expect(drop).toMatchObject({ problem: null, covered: [] });
  });

  test("reports an overlap if one of the tracks has a section there", () => {
    const drop = createDrop(makeSong(), { bar: 4, trackId: "lead" }, { bar: 7, trackId: "drums" });
    expect(drop).toMatchObject({
      bar: 4,
      bars: 4,
      trackIds: ["lead", "bass", "drums"],
      problem: "overlap",
      covered: [],
      coveredChords: [],
    });
  });

  test("permits bars where only other tracks have a section", () => {
    const point = { bar: 7, trackId: "lead" };
    expect(createDrop(makeSong(), point, point).problem).toBeNull();
  });

  test("refuses an unknown track at each end", () => {
    const song = makeSong();
    const known = { bar: 5, trackId: "lead" };
    const unknown = { bar: 5, trackId: "nobody" };
    expectSongError(() => createDrop(song, unknown, known), "not-found");
    expectSongError(() => createDrop(song, known, unknown), "not-found");
  });
});

describe("placeDrop", () => {
  test.each(PLACE_MODES)("describes a %s to a free place", (mode) => {
    expect(placeDrop(makeSong(), "verse-1", 5, mode)).toEqual({
      mode,
      bar: 5,
      bars: 2,
      trackIds: ["lead", "bass"],
      sectionId: "verse",
      placementId: "verse-1",
      problem: null,
      covered: [],
      coveredChords: [],
    });
  });

  test.each(PLACE_MODES)("lists the free notes that a %s covers on its tracks", (mode) => {
    const song = makeSong();
    const drop = placeDrop(song, "verse-1", 3, mode);
    expect(drop.problem).toBeNull();
    expect(drop.covered).toEqual(freeNotes(song, "f-lead", "f-bass"));
  });

  test.each(PLACE_MODES)("reports an overlap of a %s with another section", (mode) => {
    // The verse is 2 bars long, so from bar 6 it reaches the hook in bar 7.
    expect(placeDrop(makeSong(), "verse-1", 6, mode)).toMatchObject({
      bar: 6,
      problem: "overlap",
      covered: [],
      coveredChords: [],
    });
  });

  test("lists no covered notes if there is an overlap", () => {
    // At bar 3 the verse would meet this copy, and also the free notes in bar 4.
    const song = deepFreeze(
      applyCommand(makeSong(), {
        type: "placeSection",
        placementId: "hook-2",
        sectionId: "hook",
        bar: 3,
      }),
    );
    expect(placeDrop(song, "verse-1", 3, "move")).toMatchObject({
      problem: "overlap",
      covered: [],
      coveredChords: [],
    });
  });

  test("limits the bar so that the section stays in the song", () => {
    const song = makeSong();
    expect(placeDrop(song, "verse-1", -4, "move")).toMatchObject({ bar: 0, problem: null });
    expect(placeDrop(song, "verse-1", 8, "move")).toMatchObject({ bar: 8, problem: null });
    expect(placeDrop(song, "verse-1", 9, "move")).toMatchObject({ bar: 8, problem: null });
    expect(placeDrop(song, "verse-1", 99, "link")).toMatchObject({ bar: 8, problem: null });
  });

  test("lets a move overlap its own old place", () => {
    const song = makeSong();
    for (const bar of [0, 1, 2]) {
      expect(placeDrop(song, "verse-1", bar, "move")).toMatchObject({ bar, problem: null });
    }
  });

  test.each(COPY_MODES)("does not let a copy (%s) overlap its original", (mode) => {
    const song = makeSong();
    for (const bar of [0, 1, 2]) {
      expect(placeDrop(song, "verse-1", bar, mode)).toMatchObject({ bar, problem: "overlap" });
    }
  });

  test("refuses an unknown placement", () => {
    expectSongError(() => placeDrop(makeSong(), "nobody", 0, "move"), "not-found");
  });
});

describe("dropCommands", () => {
  test("makes a section on several tracks and puts their notes into it", () => {
    const song = makeSong();
    const drop = createDrop(song, { bar: 5, trackId: "bass" }, { bar: 4, trackId: "lead" });
    const { commands, placementId, after } = carryOut(song, drop);

    expect(typesOf(commands)).toEqual(["createSection"]);
    const placement = placementOf(after, placementId)!;
    expect(placement.bar).toBe(4);
    const section = after.sections.find(({ id }) => id === placement.sectionId)!;
    expect(section.bars).toBe(2);
    expect(section.parts.map(({ trackId }) => trackId)).toEqual(["lead", "bass"]);
    expect(soundIn(after, placementId)).toEqual([
      { trackId: "lead", start: 4 * BAR, pitch: 60 },
      { trackId: "bass", start: 4 * BAR + 30, pitch: 60 },
    ]);
    expect(freeNoteIds(after)).toEqual(["f-drums"]);
  });

  test("makes an empty section where there are no notes", () => {
    const song = makeSong();
    const point = { bar: 9, trackId: "drums" };
    const { commands, placementId, after } = carryOut(song, createDrop(song, point, point));
    expect(typesOf(commands)).toEqual(["createSection"]);
    expect(placementOf(after, placementId)?.bar).toBe(9);
    expect(soundIn(after, placementId)).toEqual([]);
  });

  // Bar 5 is free; at bar 3 the section covers f-lead and f-bass.
  const places = [
    { bar: 5, covers: false, freeAfter: ["f-lead", "f-bass", "f-drums"] },
    { bar: 3, covers: true, freeAfter: ["f-drums"] },
  ];

  test.each(places)("moves a section to bar $bar (covers notes: $covers)", (place) => {
    const song = makeSong();
    const drop = placeDrop(song, "verse-1", place.bar, "move");
    const { commands, placementId, after } = carryOut(song, drop);

    expect(typesOf(commands)).toEqual(["movePlacement"]);
    expect(hasReplace(commands)).toBe(place.covers);
    expect(placementId).toBe("verse-1");
    expect(placementOf(after, "verse-1")).toEqual({
      id: "verse-1",
      sectionId: "verse",
      bar: place.bar,
    });
    expect(after.placements).toHaveLength(2);
    expect(freeNoteIds(after)).toEqual(place.freeAfter);
  });

  test.each(places)("places a linked copy at bar $bar (covers notes: $covers)", (place) => {
    const song = makeSong();
    const drop = placeDrop(song, "verse-1", place.bar, "link");
    const { commands, placementId, after } = carryOut(song, drop);

    expect(typesOf(commands)).toEqual(["placeSection"]);
    expect(hasReplace(commands)).toBe(place.covers);
    expect(placementId).not.toBe("verse-1");
    expect(placementOf(after, placementId)).toMatchObject({ sectionId: "verse", bar: place.bar });
    expect(placementOf(after, "verse-1")).toMatchObject({ sectionId: "verse", bar: 1 });
    expect(after.sections).toHaveLength(2);
    expect(freeNoteIds(after)).toEqual(place.freeAfter);
  });

  test.each(places)("places an independent copy at bar $bar (covers notes: $covers)", (place) => {
    const song = makeSong();
    const drop = placeDrop(song, "verse-1", place.bar, "independent");
    const { commands, placementId, after } = carryOut(song, drop);

    expect(typesOf(commands)).toEqual(["placeSection", "makeIndependent"]);
    expect(hasReplace(commands)).toBe(place.covers);
    expect(placementId).not.toBe("verse-1");
    const copy = placementOf(after, placementId)!;
    expect(copy.bar).toBe(place.bar);
    expect(["verse", "hook"]).not.toContain(copy.sectionId);
    expect(placementOf(after, "verse-1")).toMatchObject({ sectionId: "verse", bar: 1 });
    expect(soundIn(after, placementId)).toEqual([
      { trackId: "lead", start: place.bar * BAR + 10, pitch: 60 },
      { trackId: "bass", start: (place.bar + 1) * BAR + 20, pitch: 60 },
    ]);
    expect(freeNoteIds(after)).toEqual(place.freeAfter);
  });

  test("makes linked copies that follow the original and independent copies that do not", () => {
    const song = makeSong();
    const pitchesAfterChange = (mode: (typeof COPY_MODES)[number]) => {
      const { placementId, after } = carryOut(song, placeDrop(song, "verse-1", 5, mode));
      const changed = applyCommand(after, {
        type: "updateNotes",
        changes: [{ noteId: "v-lead", placementId: "verse-1", pitch: 72 }],
      });
      return soundIn(changed, placementId).map(({ pitch }) => pitch);
    };
    expect(pitchesAfterChange("link")).toEqual([72, 60]);
    expect(pitchesAfterChange("independent")).toEqual([60, 60]);
  });

  test("gives no commands for a move to its own bar", () => {
    const song = makeSong();
    const drop = placeDrop(song, "verse-1", 1, "move");
    expect(dropCommands(song, drop, idMaker())).toEqual({ commands: [], placementId: "verse-1" });
  });

  test.each(PLACE_MODES)("gives no commands for a %s with a problem", (mode) => {
    const song = makeSong();
    const drop = placeDrop(song, "verse-1", 6, mode);
    expect(dropCommands(song, drop, idMaker())).toEqual({ commands: [], placementId: "verse-1" });
  });

  test("gives no commands and no placement for a create with a problem", () => {
    const song = makeSong();
    const point = { bar: 7, trackId: "bass" };
    const drop = createDrop(song, point, point);
    expect(dropCommands(song, drop, idMaker())).toEqual({ commands: [], placementId: null });
  });
});
