// Tests songs as text: a round trip, version 1, and the refusal of text that breaks a rule of a song.
import { describe, expect, test } from "bun:test";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { changeControls, createInstrument } from "../../src/instruments/instrument.ts";
import { createSong } from "../../src/song/commands.ts";
import { parseSong, serialiseSong } from "../../src/song/file.ts";
import { SongError, type Song, type MelodyTrack, type SongNote } from "../../src/song/model.ts";
import { deepFreeze, expectValidSong } from "./songRules.ts";

/** Ticks in one bar of 4 beats. */
const BAR = 96;
const PRESET = PRESETS[0]!.id;
/** An instrument in which nothing is as in its preset. */
const LEAD_SOUND = {
  ...changeControls(createInstrument("lead", PRESETS[1]!.id), { attack: 0.25, arpeggio: "minor" }),
  name: "My lead",
};

/** Song data without types, so that a test can break it. */
type Loose = any;
type Change = (data: Loose) => void;

/**
 * Eight bars. "spare" is a track that no section refers to.
 *
 *   bar     0   1   2   3   4   5   6   7
 *   lead   [verse-1] f1  f2 [verse-2]     f3
 *   bass   [verse-1]        [verse-2]
 *   drums          [fill-1] [fill-2]  x1
 *
 * f2 sounds into verse-2. f3 ends with the song, and b1 ends with its section.
 * "bass" and "spare" share an instrument. No track uses the instrument "unused", which
 * has the same name as "low". The ids of the instruments are not in alphabetical order.
 */
function makeRichSong(): Song {
  const note = (id: string, start: number, length = 12, pitch = 60): SongNote => ({
    id,
    pitch,
    start,
    length,
    velocity: 0.7,
  });
  const track = (id: string, instrumentId: string, changes: Partial<MelodyTrack> = {}): MelodyTrack => ({
    id,
    instrumentId,
    volume: 0.8,
    muted: false,
    solo: false,
    notes: [],
    ...changes,
  });
  const song: Song = {
    version: 3,
    title: 'Fête "1"\n♫',
    tempo: 97.5,
    beatsPerBar: 4,
    bars: 8,
    instruments: [
      { ...LEAD_SOUND, id: "melody" },
      createInstrument("low", PRESET),
      createInstrument("beat", PRESETS[2]!.id),
      createInstrument("unused", PRESET),
    ],
    tracks: [
      track("lead", "melody", {
        notes: [
          note("f1", 2 * BAR + 8),
          note("f2", 4 * BAR - 6, 20),
          note("f3", 8 * BAR - 8, 8),
        ],
      }),
      track("bass", "low", { volume: 0.25, muted: true }),
      track("drums", "beat", { solo: true, notes: [note("x1", 6 * BAR + 24)] }),
      track("spare", "low"),
    ],
    sections: [
      {
        id: "verse",
        name: "Verse",
        color: 0,
        bars: 2,
        parts: [
          {
            trackId: "lead",
            // The first three differ only in pitch or id, to test each step of the order.
            notes: [note("l1", 0), note("l2", 0), note("l3", 0, 12, 64), note("l4", BAR + 4)],
          },
          { trackId: "bass", notes: [note("b1", 0, 2 * BAR, 36)] },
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
      { id: "fill-2", sectionId: "fill", bar: 4 },
      { id: "verse-2", sectionId: "verse", bar: 4 },
    ],
  };
  expectValidSong(song);
  return deepFreeze(song);
}

/**
 * Write a song in the format of version 1: no list of instruments, but a complete
 * instrument in each track, with the id of the track.
 */
function asVersion1(song: Song): Loose {
  const { instruments, tracks, ...rest } = song;
  const oldTracks = (tracks as MelodyTrack[]).map(({ instrumentId, ...track }) => ({
    ...track,
    instrument: { ...byId(instruments, instrumentId), id: track.id },
  }));
  return deepFreeze({ ...rest, version: 1, tracks: oldTracks });
}

const RICH = makeRichSong();
const EMPTY = deepFreeze(createSong());
const RICH_1 = asVersion1(RICH);
const EMPTY_1 = asVersion1(EMPTY);

/** RICH_1 as the parser must give it: "bass" and "spare" had instruments of the same name. */
const RICH_1_READ: Song = deepFreeze({
  ...RICH,
  instruments: [
    { ...LEAD_SOUND, id: "lead" },
    createInstrument("bass", PRESET),
    createInstrument("drums", PRESETS[2]!.id),
    { ...createInstrument("spare", PRESET), name: `${PRESETS[0]!.name} 2` },
  ],
  tracks: (RICH.tracks as MelodyTrack[]).map((track) => ({ ...track, instrumentId: track.id })),
});

/** Copy a song, change the copy, and write it as JSON. */
function changedText(song: object, change: Change): string {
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

/** Copy a track of version 1 under another id. */
function oldTrackWithId(track: Loose, id: unknown): Loose {
  return { ...track, id, instrument: { ...track.instrument, id } };
}

/** Make instruments that differ only in their ids. */
function manyInstruments(count: number): Loose[] {
  return Array.from({ length: count }, (_, i) => createInstrument(`many-${i}`, PRESET));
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

describe("parseSong reads version 1", () => {
  /** The names after reading a version 1 song whose tracks have instruments with these names. */
  function namesAfterReading(names: string[]): string[] {
    const text = changedText(EMPTY_1, (data) => {
      data.tracks = names.map((name, i) => {
        const track = oldTrackWithId(RICH_1.tracks[3], `t${i}`);
        return { ...track, instrument: { ...track.instrument, name } };
      });
    });
    return parseSong(text).instruments.map((instrument) => instrument.name);
  }

  test("the instrument of each track goes into the list, in track order", () => {
    const song = parseSong(JSON.stringify(RICH_1));
    expectValidSong(song);
    expect(song).toStrictEqual(RICH_1_READ);
  });

  test("a song without tracks gets an empty list", () => {
    expect(parseSong(JSON.stringify(EMPTY_1))).toStrictEqual(EMPTY);
  });

  test("equal names get the first free number", () => {
    expect(namesAfterReading(["Bass", "Bass 2", "Bass"])).toEqual(["Bass", "Bass 2", "Bass 3"]);
  });

  test("an empty name is permitted and becomes Instrument", () => {
    expect(namesAfterReading(["", ""])).toEqual(["Instrument", "Instrument 2"]);
  });

  test("lists in a wrong order are sorted", () => {
    const text = changedText(RICH_1, (data) => {
      data.placements.reverse();
      data.tracks[0].notes.reverse();
    });
    expect(parseSong(text)).toStrictEqual(RICH_1_READ);
  });

  test("extra fields are dropped, also a list of instruments", () => {
    const text = changedText(RICH_1, (data) => {
      data.instruments = RICH.instruments;
      data.tracks[0].extra = "extra";
      data.tracks[0].instrument.extra = "extra";
    });
    expect(parseSong(text)).toStrictEqual(RICH_1_READ);
  });
});

describe("parseSong accepts the limits", () => {
  const accepted: [name: string, song: Song, change: Change][] = [
    ["an empty title", EMPTY, (data) => (data.title = "")],
    ["tempo 40", EMPTY, (data) => (data.tempo = 40)],
    ["tempo 240", EMPTY, (data) => (data.tempo = 240)],
    ["1 bar", EMPTY, (data) => (data.bars = 1)],
    ["256 bars", EMPTY, (data) => (data.bars = 256)],
    ["2 beats in a bar", EMPTY, (data) => (data.beatsPerBar = 2)],
    ["3 beats in a bar", EMPTY, (data) => (data.beatsPerBar = 3)],
    [
      "16 tracks",
      EMPTY,
      (data) => {
        data.tracks = Array.from({ length: 16 }, (_, i) => ({ ...RICH.tracks[3], id: `t${i}` }));
        data.instruments = RICH.instruments;
      },
    ],
    ["64 instruments", EMPTY, (data) => (data.instruments = manyInstruments(64))],
    ["instruments in another order", RICH, (data) => data.instruments.reverse()],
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
        data.instruments[0],
        track.notes[0],
        section,
        part,
        part.notes[0],
        data.placements[0],
      ];
      for (const owner of owners) owner.extra = "extra";
      // The field of version 1 has no meaning in version 2.
      track.instrument = RICH_1.tracks[1].instrument;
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
  const noteFields = (path: string): [string, object, unknown[]][] => [
    [`${path}.id`, RICH, ["", 5]],
    [`${path}.pitch`, RICH, [-1, 128, 60.5, "60"]],
    [`${path}.start`, RICH, [-1, 0.5, "0"]],
    [`${path}.length`, RICH, [0, -1, 1.5, "1"]],
    [`${path}.velocity`, RICH, [-0.1, 1.1, "1"]],
  ];
  /** The fields of an instrument, except those with other rules in each version. */
  const instrumentFields = (path: string, song: object): [string, object, unknown[]][] => [
    [path, song, [5, []]],
    [`${path}.presetId`, song, ["no-such-preset", 5]],
    [`${path}.controls`, song, [5, {}]],
    [`${path}.controls.sustain`, song, [-0.1, 1.1, "1"]],
    [`${path}.controls.arpeggio`, song, ["no-such-arpeggio", 5]],
  ];
  // The settings use the empty song, where no note or section can be the cause.
  const fields: [path: string, song: object, wrong: unknown[]][] = [
    ["version", EMPTY, [0, 4, 1.5, "1", "2"]],
    ["title", EMPTY, [5]],
    ["tempo", EMPTY, [39.9, 240.1, "120"]],
    ["beatsPerBar", EMPTY, [1, 5, 2.5, "4"]],
    ["bars", EMPTY, [0, 257, 1.5, "8"]],
    ["instruments", EMPTY, [{}, "text"]],
    ["tracks", EMPTY, [{}, "text"]],
    ["sections", EMPTY, [{}, "text"]],
    ["placements", EMPTY, [{}, "text"]],

    // No track uses this instrument, so an unknown reference cannot be the cause.
    ...instrumentFields("instruments.3", RICH),
    ["instruments.3.id", RICH, ["", 5]],
    ["instruments.3.name", RICH, ["", 5]],

    ["tracks.3", RICH, [5, []]],
    ["tracks.3.id", RICH, ["", 5]],
    ["tracks.3.volume", RICH, [-0.1, 1.1, "1"]],
    ["tracks.3.muted", RICH, [0, "true"]],
    ["tracks.3.solo", RICH, [1, "false"]],
    ["tracks.3.notes", RICH, [{}, "text"]],
    ["tracks.3.instrumentId", RICH, ["", 5, "no-such-instrument"]],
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
  const oldFields: [path: string, song: object, wrong: unknown[]][] = [
    ...instrumentFields("tracks.3.instrument", RICH_1),
    ["tracks.3.instrument.id", RICH_1, ["", 5, "other"]],
    ["tracks.3.instrument.name", RICH_1, [5]],
  ];

  function expectRefused(path: string, song: object, wrong: unknown[]): void {
    // JSON has no undefined: in an object the field goes away, in a list it becomes null.
    const values = [...wrong, null, undefined];
    const outcomes = values.map((value) => ({
      value,
      outcome: outcomeOf(changedText(song, (data) => setAt(data, path, value))),
    }));
    expect(outcomes).toEqual(values.map((value) => ({ value, outcome: "invalid-data" })));
  }

  test.each(fields)("%s", (path, song, wrong) => expectRefused(path, song, wrong));
  test.each(oldFields)("version 1: %s", (path, song, wrong) => expectRefused(path, song, wrong));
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
    ["two tracks with the same id", (data) => (data.tracks[3].id = "lead")],
    ["a track with an empty id", (data) => (data.tracks[3].id = "")],
    [
      "two instruments with the same id",
      (data) => (byId(data.instruments, "unused").id = "low"),
    ],
    [
      "an instrument with an empty id",
      (data) => {
        byId(data.instruments, "beat").id = "";
        byId(data.tracks, "drums").instrumentId = "";
      },
    ],
    ["more than 64 instruments", (data) => data.instruments.push(...manyInstruments(61))],
    [
      "more than 16 tracks",
      (data) => {
        for (let i = 0; i < 13; i++) data.tracks.push({ ...data.tracks[3], id: `more-${i}` });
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

  // Only the rules where version 1 differs, and one that both versions share.
  const brokenOld: [name: string, change: Change][] = [
    [
      "two tracks with the same id",
      (data) => (data.tracks[3] = oldTrackWithId(data.tracks[3], "lead")),
    ],
    [
      "a track and its instrument with an empty id",
      (data) => (data.tracks[3] = oldTrackWithId(data.tracks[3], "")),
    ],
    [
      "a free note that ends after the song",
      (data) => (byId(data.tracks[0].notes, "f3").length = 9),
    ],
  ];

  test.each(brokenOld)("version 1: %s", (_name, change) => {
    expect(outcomeOf(changedText(RICH_1, change))).toBe("invalid-data");
  });
});
