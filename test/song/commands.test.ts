// Tests the commands that make and change a song, with a check of the song rules after each one.
import { describe, expect, test } from "bun:test";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { createInstrument } from "../../src/instruments/instrument.ts";
import { InstrumentError, type Instrument } from "../../src/instruments/model.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import {
  SongError,
  type MelodyTrack,
  type Placement,
  type Section,
  type SectionPart,
  type Song,
  type SongErrorCode,
  type SongNote,
  type Track,
} from "../../src/song/model.ts";
import { instrumentIdsOf } from "../../src/song/query.ts";
import { trackWith } from "./build.ts";
import { deepFreeze, expectValidSong } from "./songRules.ts";

/** Ticks in one bar of 4 beats. */
const BAR = 96;
const PRESET = PRESETS[0]!.id;
const OTHER_PRESET = PRESETS[1]!.id;

function note(id: string, start: number, length = 10, pitch = 60): SongNote {
  return { id, pitch, start, length, velocity: 0.5 };
}

/** Make a track. Its instrument has the id of the track, if no other id is given. */
function track(id: string, notes: SongNote[] = [], instrumentId = id): MelodyTrack {
  return { id, instrumentId, volume: 0.6, muted: false, solo: false, notes };
}

/** Make a frozen, valid song of 8 bars, with the instruments that its tracks use. */
function makeSong(changes: Partial<Song> = {}): Song {
  const instrumentIds = new Set(changes.tracks?.flatMap(instrumentIdsOf));
  const song: Song = {
    version: 3,
    title: "Test",
    tempo: 120,
    beatsPerBar: 4,
    bars: 8,
    instruments: [...instrumentIds].map((id) => createInstrument(id, PRESET)),
    tracks: [],
    sections: [],
    placements: [],
    ...changes,
  };
  expectValidSong(song);
  return deepFreeze(song);
}

/**
 * Eight bars with sections and free notes:
 *
 *   bar     0   1   2   3   4   5   6   7
 *   lead   [verse-1] f1  f2 [verse-2]     f3
 *   bass   [verse-1]        [verse-2]
 *   drums          [fill-1]          x1
 *
 * f2 starts 6 ticks before verse-2 and sounds into it. f3 ends with the song, and v2
 * ends with its section. Each track has its own instrument; no track uses "spare".
 */
function arrangedSong(): Song {
  return makeSong({
    instruments: ["lead", "spare", "bass", "drums"].map((id) => createInstrument(id, PRESET)),
    tracks: [
      track("lead", [
        note("f1", 2 * BAR + 10),
        note("f2", 4 * BAR - 6, 30),
        note("f3", 7 * BAR, BAR),
      ]),
      track("bass"),
      track("drums", [note("x1", 6 * BAR)]),
    ],
    sections: [
      {
        id: "verse",
        name: "Verse",
        color: 0,
        bars: 2,
        parts: [
          { trackId: "lead", notes: [note("v1", 0, 24), note("v2", 100, 92)] },
          { trackId: "bass", notes: [note("b1", 48, 10, 40)] },
        ],
      },
      {
        id: "fill",
        name: "Fill",
        color: 1,
        bars: 1,
        parts: [{ trackId: "drums", notes: [note("d1", 0)] }],
      },
    ],
    placements: [
      { id: "verse-1", sectionId: "verse", bar: 0 },
      { id: "fill-1", sectionId: "fill", bar: 2 },
      { id: "verse-2", sectionId: "verse", bar: 4 },
    ],
  });
}

/** Eight bars without sections. Bar 1 is the interesting one. */
function looseSong(): Song {
  return makeSong({
    tracks: [
      track("lead", [
        note("before", BAR - 6, 30),
        note("first", BAR, 24),
        note("over-end", 2 * BAR - 12, 100),
        note("after", 2 * BAR),
      ]),
      track("bass", [note("bass-note", BAR + 4)]),
      track("drums"),
    ],
  });
}

/** Apply a command to a frozen song and make sure that the result is valid. */
function apply(song: Song, command: SongCommand): Song {
  const result = applyCommand(deepFreeze(song), deepFreeze(command));
  expectValidSong(result);
  return result;
}

function applyAll(song: Song, commands: SongCommand[]): Song {
  return commands.reduce(apply, song);
}

/** Return what a call throws; undefined if it does not throw. */
function errorOf(call: () => unknown): unknown {
  try {
    call();
  } catch (error) {
    return error;
  }
  return undefined;
}

/** Check that a command fails with one of the codes and leaves the song as it was. */
function expectFailure(song: Song, command: SongCommand, ...codes: SongErrorCode[]): void {
  const before = structuredClone(song);
  const error = errorOf(() => applyCommand(deepFreeze(song), deepFreeze(command)));
  expect(error).toBeInstanceOf(SongError);
  expect(codes).toContain((error as SongError).code);
  expect(song).toEqual(before);
}

/** Make one test for each command that must fail on `arrangedSong`. */
function testFailures(cases: [name: string, code: SongErrorCode, command: SongCommand][]): void {
  for (const [name, code, command] of cases) {
    test(`fails with ${code}: ${name}`, () => expectFailure(arrangedSong(), command, code));
  }
}

/** Check that a command passes on the InstrumentError for each kind of bad instrument. */
function expectInstrumentErrors(toCommand: (instrument: Instrument) => SongCommand): void {
  const good = createInstrument("spare", PRESET);
  const cases: [Instrument, InstrumentError["code"]][] = [
    [{ ...good, presetId: "no-such-preset" }, "unknown-preset"],
    [{ ...good, controls: { ...good.controls, sustain: 2 } }, "invalid-data"],
  ];
  for (const [instrument, code] of cases) {
    const error = errorOf(() => applyCommand(arrangedSong(), toCommand(instrument)));
    expect(error).toBeInstanceOf(InstrumentError);
    expect((error as InstrumentError).code).toBe(code);
  }
}

function instrumentOf(song: Song, id: string): Instrument {
  const found = song.instruments.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Instrument ${id} is missing.`);
  return found;
}

function trackOf(song: Song, id: string): Track {
  const found = song.tracks.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Track ${id} is missing.`);
  return found;
}

function sectionOf(song: Song, id: string): Section {
  const found = song.sections.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`Section ${id} is missing.`);
  return found;
}

function partOf(song: Song, sectionId: string, trackId: string): SectionPart {
  const found = sectionOf(song, sectionId).parts.find((part) => part.trackId === trackId);
  if (!found) throw new Error(`Section ${sectionId} has no part on ${trackId}.`);
  return found;
}

function idsOf(items: { id: string }[]): string[] {
  return items.map(({ id }) => id);
}

describe("createSong", () => {
  test("makes an empty song with the default settings", () => {
    const song = createSong();
    expect(song).toEqual({
      version: 3,
      title: "Untitled",
      tempo: 110,
      beatsPerBar: 4,
      bars: 16,
      instruments: [],
      tracks: [],
      sections: [],
      placements: [],
    });
    expectValidSong(song);
  });

  test("uses the given options and the defaults for the others", () => {
    const song = createSong({ title: "", bars: 64, beatsPerBar: 3, tempo: 40 });
    expect(song).toMatchObject({ title: "", bars: 64, beatsPerBar: 3, tempo: 40 });
    expectValidSong(song);
    expect(createSong({ bars: 1 })).toMatchObject({ title: "Untitled", bars: 1, tempo: 110 });
  });

  test.each([
    { bars: 0 },
    { bars: 257 },
    { bars: 2.5 },
    { tempo: 39 },
    { tempo: 241 },
    { tempo: NaN },
    { beatsPerBar: 5 as never },
    { title: 7 as never },
  ])("fails with invalid-data for %p", (options) => {
    const error = errorOf(() => createSong(options));
    expect(error).toBeInstanceOf(SongError);
    expect((error as SongError).code).toBe("invalid-data");
  });
});

describe("unknown commands", () => {
  testFailures([
    ["an unknown type", "invalid-data", { type: "explode" } as never],
    ["a type that each object inherits", "invalid-data", { type: "toString" } as never],
  ]);
});

describe("parts that a command does not touch", () => {
  const all = ["lead", "bass", "drums"];
  const cases: [command: SongCommand, tracks: string[], sections: string[]][] = [
    [{ type: "setTitle", title: "New" }, all, ["verse", "fill"]],
    [{ type: "setBars", bars: 9 }, all, ["verse", "fill"]],
    [
      { type: "addInstrument", instrument: createInstrument("new", PRESET) },
      all,
      ["verse", "fill"],
    ],
    [
      { type: "updateInstrument", instrument: createInstrument("lead", OTHER_PRESET) },
      all,
      ["verse", "fill"],
    ],
    [{ type: "removeInstrument", instrumentId: "spare" }, all, ["verse", "fill"]],
    [{ type: "addTrack", trackId: "new", instrumentId: "bass" }, all, ["verse", "fill"]],
    [{ type: "removeTrack", trackId: "drums" }, ["lead", "bass"], ["verse"]],
    [{ type: "moveTrack", trackId: "lead", toIndex: 1 }, all, ["fill"]],
    [{ type: "setMix", trackId: "lead", volume: 0.1 }, ["bass", "drums"], ["verse", "fill"]],
    [
      { type: "setTrackInstrument", trackId: "lead", instrumentId: "bass" },
      ["bass", "drums"],
      ["verse", "fill"],
    ],
    [
      { type: "addNotes", trackId: "bass", notes: [note("n", 3 * BAR)] },
      ["lead", "drums"],
      ["verse", "fill"],
    ],
    [{ type: "addNotes", trackId: "bass", notes: [note("n", 0)] }, all, ["fill"]],
    [
      { type: "updateNotes", changes: [{ noteId: "f1", placementId: null, pitch: 1 }] },
      ["bass", "drums"],
      ["verse", "fill"],
    ],
    [{ type: "removeNotes", noteIds: ["v1"] }, all, ["fill"]],
    [
      {
        type: "createSection",
        sectionId: "s",
        placementId: "p",
        trackIds: ["drums"],
        bar: 6,
        bars: 1,
      },
      ["lead", "bass"],
      ["verse", "fill"],
    ],
    [{ type: "renameSection", sectionId: "verse", name: "New" }, all, ["fill"]],
    [
      { type: "placeSection", placementId: "p", sectionId: "verse", bar: 2, replace: true },
      ["bass", "drums"],
      ["verse", "fill"],
    ],
    [{ type: "movePlacement", placementId: "fill-1", bar: 3 }, all, ["verse", "fill"]],
    [{ type: "removePlacement", placementId: "verse-1" }, all, ["verse", "fill"]],
    [{ type: "makeIndependent", placementId: "verse-2", sectionId: "s" }, all, ["verse", "fill"]],
    [{ type: "removeBracket", placementId: "fill-1" }, ["lead", "bass"], ["verse"]],
  ];
  for (const [command, trackIds, sectionIds] of cases) {
    test(`keep their identity: ${JSON.stringify(command).slice(0, 70)}`, () => {
      const song = arrangedSong();
      const result = apply(song, command);
      for (const id of trackIds) expect(trackOf(result, id)).toBe(trackOf(song, id));
      for (const id of sectionIds) expect(sectionOf(result, id)).toBe(sectionOf(song, id));
      const changedId = "instrument" in command ? command.instrument.id : undefined;
      for (const instrument of result.instruments) {
        if (instrument.id === changedId) continue;
        expect(instrument).toBe(instrumentOf(song, instrument.id));
      }
    });
  }
});

describe("setTitle and setTempo", () => {
  test("change only the title, also to an empty one", () => {
    const song = arrangedSong();
    expect(apply(song, { type: "setTitle", title: "" })).toEqual({ ...song, title: "" });
  });

  test("change only the tempo, up to both limits", () => {
    const song = arrangedSong();
    for (const tempo of [40, 99.5, 240]) {
      expect(apply(song, { type: "setTempo", tempo })).toEqual({ ...song, tempo });
    }
  });

  testFailures([
    ["a title that is not a string", "invalid-data", { type: "setTitle", title: 1 as never }],
    ["a tempo below the limit", "invalid-data", { type: "setTempo", tempo: 39.9 }],
    ["a tempo above the limit", "invalid-data", { type: "setTempo", tempo: 240.1 }],
    ["a tempo that is not a number", "invalid-data", { type: "setTempo", tempo: NaN }],
  ]);
});

describe("setBeatsPerBar", () => {
  test("keeps the number of bars and the starts, and cuts notes at the new end", () => {
    // Four bars: 384 ticks before, 288 after.
    const song = makeSong({
      bars: 4,
      tracks: [track("lead", [note("a", 100, 20), note("b", 280, 50)])],
    });
    const result = apply(song, { type: "setBeatsPerBar", beatsPerBar: 3 });
    expect(result).toMatchObject({ bars: 4, beatsPerBar: 3 });
    expect(trackOf(result, "lead").notes).toEqual([note("a", 100, 20), note("b", 280, 8)]);
  });

  test("makes the song longer without a change to the notes", () => {
    const song = makeSong({ beatsPerBar: 2, tracks: [track("lead", [note("a", 383, 1)])] });
    const result = apply(song, { type: "setBeatsPerBar", beatsPerBar: 4 });
    expect(result).toEqual({ ...song, beatsPerBar: 4 });
  });

  test("fails with outside-song if a note starts at the new end", () => {
    const song = makeSong({ bars: 4, tracks: [track("lead", [note("a", 288)])] });
    expectFailure(song, { type: "setBeatsPerBar", beatsPerBar: 3 }, "outside-song");
  });

  test("fails with invalid-data for a number of beats that is not permitted", () => {
    for (const beatsPerBar of [1, 5, 2.5]) {
      const command = { type: "setBeatsPerBar", beatsPerBar } as SongCommand;
      expectFailure(looseSong(), command, "invalid-data");
    }
  });

  testFailures([
    ["a song with sections", "has-sections", { type: "setBeatsPerBar", beatsPerBar: 3 }],
    ["sections and the same value", "has-sections", { type: "setBeatsPerBar", beatsPerBar: 4 }],
  ]);
});

describe("setBars", () => {
  test("makes the song longer without a change to the notes", () => {
    const song = arrangedSong();
    expect(apply(song, { type: "setBars", bars: 256 })).toEqual({ ...song, bars: 256 });
  });

  test("cuts free notes that sound over the new end", () => {
    const song = makeSong({ tracks: [track("lead", [note("a", BAR - 1, 300), note("b", BAR)])] });
    const result = apply(song, { type: "setBars", bars: 2 });
    expect(trackOf(result, "lead").notes).toEqual([note("a", BAR - 1, BAR + 1), note("b", BAR)]);
  });

  test("fails with outside-song if a note starts at the new end", () => {
    const song = makeSong({ tracks: [track("lead", [note("a", 2 * BAR)])] });
    expectFailure(song, { type: "setBars", bars: 2 }, "outside-song");
  });

  test("permits a placement that ends at the new end, but not one that ends after it", () => {
    const song = applyAll(arrangedSong(), [{ type: "removeNotes", noteIds: ["f3", "x1"] }]);
    expect(apply(song, { type: "setBars", bars: 6 })).toEqual({ ...song, bars: 6 });
    expectFailure(song, { type: "setBars", bars: 5 }, "outside-song");
  });

  testFailures([
    ["no bars", "invalid-data", { type: "setBars", bars: 0 }],
    ["too many bars", "invalid-data", { type: "setBars", bars: 257 }],
    ["a part of a bar", "invalid-data", { type: "setBars", bars: 8.5 }],
  ]);
});

describe("addInstrument", () => {
  function add(id: string, name = "Mine"): SongCommand {
    return { type: "addInstrument", instrument: { ...createInstrument(id, OTHER_PRESET), name } };
  }

  test("adds the instrument at the end and changes nothing else", () => {
    const song = arrangedSong();
    const added = { ...createInstrument("new", OTHER_PRESET), name: "Mine" };
    expect(apply(song, add("new"))).toEqual({ ...song, instruments: [...song.instruments, added] });
  });

  test("permits two instruments with the same name", () => {
    const result = applyAll(makeSong(), [add("a", "Same"), add("b", "Same")]);
    expect(result.instruments.map(({ name }) => name)).toEqual(["Same", "Same"]);
  });

  test("copies the instrument, so that later changes to the given object have no effect", () => {
    const instrument = createInstrument("new", PRESET);
    const original = structuredClone(instrument);
    const result = applyCommand(arrangedSong(), { type: "addInstrument", instrument });
    instrument.name = "Changed";
    instrument.controls.attack = 3;
    expect(instrumentOf(result, "new")).toEqual(original);
  });

  test("permits 64 instruments and fails with invalid-data for the next one", () => {
    const commands = Array.from({ length: 64 }, (_, index) => add(`i${index}`));
    const full = applyAll(makeSong(), commands);
    expect(full.instruments).toHaveLength(64);
    expectFailure(full, add("i64"), "invalid-data");
  });

  test("passes on the InstrumentError for an unknown preset or invalid controls", () => {
    expectInstrumentErrors((instrument) => ({
      type: "addInstrument",
      instrument: { ...instrument, id: "new" },
    }));
  });

  testFailures([
    ["a used id", "invalid-data", add("lead")],
    ["an empty name", "invalid-data", add("new", "")],
  ]);
});

describe("updateInstrument", () => {
  test("replaces the instrument at the same index and changes nothing else", () => {
    const song = arrangedSong();
    const good = createInstrument("spare", OTHER_PRESET);
    const instrument = { ...good, name: "Mine", controls: { ...good.controls, attack: 1.5 } };
    const [lead, , bass, drums] = song.instruments;
    expect(apply(song, { type: "updateInstrument", instrument })).toEqual({
      ...song,
      instruments: [lead!, instrument, bass!, drums!],
    });
  });

  test("permits the name of another instrument", () => {
    const song = apply(arrangedSong(), {
      type: "updateInstrument",
      instrument: { ...createInstrument("lead", PRESET), name: "Same" },
    });
    const instrument = { ...createInstrument("bass", PRESET), name: "Same" };
    const result = apply(song, { type: "updateInstrument", instrument });
    expect(instrumentOf(result, "bass").name).toBe("Same");
  });

  test("is possible in a song with the maximum number of instruments", () => {
    const instruments = Array.from({ length: 64 }, (_, index) =>
      createInstrument(`i${index}`, PRESET),
    );
    const instrument = createInstrument("i63", OTHER_PRESET);
    const result = apply(makeSong({ instruments }), { type: "updateInstrument", instrument });
    expect(result.instruments).toEqual([...instruments.slice(0, 63), instrument]);
  });

  test("passes on the InstrumentError for an unknown preset or invalid controls", () => {
    expectInstrumentErrors((instrument) => ({ type: "updateInstrument", instrument }));
  });

  testFailures([
    [
      "an unknown instrument",
      "not-found",
      { type: "updateInstrument", instrument: createInstrument("missing", PRESET) },
    ],
    [
      "an empty name",
      "invalid-data",
      { type: "updateInstrument", instrument: { ...createInstrument("lead", PRESET), name: "" } },
    ],
  ]);
});

describe("removeInstrument", () => {
  test("removes an instrument that no track uses and keeps the order of the others", () => {
    const song = arrangedSong();
    const result = apply(song, { type: "removeInstrument", instrumentId: "spare" });
    const [lead, , bass, drums] = song.instruments;
    expect(result).toEqual({ ...song, instruments: [lead!, bass!, drums!] });
  });

  test("fails with in-use until the last track stops using a shared instrument", () => {
    const remove: SongCommand = { type: "removeInstrument", instrumentId: "shared" };
    const shared = makeSong({
      instruments: [createInstrument("shared", PRESET), createInstrument("other", PRESET)],
      tracks: [track("a", [], "shared"), track("b", [], "shared")],
    });
    expectFailure(shared, remove, "in-use");
    const usedOnce = apply(shared, {
      type: "setTrackInstrument",
      trackId: "a",
      instrumentId: "other",
    });
    expectFailure(usedOnce, remove, "in-use");
    const unused = apply(usedOnce, { type: "removeTrack", trackId: "b" });
    expect(idsOf(apply(unused, remove).instruments)).toEqual(["other"]);
  });

  testFailures([
    [
      "an unknown instrument",
      "not-found",
      { type: "removeInstrument", instrumentId: "missing" },
    ],
  ]);
});

describe("addTrack", () => {
  test("adds a track at the end with the default mix and no notes", () => {
    const song = arrangedSong();
    const result = apply(song, { type: "addTrack", trackId: "new", instrumentId: "spare" });
    const added: Track = {
      id: "new",
      instrumentId: "spare",
      volume: 0.8,
      muted: false,
      solo: false,
      notes: [],
    };
    expect(result).toEqual({ ...song, tracks: [...song.tracks, added] });
  });

  test("permits 16 tracks with one instrument and fails with invalid-data for one more", () => {
    const add = (index: number): SongCommand => {
      return { type: "addTrack", trackId: `t${index}`, instrumentId: "shared" };
    };
    const song = makeSong({ instruments: [createInstrument("shared", PRESET)] });
    const full = applyAll(song, Array.from({ length: 16 }, (_, index) => add(index)));
    expect(full.tracks.map(({ instrumentId }) => instrumentId)).toEqual(Array(16).fill("shared"));
    expect(full.instruments).toEqual(song.instruments);
    expectFailure(full, add(16), "invalid-data");
  });

  testFailures([
    ["a used id", "invalid-data", { type: "addTrack", trackId: "bass", instrumentId: "spare" }],
    [
      "an unknown instrument",
      "not-found",
      { type: "addTrack", trackId: "new", instrumentId: "missing" },
    ],
  ]);
});

describe("removeTrack", () => {
  test("removes the track's parts but keeps a section that has other parts", () => {
    const song = arrangedSong();
    const result = apply(song, { type: "removeTrack", trackId: "lead" });
    expect(idsOf(result.tracks)).toEqual(["bass", "drums"]);
    expect(sectionOf(result, "verse").parts).toEqual([partOf(song, "verse", "bass")]);
    expect(result.placements).toEqual(song.placements);
  });

  test("removes a section without other parts, and its placements", () => {
    const result = apply(arrangedSong(), { type: "removeTrack", trackId: "drums" });
    expect(idsOf(result.sections)).toEqual(["verse"]);
    expect(idsOf(result.placements)).toEqual(["verse-1", "verse-2"]);
  });

  test("keeps the instrument of the track in the song", () => {
    const song = applyAll(createSong(), trackWith("lead", PRESET));
    const result = apply(song, { type: "removeTrack", trackId: "lead" });
    expect(result.tracks).toEqual([]);
    expect(result.instruments).toEqual([createInstrument("lead", PRESET)]);
  });

  testFailures([
    ["an unknown track", "not-found", { type: "removeTrack", trackId: "missing" }],
  ]);
});

describe("moveTrack", () => {
  test.each([
    ["lead", 2, ["bass", "drums", "lead"]],
    ["lead", 1, ["bass", "lead", "drums"]],
    ["drums", 0, ["drums", "lead", "bass"]],
    ["bass", 1, ["lead", "bass", "drums"]],
  ] as const)("moves %s so that its index is %i", (trackId, toIndex, order) => {
    const result = apply(arrangedSong(), { type: "moveTrack", trackId, toIndex });
    expect(idsOf(result.tracks)).toEqual([...order]);
  });

  test("puts the parts of the sections in the new track order", () => {
    const song = arrangedSong();
    const result = apply(song, { type: "moveTrack", trackId: "lead", toIndex: 2 });
    expect(sectionOf(result, "verse").parts).toEqual([
      partOf(song, "verse", "bass"),
      partOf(song, "verse", "lead"),
    ]);
  });

  testFailures([
    ["an unknown track", "not-found", { type: "moveTrack", trackId: "missing", toIndex: 0 }],
    ["an index below 0", "invalid-data", { type: "moveTrack", trackId: "lead", toIndex: -1 }],
    ["an index after the end", "invalid-data", { type: "moveTrack", trackId: "lead", toIndex: 3 }],
    ["a broken index", "invalid-data", { type: "moveTrack", trackId: "lead", toIndex: 0.5 }],
  ]);
});

describe("setTrackInstrument", () => {
  test("changes only the instrument of the track, also to one that another track uses", () => {
    const song = arrangedSong();
    for (const instrumentId of ["spare", "bass"]) {
      const [lead, bass, drums] = song.tracks;
      expect(apply(song, { type: "setTrackInstrument", trackId: "lead", instrumentId })).toEqual({
        ...song,
        tracks: [{ ...(lead as MelodyTrack), instrumentId }, bass!, drums!],
      });
    }
  });

  testFailures([
    [
      "an unknown track",
      "not-found",
      { type: "setTrackInstrument", trackId: "missing", instrumentId: "spare" },
    ],
    [
      "an unknown instrument",
      "not-found",
      { type: "setTrackInstrument", trackId: "lead", instrumentId: "missing" },
    ],
  ]);
});

describe("setMix", () => {
  test("changes each given field and keeps the others", () => {
    const song = arrangedSong();
    const lead = trackOf(song, "lead");
    for (const change of [{ volume: 0 }, { volume: 1 }, { muted: true }, { solo: true }]) {
      const result = apply(song, { type: "setMix", trackId: "lead", ...change });
      expect(trackOf(result, "lead")).toEqual({ ...lead, ...change });
    }
  });

  testFailures([
    ["an unknown track", "not-found", { type: "setMix", trackId: "missing", volume: 1 }],
    ["a volume below 0", "invalid-data", { type: "setMix", trackId: "lead", volume: -0.1 }],
    ["a volume above 1", "invalid-data", { type: "setMix", trackId: "lead", volume: 1.1 }],
    ["a volume of NaN", "invalid-data", { type: "setMix", trackId: "lead", volume: NaN }],
  ]);
});

describe("addNotes", () => {
  function add(trackId: string, ...notes: SongNote[]): SongCommand {
    return { type: "addNotes", trackId, notes };
  }

  test("adds free notes and sorts them by start, pitch and id", () => {
    const result = apply(
      arrangedSong(),
      add(
        "bass",
        note("z", 3 * BAR, 10, 50),
        note("late", 7 * BAR),
        note("a", 3 * BAR, 10, 50),
        note("low", 3 * BAR, 10, 49),
      ),
    );
    expect(trackOf(result, "bass").notes).toEqual([
      note("low", 3 * BAR, 10, 49),
      note("a", 3 * BAR, 10, 50),
      note("z", 3 * BAR, 10, 50),
      note("late", 7 * BAR),
    ]);
  });

  test("cuts a free note at the end of the song", () => {
    const result = apply(arrangedSong(), add("bass", note("n", 8 * BAR - 5, 100)));
    expect(trackOf(result, "bass").notes).toEqual([note("n", 8 * BAR - 5, 5)]);
  });

  test("puts a note that starts in a placement into the section, cut at its end", () => {
    const song = arrangedSong();
    // In the second bar of the second copy.
    const result = apply(song, add("bass", note("n", 5 * BAR + 4, 300)));
    expect(partOf(result, "verse", "bass").notes).toEqual([
      note("b1", 48, 10, 40),
      note("n", BAR + 4, BAR - 4),
    ]);
    expect(trackOf(result, "bass").notes).toEqual([]);
  });

  test("uses the first tick and the last tick of a placement, but not the end tick", () => {
    const result = apply(
      arrangedSong(),
      add(
        "bass",
        note("before", 4 * BAR - 1, 50),
        note("first", 4 * BAR),
        note("last", 6 * BAR - 1),
        note("end", 6 * BAR),
      ),
    );
    // "before" sounds into the placement and is not cut.
    expect(trackOf(result, "bass").notes).toEqual([
      note("before", 4 * BAR - 1, 50),
      note("end", 6 * BAR),
    ]);
    expect(idsOf(partOf(result, "verse", "bass").notes)).toEqual(["first", "b1", "last"]);
  });

  test("makes a free note where only other tracks have a placement", () => {
    const result = apply(arrangedSong(), add("drums", note("n", 0)));
    expect(idsOf(trackOf(result, "drums").notes)).toEqual(["n", "x1"]);
  });

  testFailures([
    ["an unknown track", "not-found", add("missing", note("n", 0))],
    ["the id of a free note", "invalid-data", add("bass", note("f1", 3 * BAR))],
    ["the id of a section note", "invalid-data", add("bass", note("v1", 3 * BAR))],
    ["the same new id twice", "invalid-data", add("bass", note("n", 0), note("n", 3 * BAR))],
    ["an empty id", "invalid-data", add("bass", note("", 0))],
    ["a start before the song", "outside-song", add("bass", note("n", -1))],
    ["a start at the end of the song", "outside-song", add("bass", note("n", 8 * BAR))],
    ["a start between ticks", "invalid-data", add("bass", note("n", 1.5))],
    ["no length", "invalid-data", add("bass", note("n", 0, 0))],
    ["a length between ticks", "invalid-data", add("bass", note("n", 0, 1.5))],
    ["a pitch below 0", "invalid-data", add("bass", note("n", 0, 1, -1))],
    ["a pitch above 127", "invalid-data", add("bass", note("n", 0, 1, 128))],
    ["a pitch between semitones", "invalid-data", add("bass", note("n", 0, 1, 60.5))],
    ["too much velocity", "invalid-data", add("bass", { ...note("n", 0), velocity: 1.1 })],
    ["a velocity below 0", "invalid-data", add("bass", { ...note("n", 0), velocity: -0.1 })],
    ["one bad note after a good one", "invalid-data", add("bass", note("n", 0), note("m", 0, 0))],
  ]);
});

describe("updateNotes", () => {
  type Change = Extract<SongCommand, { type: "updateNotes" }>["changes"][number];

  function update(...changes: Change[]): SongCommand {
    return { type: "updateNotes", changes };
  }

  test("changes the given fields of a free note and keeps the others", () => {
    const result = apply(
      arrangedSong(),
      update({ noteId: "f1", placementId: null, pitch: 72, velocity: 1 }),
    );
    const changed = { ...note("f1", 2 * BAR + 10, 10, 72), velocity: 1 };
    expect(trackOf(result, "lead").notes[0]).toEqual(changed);
  });

  test("sorts the notes again after a move", () => {
    const song = arrangedSong();
    const result = apply(song, update({ noteId: "f1", placementId: null, start: 7 * BAR + 1 }));
    expect(idsOf(trackOf(result, "lead").notes)).toEqual(["f2", "f3", "f1"]);
  });

  test("keeps a section note at its place if the start is absent", () => {
    const result = apply(
      arrangedSong(),
      update({ noteId: "v2", placementId: "verse-2", pitch: 72, length: 5 }),
    );
    expect(partOf(result, "verse", "lead").notes).toEqual([
      note("v1", 0, 24),
      note("v2", 100, 5, 72),
    ]);
  });

  test("counts the start of a section note from the start of the song", () => {
    const result = apply(
      arrangedSong(),
      update({ noteId: "v1", placementId: "verse-2", start: 4 * BAR + 30 }),
    );
    expect(partOf(result, "verse", "lead").notes[0]).toEqual(note("v1", 30, 24));
  });

  test("moves a note from one copy into another copy of the section", () => {
    const song = arrangedSong();
    const result = apply(song, update({ noteId: "v1", placementId: "verse-2", start: 50 }));
    expect(partOf(result, "verse", "lead").notes[0]).toEqual(note("v1", 50, 24));
  });

  test("makes a section note free if it moves out, with its full length", () => {
    const result = apply(
      arrangedSong(),
      update({ noteId: "v2", placementId: "verse-2", start: 3 * BAR }),
    );
    expect(idsOf(partOf(result, "verse", "lead").notes)).toEqual(["v1"]);
    expect(trackOf(result, "lead").notes).toContainEqual(note("v2", 3 * BAR, 92));
  });

  test("puts a free note into a section if it moves in, cut at the section's end", () => {
    const result = apply(
      arrangedSong(),
      update({ noteId: "f1", placementId: null, start: 4 * BAR + 150, length: 100 }),
    );
    expect(idsOf(trackOf(result, "lead").notes)).toEqual(["f2", "f3"]);
    expect(partOf(result, "verse", "lead").notes).toContainEqual(note("f1", 150, 42));
  });

  test("cuts a longer note only at the end of its section or of the song", () => {
    const result = apply(
      arrangedSong(),
      update(
        { noteId: "v1", placementId: "verse-1", length: 500 },
        { noteId: "f1", placementId: null, length: 400 },
        { noteId: "f2", placementId: null, length: 5000 },
      ),
    );
    expect(partOf(result, "verse", "lead").notes[0]).toEqual(note("v1", 0, 2 * BAR));
    // Both sound through verse-2.
    expect(trackOf(result, "lead").notes.slice(0, 2)).toEqual([
      note("f1", 2 * BAR + 10, 400),
      note("f2", 4 * BAR - 6, 4 * BAR + 6),
    ]);
  });

  test("changes notes on different tracks and keeps each on its track", () => {
    const result = apply(
      arrangedSong(),
      update(
        { noteId: "x1", placementId: null, start: 7 * BAR },
        { noteId: "b1", placementId: "verse-1", start: 3 * BAR },
      ),
    );
    expect(trackOf(result, "drums").notes).toEqual([note("x1", 7 * BAR)]);
    expect(trackOf(result, "bass").notes).toEqual([note("b1", 3 * BAR, 10, 40)]);
  });

  test("fails for a free note with a placement", () => {
    // The contract does not name the code for this case.
    const command = update({ noteId: "f1", placementId: "verse-1", pitch: 1 });
    expectFailure(arrangedSong(), command, "not-found", "invalid-data");
  });

  const free = { noteId: "f1", placementId: null };
  testFailures([
    ["an unknown note", "not-found", update({ noteId: "missing", placementId: null })],
    ["an unknown placement", "not-found", update({ noteId: "v1", placementId: "missing" })],
    ["another section's placement", "not-found", update({ noteId: "v1", placementId: "fill-1" })],
    ["a section note without a placement", "not-found", update({ noteId: "v1", placementId: null })],
    ["the same free note twice", "invalid-data", update(free, { ...free, pitch: 1 })],
    [
      "the same section note in two copies",
      "invalid-data",
      update({ noteId: "v1", placementId: "verse-1" }, { noteId: "v1", placementId: "verse-2" }),
    ],
    ["a start before the song", "outside-song", update({ ...free, start: -1 })],
    ["a start at the end of the song", "outside-song", update({ ...free, start: 8 * BAR })],
    ["a start between ticks", "invalid-data", update({ ...free, start: 200.5 })],
    ["no length", "invalid-data", update({ ...free, length: 0 })],
    ["a pitch above 127", "invalid-data", update({ ...free, pitch: 128 })],
    ["too much velocity", "invalid-data", update({ ...free, velocity: 1.1 })],
  ]);
});

describe("removeNotes", () => {
  test("removes free notes and section notes, and keeps a section without notes", () => {
    const result = apply(arrangedSong(), { type: "removeNotes", noteIds: ["f2", "d1", "v1"] });
    expect(idsOf(trackOf(result, "lead").notes)).toEqual(["f1", "f3"]);
    expect(idsOf(partOf(result, "verse", "lead").notes)).toEqual(["v2"]);
    expect(partOf(result, "fill", "drums").notes).toEqual([]);
    expect(idsOf(result.placements)).toEqual(["verse-1", "fill-1", "verse-2"]);
  });

  testFailures([
    ["an unknown note", "not-found", { type: "removeNotes", noteIds: ["f1", "missing"] }],
  ]);
});

describe("createSection", () => {
  type CreateSection = Extract<SongCommand, { type: "createSection" }>;

  /** Bar 3 of `arrangedSong` is free on all tracks; f2 starts there. */
  function create(changes: Partial<CreateSection> = {}): CreateSection {
    const ids = { sectionId: "new", placementId: "new-1", trackIds: ["lead"] };
    return { type: "createSection", ...ids, bar: 3, bars: 1, ...changes };
  }

  test("moves the notes that start in the range into parts in track order", () => {
    const song = looseSong();
    const result = apply(song, create({ trackIds: ["drums", "lead"], bar: 1, name: "Intro" }));
    expect(result.sections).toEqual([
      {
        id: "new",
        name: "Intro",
        color: 0,
        bars: 1,
        parts: [
          { trackId: "lead", notes: [note("first", 0, 24), note("over-end", BAR - 12, 12)] },
          { trackId: "drums", notes: [] },
        ],
      },
    ]);
    expect(result.placements).toEqual([{ id: "new-1", sectionId: "new", bar: 1 }]);
    // "before" sounds into the range but stays free, with its full length.
    expect(trackOf(result, "lead").notes).toEqual([
      note("before", BAR - 6, 30),
      note("after", 2 * BAR),
    ]);
    expect(trackOf(result, "bass")).toEqual(trackOf(song, "bass"));
  });

  test("permits the whole song as the range", () => {
    const result = apply(looseSong(), create({ trackIds: ["bass"], bar: 0, bars: 8 }));
    expect(partOf(result, "new", "bass").notes).toEqual([note("bass-note", BAR + 4)]);
  });

  test("permits a place directly between placements, and beside one on another track", () => {
    const result = apply(arrangedSong(), create({ trackIds: ["bass"], bar: 2, bars: 2 }));
    expect(idsOf(result.placements)).toEqual(["verse-1", "fill-1", "new-1", "verse-2"]);
  });

  test("names new sections A to Z, then AA, AB, and uses each colour before a repeat", () => {
    const commands = Array.from({ length: 28 }, (_, bar) =>
      create({ sectionId: `s${bar}`, placementId: `p${bar}`, bar }),
    );
    const song = applyAll(makeSong({ bars: 64, tracks: [track("lead")] }), commands);
    const made = commands.map(({ sectionId }) => sectionOf(song, sectionId));
    expect(made.map(({ name }) => name)).toEqual([..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "AA", "AB"]);
    expect(made.map(({ color }) => color)).toEqual(commands.map((_, index) => index % 8));
  });

  test("uses the first free name and the smallest free colour again", () => {
    const song = applyAll(makeSong({ tracks: [track("lead")] }), [
      create({ sectionId: "s0", placementId: "p0", bar: 0 }),
      create({ sectionId: "s1", placementId: "p1", bar: 1 }),
      create({ sectionId: "s2", placementId: "p2", bar: 2 }),
      { type: "removePlacement", placementId: "p1" },
      { type: "renameSection", sectionId: "s0", name: "Intro" },
      create({ sectionId: "s3", placementId: "p3", bar: 3 }),
      create({ sectionId: "s4", placementId: "p4", bar: 4 }),
    ]);
    // "A" is free after the new name, and colour 1 after the removal.
    expect(sectionOf(song, "s3")).toMatchObject({ name: "A", color: 1 });
    expect(sectionOf(song, "s4")).toMatchObject({ name: "B", color: 3 });
  });

  testFailures([
    ["no tracks", "invalid-data", create({ trackIds: [] })],
    ["the same track twice", "invalid-data", create({ trackIds: ["lead", "lead"] })],
    ["an unknown track", "not-found", create({ trackIds: ["lead", "missing"] })],
    ["a used section id", "invalid-data", create({ sectionId: "fill" })],
    ["a used placement id", "invalid-data", create({ placementId: "fill-1" })],
    ["an empty section id", "invalid-data", create({ sectionId: "" })],
    ["an empty placement id", "invalid-data", create({ placementId: "" })],
    ["an empty name", "invalid-data", create({ name: "" })],
    ["no bars", "invalid-data", create({ bars: 0 })],
    ["a range that starts before the song", "outside-song", create({ bar: -1 })],
    ["a range that ends after the song", "outside-song", create({ bar: 7, bars: 2 })],
    ["an overlap on one of the tracks", "overlap", create({ trackIds: ["lead", "drums"], bar: 2 })],
    ["an overlap at the last bar", "overlap", create({ bar: 3, bars: 2 })],
  ]);
});

describe("renameSection", () => {
  test("changes only the name", () => {
    const song = arrangedSong();
    const result = apply(song, { type: "renameSection", sectionId: "fill", name: "Verse" });
    expect(sectionOf(result, "fill")).toEqual({ ...sectionOf(song, "fill"), name: "Verse" });
  });

  testFailures([
    ["an unknown section", "not-found", { type: "renameSection", sectionId: "no", name: "A" }],
    ["an empty name", "invalid-data", { type: "renameSection", sectionId: "fill", name: "" }],
  ]);
});

describe("placeSection", () => {
  type PlaceSection = Extract<SongCommand, { type: "placeSection" }>;

  function place(sectionId: string, bar: number, changes: Partial<PlaceSection> = {}): SongCommand {
    return { type: "placeSection", placementId: "new", sectionId, bar, ...changes };
  }

  test("adds a linked copy and sorts the placements by bar, then id", () => {
    const song = arrangedSong();
    const result = apply(song, place("fill", 4));
    // "new" comes before "verse-2" at the same bar.
    const added: Placement = { id: "new", sectionId: "fill", bar: 4 };
    const [verse1, fill1, verse2] = song.placements;
    expect(result).toEqual({ ...song, placements: [verse1!, fill1!, added, verse2!] });
  });

  test("removes only the covered notes if replace is true", () => {
    const song = arrangedSong();
    const result = apply(song, place("verse", 2, { replace: true }));
    expect(idsOf(trackOf(result, "lead").notes)).toEqual(["f3"]);
    expect(trackOf(result, "drums").notes).toEqual(trackOf(song, "drums").notes);
    expect(idsOf(result.placements)).toEqual(["verse-1", "fill-1", "new", "verse-2"]);
  });

  test("does not cover a note that starts before it and sounds into it", () => {
    const song = makeSong({
      ...arrangedSong(),
      tracks: [track("lead"), track("bass"), track("drums", [note("long", 5 * BAR - 1, 50)])],
    });
    const result = apply(song, place("fill", 5));
    expect(trackOf(result, "drums").notes).toEqual([note("long", 5 * BAR - 1, 50)]);
  });

  testFailures([
    ["an unknown section", "not-found", place("missing", 3)],
    ["a used placement id", "invalid-data", place("fill", 3, { placementId: "verse-1" })],
    ["an empty placement id", "invalid-data", place("fill", 3, { placementId: "" })],
    ["a bar before the song", "outside-song", place("fill", -1)],
    ["an end after the song", "outside-song", place("verse", 7)],
    ["an overlap", "overlap", place("verse", 1)],
    ["an overlap with replace", "overlap", place("verse", 3, { replace: true })],
    ["covered notes", "covers-notes", place("fill", 6)],
    ["covered notes and replace false", "covers-notes", place("fill", 6, { replace: false })],
  ]);
});

describe("movePlacement", () => {
  function move(placementId: string, bar: number, replace?: boolean): SongCommand {
    return { type: "movePlacement", placementId, bar, ...(replace === undefined ? {} : { replace }) };
  }

  test("moves one copy and sorts the placements again", () => {
    const song = arrangedSong();
    const result = apply(song, move("fill-1", 5));
    expect(result.placements).toEqual([
      { id: "verse-1", sectionId: "verse", bar: 0 },
      { id: "verse-2", sectionId: "verse", bar: 4 },
      { id: "fill-1", sectionId: "fill", bar: 5 },
    ]);
    expect(result.tracks).toEqual(song.tracks);
    expect(result.sections).toEqual(song.sections);
  });

  test("permits a move to bars that the copy itself has now", () => {
    const result = apply(arrangedSong(), move("verse-2", 5));
    expect(result.placements.at(-1)).toEqual({ id: "verse-2", sectionId: "verse", bar: 5 });
  });

  test("removes only the covered notes if replace is true", () => {
    const result = apply(arrangedSong(), move("verse-2", 6, true));
    expect(idsOf(trackOf(result, "lead").notes)).toEqual(["f1", "f2"]);
    expect(idsOf(trackOf(result, "drums").notes)).toEqual(["x1"]);
  });

  test("changes nothing if the bar stays the same", () => {
    const song = arrangedSong();
    expect(apply(song, move("verse-2", 4))).toEqual(song);
  });

  testFailures([
    ["an unknown placement", "not-found", move("missing", 3)],
    ["a bar before the song", "outside-song", move("fill-1", -1)],
    ["an end after the song", "outside-song", move("verse-2", 7)],
    ["an overlap with another copy", "overlap", move("verse-2", 1, true)],
    ["covered notes", "covers-notes", move("verse-2", 6)],
  ]);
});

describe("removePlacement", () => {
  test("removes one copy and keeps the section for the others", () => {
    const song = arrangedSong();
    const result = apply(song, { type: "removePlacement", placementId: "verse-1" });
    expect(result).toEqual({ ...song, placements: song.placements.slice(1) });
  });

  test("removes the section and its notes with the last copy", () => {
    const song = arrangedSong();
    const result = apply(song, { type: "removePlacement", placementId: "fill-1" });
    expect(idsOf(result.sections)).toEqual(["verse"]);
    expect(result.tracks).toEqual(song.tracks);
  });

  testFailures([
    ["an unknown placement", "not-found", { type: "removePlacement", placementId: "missing" }],
  ]);
});

describe("makeIndependent", () => {
  function separate(placementId: string, sectionId: string): SongCommand {
    return { type: "makeIndependent", placementId, sectionId };
  }

  test("gives the copy a new section with copies of the notes", () => {
    const song = arrangedSong();
    const result = apply(song, separate("verse-2", "solo"));
    expect(sectionOf(result, "solo")).toEqual({
      id: "solo",
      name: "A",
      color: 2,
      bars: 2,
      parts: [
        { trackId: "lead", notes: [note("v1~solo", 0, 24), note("v2~solo", 100, 92)] },
        { trackId: "bass", notes: [note("b1~solo", 48, 10, 40)] },
      ],
    });
    expect(result.placements).toEqual([
      { id: "verse-1", sectionId: "verse", bar: 0 },
      { id: "fill-1", sectionId: "fill", bar: 2 },
      { id: "verse-2", sectionId: "solo", bar: 4 },
    ]);
    expect(sectionOf(result, "verse")).toEqual(sectionOf(song, "verse"));
  });

  test("fails with invalid-data if the id of a copied note already exists", () => {
    const song = apply(arrangedSong(), {
      type: "addNotes",
      trackId: "drums",
      notes: [note("v1~solo", 7 * BAR)],
    });
    expectFailure(song, separate("verse-2", "solo"), "invalid-data");
  });

  testFailures([
    ["an unknown placement", "not-found", separate("missing", "solo")],
    ["a used section id", "invalid-data", separate("verse-2", "fill")],
    ["an empty section id", "invalid-data", separate("verse-2", "")],
    ["a section with only this copy", "invalid-data", separate("fill-1", "solo")],
  ]);
});

describe("removeBracket", () => {
  test("makes the notes free under new ids if the section has other copies", () => {
    const song = arrangedSong();
    const result = apply(song, { type: "removeBracket", placementId: "verse-2" });
    expect(trackOf(result, "lead").notes).toEqual([
      note("f1", 2 * BAR + 10),
      note("f2", 4 * BAR - 6, 30),
      note("v1~verse-2", 4 * BAR, 24),
      note("v2~verse-2", 4 * BAR + 100, 92),
      note("f3", 7 * BAR, BAR),
    ]);
    expect(trackOf(result, "bass").notes).toEqual([note("b1~verse-2", 4 * BAR + 48, 10, 40)]);
    expect(idsOf(result.placements)).toEqual(["verse-1", "fill-1"]);
    expect(result.sections).toEqual(song.sections);
  });

  test("keeps the ids and removes the section if this was the last copy", () => {
    const result = apply(arrangedSong(), { type: "removeBracket", placementId: "fill-1" });
    expect(trackOf(result, "drums").notes).toEqual([note("d1", 2 * BAR), note("x1", 6 * BAR)]);
    expect(idsOf(result.sections)).toEqual(["verse"]);
    expect(idsOf(result.placements)).toEqual(["verse-1", "verse-2"]);
  });

  test("fails with invalid-data if the new id of a note already exists", () => {
    const song = apply(arrangedSong(), {
      type: "addNotes",
      trackId: "drums",
      notes: [note("v1~verse-2", 7 * BAR)],
    });
    expectFailure(song, { type: "removeBracket", placementId: "verse-2" }, "invalid-data");
  });

  testFailures([
    ["an unknown placement", "not-found", { type: "removeBracket", placementId: "missing" }],
  ]);
});

describe("a long sequence of random commands", () => {
  const STEPS = 600;

  /** Make a generator that always gives the same numbers, 0..1, for a seed (mulberry32). */
  function seededRandom(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state + 0x6d2b79f5) | 0;
      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Make a source of commands that fit the current song. Some have a value or an id
   * that is not permitted. Commands that make the song smaller are less frequent, so
   * that it does not stay empty.
   */
  function commandSource(seed: number): (song: Song) => SongCommand {
    const random = seededRandom(seed);
    let idCount = 0;
    const chance = (probability: number) => random() < probability;
    /** An integer from min to max, both included. */
    const integer = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
    const pick = <T>(items: readonly T[]): T => items[integer(0, items.length - 1)]!;
    const newId = (kind: string) => `${kind}${idCount++}`;
    /** An id of the song, or sometimes an unknown one. Sorted: list order is not in the contract. */
    const knownId = (items: { id: string }[]) =>
      items.length === 0 || chance(0.03) ? "missing" : pick(idsOf(items).sort());

    return (song) => {
      const barTicks = song.beatsPerBar * 24;
      const tick = () => integer(-2, song.bars * barTicks + 2);
      const bar = () => integer(-1, song.bars);
      const trackId = () => knownId(song.tracks);
      const instrumentId = () => knownId(song.instruments);
      const instrument = (id: string): Instrument => {
        const made = createInstrument(id, pick(PRESETS).id);
        return chance(0.1) ? { ...made, name: "" } : made;
      };
      const sectionId = () => knownId(song.sections);
      const placementId = () => knownId(song.placements);
      const newNote = (): SongNote => ({
        id: newId("n"),
        pitch: integer(0, chance(0.03) ? 200 : 127),
        start: tick(),
        length: integer(chance(0.03) ? 0 : 1, 2 * barTicks),
        velocity: random(),
      });
      const freeNotes = song.tracks.flatMap((one) => one.notes);
      const sectionNotes = song.sections.flatMap((section) =>
        section.parts.flatMap((part) =>
          part.notes.map(({ id }) => ({ id, sectionId: section.id })),
        ),
      );
      const noteId = () => knownId([...freeNotes, ...sectionNotes]);
      const change = () => {
        const id = noteId();
        const owner = sectionNotes.find((one) => one.id === id);
        const copies = song.placements.filter((one) => one.sectionId === owner?.sectionId);
        return {
          noteId: id,
          placementId: owner ? pick(idsOf(copies)) : null,
          ...(chance(0.6) ? { start: tick() } : {}),
          ...(chance(0.4) ? { length: integer(1, 2 * barTicks) } : {}),
          ...(chance(0.4) ? { pitch: integer(0, 127) } : {}),
        };
      };

      const growing: (() => SongCommand)[] = [
        () => ({ type: "setTitle", title: newId("title") }),
        () => ({ type: "setTempo", tempo: integer(35, 245) }),
        () => ({ type: "setBeatsPerBar", beatsPerBar: pick([2, 3, 4] as const) }),
        () => ({ type: "setBars", bars: integer(6, 20) }),
        () => ({ type: "addInstrument", instrument: instrument(newId("i")) }),
        () => ({ type: "updateInstrument", instrument: instrument(instrumentId()) }),
        () => ({ type: "addTrack", trackId: newId("t"), instrumentId: instrumentId() }),
        () => ({ type: "moveTrack", trackId: trackId(), toIndex: integer(-1, song.tracks.length) }),
        () => ({
          type: "setTrackInstrument",
          trackId: trackId(),
          instrumentId: instrumentId(),
        }),
        () => ({ type: "setMix", trackId: trackId(), volume: random() * 1.1, solo: chance(0.5) }),
        () => ({ type: "addNotes", trackId: trackId(), notes: [newNote(), newNote()] }),
        () => ({ type: "addNotes", trackId: trackId(), notes: [newNote()] }),
        () => ({ type: "updateNotes", changes: [change()] }),
        () => ({ type: "updateNotes", changes: [change(), change()] }),
        () => ({
          type: "createSection",
          sectionId: newId("s"),
          placementId: newId("p"),
          trackIds: chance(0.5) ? [trackId()] : [trackId(), trackId()],
          bar: bar(),
          bars: integer(1, 3),
        }),
        () => ({ type: "renameSection", sectionId: sectionId(), name: chance(0.9) ? "Same" : "" }),
        () => ({
          type: "placeSection",
          placementId: newId("p"),
          sectionId: sectionId(),
          bar: bar(),
          replace: chance(0.5),
        }),
        () => ({
          type: "movePlacement",
          placementId: placementId(),
          bar: bar(),
          replace: chance(0.5),
        }),
        () => ({
          type: "makeIndependent",
          placementId: placementId(),
          sectionId: newId("s"),
        }),
      ];
      const shrinking: (() => SongCommand)[] = [
        () => ({ type: "removeInstrument", instrumentId: instrumentId() }),
        () => ({ type: "removeTrack", trackId: trackId() }),
        () => ({ type: "removeNotes", noteIds: [noteId()] }),
        () => ({ type: "removePlacement", placementId: placementId() }),
        () => ({ type: "removeBracket", placementId: placementId() }),
      ];
      return pick(chance(0.85) ? growing : shrinking)();
    };
  }

  test.each([1, 2, 3])("keeps the song valid after each step (seed %i)", (seed) => {
    const nextCommand = commandSource(seed);
    const succeeded = new Set<string>();
    let failures = 0;
    let song = deepFreeze(createSong({ bars: 12 }));
    for (let step = 0; step < STEPS; step++) {
      const command = deepFreeze(nextCommand(song));
      const before = JSON.stringify(song);
      try {
        const result = applyCommand(song, command);
        expectValidSong(result);
        expect(JSON.stringify(song)).toBe(before);
        song = deepFreeze(result);
        succeeded.add(command.type);
      } catch (error) {
        if (!(error instanceof SongError)) {
          const details = JSON.stringify({ step, command, song });
          throw new Error(`A command failed in a wrong way: ${details}`, { cause: error });
        }
        failures++;
        expect(JSON.stringify(song)).toBe(before);
      }
    }
    // The sequence is only useful if it uses each command and also meets errors.
    expect(succeeded.size).toBe(22);
    expect(failures).toBeGreaterThan(0);
  });
});
