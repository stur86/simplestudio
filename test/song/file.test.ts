// Tests songs as text: a round trip, and the refusal of text that breaks a rule of a song.
import { describe, expect, test } from "bun:test";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { changeControls, createInstrument } from "../../src/instruments/instrument.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { parseSong, serialiseSong } from "../../src/song/file.ts";
import { SongError, type Song } from "../../src/song/model.ts";
import { deepFreeze, expectValidSong } from "./songRules.ts";

/** Ticks in one bar of 4 beats. */
const BAR = 96;
const PRESET = PRESETS[0]!.id;

/** Song data without types, so that a test can break it. */
type Loose = any;
type Change = (data: Loose) => void;

/**
 * Eight bars. "spare" is a track that nothing refers to.
 *
 *   bar     0   1   2   3   4   5   6   7
 *   lead   [verse-1] f1  f2 [verse-2]     f3
 *   bass   [verse-1]        [verse-2]
 *   drums          [fill-1] [fill-2]  x1
 *
 * f2 sounds into verse-2. f3 ends with the song, and b1 ends with its section.
 */
function makeRichSong(): Song {
  const note = (id: string, start: number, length = 12, pitch = 60) => ({
    id,
    pitch,
    start,
    length,
    velocity: 0.7,
  });
  const lead = changeControls(createInstrument("lead", PRESETS[1]!.id), {
    attack: 0.25,
    arpeggio: "minor",
  });
  const commands: SongCommand[] = [
    ...["lead", "bass", "drums", "spare"].map(
      (trackId): SongCommand => ({ type: "addTrack", trackId, presetId: PRESET }),
    ),
    { type: "setInstrument", trackId: "lead", instrument: { ...lead, name: "My lead" } },
    { type: "setMix", trackId: "bass", volume: 0.25, muted: true },
    { type: "setMix", trackId: "drums", solo: true },
    {
      type: "addNotes",
      trackId: "lead",
      notes: [
        // The first three differ only in pitch or id, to test each step of the order.
        note("l1", 0),
        note("l2", 0),
        note("l3", 0, 12, 64),
        note("l4", BAR + 4),
        note("f1", 2 * BAR + 8),
        note("f2", 4 * BAR - 6, 20),
        note("f3", 8 * BAR - 8, 8),
      ],
    },
    { type: "addNotes", trackId: "bass", notes: [note("b1", 0, 2 * BAR, 36)] },
    { type: "addNotes", trackId: "drums", notes: [note("d1", 2 * BAR), note("x1", 6 * BAR + 24)] },
    {
      type: "createSection",
      sectionId: "verse",
      placementId: "verse-1",
      trackIds: ["lead", "bass"],
      bar: 0,
      bars: 2,
      name: "Verse",
    },
    { type: "placeSection", placementId: "verse-2", sectionId: "verse", bar: 4 },
    {
      type: "createSection",
      sectionId: "fill",
      placementId: "fill-1",
      trackIds: ["drums"],
      bar: 2,
      bars: 1,
    },
    { type: "placeSection", placementId: "fill-2", sectionId: "fill", bar: 4 },
  ];
  const empty = createSong({ title: 'Fête "1"\n♫', bars: 8, tempo: 97.5 });
  const song = commands.reduce(applyCommand, empty);
  expectValidSong(song);
  return deepFreeze(song);
}

const RICH = makeRichSong();
const EMPTY = deepFreeze(createSong());

/** Copy a song, change the copy, and write it as JSON. */
function changedText(song: Song, change: Change): string {
  const data = structuredClone(song);
  change(data);
  return JSON.stringify(data);
}

/** Tell what the parser does with a text: the error code, or a description. */
function outcomeOf(text: string): string {
  try {
    parseSong(text);
  } catch (error) {
    if (!(error instanceof SongError)) return `wrong error: ${error}`;
    return error.message === "" ? "no message" : error.code;
  }
  return "accepted";
}

/** Find the item with an id. */
function byId(items: Loose[], id: string): Loose {
  const item = items.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`The test data has no item ${id}`);
  return item;
}

/** Write a value at a path, such as "tracks.0.volume". The value undefined removes the field. */
function setAt(data: Loose, path: string, value: unknown): void {
  const keys = path.split(".");
  const last = keys.pop()!;
  const owner = keys.reduce((item, key) => item[key], data);
  if (!(last in owner)) throw new Error(`The test data has no field ${path}`);
  owner[last] = value;
}

/** Copy a track under another id. */
function trackWithId(track: Loose, id: unknown): Loose {
  return { ...track, id, instrument: { ...track.instrument, id } };
}

describe("round trip", () => {
  test("a rich song comes back equal", () => {
    expect(parseSong(serialiseSong(RICH))).toStrictEqual(RICH);
  });

  test("an empty song comes back equal", () => {
    expect(parseSong(serialiseSong(EMPTY))).toStrictEqual(EMPTY);
  });

  test("the text is the song as JSON", () => {
    expect(JSON.parse(serialiseSong(RICH))).toStrictEqual(RICH);
  });
});

describe("parseSong accepts the limits", () => {
  const accepted: [name: string, song: Song, change: Change][] = [
    ["an empty title", EMPTY, (data) => (data.title = "")],
    ["tempo 40", EMPTY, (data) => (data.tempo = 40)],
    ["tempo 240", EMPTY, (data) => (data.tempo = 240)],
    ["1 bar", EMPTY, (data) => (data.bars = 1)],
    ["64 bars", EMPTY, (data) => (data.bars = 64)],
    ["2 beats in a bar", EMPTY, (data) => (data.beatsPerBar = 2)],
    ["3 beats in a bar", EMPTY, (data) => (data.beatsPerBar = 3)],
    [
      "8 tracks",
      EMPTY,
      (data) => {
        data.tracks = Array.from({ length: 8 }, (_, i) => trackWithId(RICH.tracks[3], `t${i}`));
      },
    ],
    ["volume 0", RICH, (data) => (data.tracks[0].volume = 0)],
    ["volume 1", RICH, (data) => (data.tracks[0].volume = 1)],
    ["color 0", RICH, (data) => (data.sections[0].color = 0)],
    ["color 7", RICH, (data) => (data.sections[0].color = 7)],
    [
      "the lowest values of a note",
      RICH,
      (data) => Object.assign(byId(data.tracks[0].notes, "f1"), { pitch: 0, velocity: 0, length: 1 }),
    ],
    [
      "the highest values of a note",
      RICH,
      (data) => Object.assign(byId(data.tracks[0].notes, "f1"), { pitch: 127, velocity: 1 }),
    ],
    [
      "a free note on the first tick after a placement",
      RICH,
      (data) => (byId(data.tracks[0].notes, "f1").start = 2 * BAR),
    ],
    [
      "two placements that touch",
      RICH,
      (data) => (byId(data.placements, "fill-2").bar = 3),
    ],
  ];

  test.each(accepted)("%s", (_name, song, change) => {
    const text = changedText(song, change);
    expect(parseSong(text)).toStrictEqual(JSON.parse(text));
  });
});

describe("parseSong repairs", () => {
  test("lists in a wrong order are sorted", () => {
    const text = changedText(RICH, (data) => {
      data.placements.reverse();
      for (const track of data.tracks) track.notes.reverse();
      for (const section of data.sections) {
        section.parts.reverse();
        for (const part of section.parts) part.notes.reverse();
      }
    });
    expect(parseSong(text)).toStrictEqual(RICH);
  });

  test("extra fields are dropped at each level", () => {
    const text = changedText(RICH, (data) => {
      const [track] = data.tracks;
      const [section] = data.sections;
      const [part] = section.parts;
      const owners = [
        data,
        track,
        track.instrument,
        track.notes[0],
        section,
        part,
        part.notes[0],
        data.placements[0],
      ];
      for (const owner of owners) owner.extra = "extra";
    });
    expect(parseSong(text)).toStrictEqual(RICH);
  });
});

describe("parseSong refuses text that is not a song", () => {
  test.each(["", "hello", '{"version":1', "null", "5", '"text"', "[]", "{}"])("%p", (text) => {
    expect(outcomeOf(text)).toBe("invalid-data");
  });
});

describe("parseSong refuses a wrong value, null and an absent field", () => {
  const noteFields = (path: string): [string, Song, unknown[]][] => [
    [`${path}.id`, RICH, ["", 5]],
    [`${path}.pitch`, RICH, [-1, 128, 60.5, "60"]],
    [`${path}.start`, RICH, [-1, 0.5, "0"]],
    [`${path}.length`, RICH, [0, -1, 1.5, "1"]],
    [`${path}.velocity`, RICH, [-0.1, 1.1, "1"]],
  ];
  // The settings use the empty song, where no note or section can be the cause.
  const fields: [path: string, song: Song, wrong: unknown[]][] = [
    ["version", EMPTY, [0, 2, "1"]],
    ["title", EMPTY, [5]],
    ["tempo", EMPTY, [39.9, 240.1, "120"]],
    ["beatsPerBar", EMPTY, [1, 5, 2.5, "4"]],
    ["bars", EMPTY, [0, 65, 1.5, "8"]],
    ["tracks", EMPTY, [{}, "text"]],
    ["sections", EMPTY, [{}, "text"]],
    ["placements", EMPTY, [{}, "text"]],

    ["tracks.3", RICH, [5, []]],
    ["tracks.3.id", RICH, ["", 5]],
    ["tracks.3.volume", RICH, [-0.1, 1.1, "1"]],
    ["tracks.3.muted", RICH, [0, "true"]],
    ["tracks.3.solo", RICH, [1, "false"]],
    ["tracks.3.notes", RICH, [{}, "text"]],
    ["tracks.3.instrument", RICH, [5, []]],
    ["tracks.3.instrument.id", RICH, ["", 5, "other"]],
    ["tracks.3.instrument.presetId", RICH, ["no-such-preset", 5]],
    ["tracks.3.instrument.name", RICH, [5]],
    ["tracks.3.instrument.controls", RICH, [5, {}]],
    ["tracks.3.instrument.controls.sustain", RICH, [-0.1, 1.1, "1"]],
    ["tracks.3.instrument.controls.arpeggio", RICH, ["no-such-arpeggio", 5]],
    ["tracks.0.notes.0", RICH, [5, []]],
    ...noteFields("tracks.0.notes.0"),

    ["sections.0", RICH, [5, []]],
    ["sections.0.id", RICH, ["", 5]],
    ["sections.0.name", RICH, ["", 5]],
    ["sections.0.color", RICH, [-1, 8, 1.5, "1"]],
    ["sections.1.bars", RICH, [1.5, "1"]],
    ["sections.0.parts", RICH, [{}, "text"]],
    ["sections.0.parts.0", RICH, [5, []]],
    ["sections.0.parts.0.trackId", RICH, ["", 5]],
    ["sections.0.parts.0.notes", RICH, [{}, "text"]],
    ["sections.0.parts.0.notes.0", RICH, [5, []]],
    ...noteFields("sections.0.parts.0.notes.0"),

    ["placements.0", RICH, [5, []]],
    ["placements.0.id", RICH, ["", 5]],
    ["placements.0.sectionId", RICH, ["", 5]],
    ["placements.1.bar", RICH, [-1, 0.5, "2"]],
  ];

  test.each(fields)("%s", (path, song, wrong) => {
    // JSON has no undefined: in an object the field goes away, in a list it becomes null.
    const values = [...wrong, null, undefined];
    const outcomes = values.map((value) => ({
      value,
      outcome: outcomeOf(changedText(song, (data) => setAt(data, path, value))),
    }));
    expect(outcomes).toEqual(values.map((value) => ({ value, outcome: "invalid-data" })));
  });
});

describe("parseSong refuses a broken rule", () => {
  // Each change breaks one rule only, so that no other check can hide a missing one.
  const broken: [name: string, change: Change][] = [
    [
      "a free note that ends after the song",
      (data) => (byId(data.tracks[0].notes, "f3").length = 9),
    ],
    [
      "a section note that ends after its section",
      (data) => (data.sections[0].parts[1].notes[0].length = 2 * BAR + 1),
    ],
    [
      "two notes in one list with the same id",
      (data) => (byId(data.tracks[0].notes, "f1").id = "f2"),
    ],
    [
      "a free note and a section note with the same id",
      (data) => (byId(data.tracks[0].notes, "f1").id = "b1"),
    ],
    [
      "notes of two sections with the same id",
      (data) => (data.sections[1].parts[0].notes[0].id = "b1"),
    ],
    [
      "a free note on the first tick of a placement",
      (data) => (byId(data.tracks[0].notes, "f1").start = 4 * BAR),
    ],
    [
      "a free note on the last tick of a placement",
      (data) => (byId(data.tracks[0].notes, "f1").start = 6 * BAR - 1),
    ],
    ["two tracks with the same id", (data) => (data.tracks[3] = trackWithId(data.tracks[3], "lead"))],
    ["a track with an empty id", (data) => (data.tracks[3] = trackWithId(data.tracks[3], ""))],
    [
      "more than 8 tracks",
      (data) => {
        for (let i = 0; i < 5; i++) data.tracks.push(trackWithId(data.tracks[3], `more-${i}`));
      },
    ],
    [
      "two sections with the same id",
      (data) => {
        const copy = structuredClone(data.sections[0]);
        for (const part of copy.parts) part.notes = [];
        data.sections.push(copy);
      },
    ],
    [
      "a section with an empty id",
      (data) => {
        data.sections[1].id = "";
        byId(data.placements, "fill-1").sectionId = "";
        byId(data.placements, "fill-2").sectionId = "";
      },
    ],
    [
      "a section of 0 bars",
      (data) => {
        data.sections[1].bars = 0;
        data.sections[1].parts[0].notes = [];
      },
    ],
    ["a section without parts", (data) => (data.sections[1].parts = [])],
    [
      "a section without placements",
      (data) => {
        const parts = [{ trackId: "spare", notes: [] }];
        data.sections.push({ id: "unused", name: "Unused", color: 2, bars: 1, parts });
      },
    ],
    [
      "a part on an unknown track",
      (data) => data.sections[1].parts.push({ trackId: "no-such-track", notes: [] }),
    ],
    [
      "two parts on the same track",
      (data) => data.sections[1].parts.push({ trackId: "drums", notes: [] }),
    ],
    [
      "two placements with the same id",
      (data) => (byId(data.placements, "fill-2").id = "fill-1"),
    ],
    [
      "a placement of an unknown section",
      (data) => data.placements.push({ id: "lost", sectionId: "no-such-section", bar: 6 }),
    ],
    [
      "a placement that starts after the song",
      (data) => (byId(data.placements, "fill-2").bar = 8),
    ],
    [
      "a placement that ends after the song",
      (data) => {
        data.tracks[0].notes = [];
        byId(data.placements, "verse-2").bar = 7;
      },
    ],
    [
      "two placements of one section that overlap in part",
      (data) => {
        data.tracks[0].notes = [];
        byId(data.placements, "verse-2").bar = 1;
      },
    ],
    [
      "placements of two sections that overlap on one track",
      // In bar 4, verse-2 and fill-2 then both use the bass.
      (data) => data.sections[1].parts.unshift({ trackId: "bass", notes: [] }),
    ],
  ];

  test.each(broken)("%s", (_name, change) => {
    expect(outcomeOf(changedText(RICH, change))).toBe("invalid-data");
  });
});
