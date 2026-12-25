// Tests the facts calculated from a song: lengths, sounding notes, instruments, and free places.
import { describe, expect, test } from "bun:test";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { createInstrument } from "../../src/instruments/instrument.ts";
import {
  SongError,
  type Placement,
  type Section,
  type SectionPart,
  type Song,
  type SongNote,
  type MelodyTrack,
} from "../../src/song/model.ts";
import {
  barTicks,
  checkPlacement,
  flattenSong,
  instrumentOf,
  nextFreeBar,
  placementAt,
  songTicks,
} from "../../src/song/query.ts";

/** Ticks in one bar of the 4-beat songs below. */
const BAR = 96;

/** The instrument of each track below, unless a test gives another one. */
const INSTRUMENT = createInstrument("shared", PRESETS[0]!.id);

function note(id: string, start: number, pitch = 60): SongNote {
  return { id, pitch, start, length: 1, velocity: 0.5 };
}

function track(id: string, notes: SongNote[] = []): MelodyTrack {
  return { id, instrumentId: INSTRUMENT.id, volume: 1, muted: false, solo: false, notes };
}

function part(trackId: string, notes: SongNote[] = []): SectionPart {
  return { trackId, notes };
}

function section(id: string, bars: number, parts: SectionPart[]): Section {
  return { id, name: id, color: 0, bars, parts };
}

function placement(id: string, sectionId: string, bar: number): Placement {
  return { id, sectionId, bar };
}

/** Freeze all levels, so that a function that changes its argument throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

function makeSong(changes: Partial<Song> = {}): Song {
  return deepFreeze<Song>({
    version: 3,
    title: "Test",
    tempo: 120,
    beatsPerBar: 4,
    bars: 8,
    instruments: [INSTRUMENT],
    tracks: [],
    sections: [],
    placements: [],
    ...changes,
  });
}

/**
 * Eight bars. "verse" (2 bars, lead + bass) is at bar 0, "fill" (1 bar, drums) at
 * bar 4 and "hook" (1 bar, bass) at bar 5. The arguments are the free notes.
 */
function arrangedSong(lead: SongNote[] = [], bass: SongNote[] = [], drums: SongNote[] = []): Song {
  return makeSong({
    tracks: [track("lead", lead), track("bass", bass), track("drums", drums)],
    sections: [
      section("verse", 2, [part("lead"), part("bass")]),
      section("fill", 1, [part("drums")]),
      section("hook", 1, [part("bass")]),
    ],
    placements: [
      placement("verse-1", "verse", 0),
      placement("fill-1", "fill", 4),
      placement("hook-1", "hook", 5),
    ],
  });
}

/** Check that a call throws a SongError with the code "not-found". */
function expectNotFound(call: () => unknown): void {
  let error: unknown;
  try {
    call();
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(SongError);
  expect((error as SongError).code).toBe("not-found");
}

describe("barTicks", () => {
  test("gives 24 ticks for each beat of the bar", () => {
    expect(barTicks({ beatsPerBar: 3 })).toBe(72);
    expect(barTicks({ beatsPerBar: 4 })).toBe(96);
  });
});

describe("songTicks", () => {
  test("gives the length of all bars", () => {
    expect(songTicks(makeSong({ bars: 8, beatsPerBar: 4 }))).toBe(768);
    expect(songTicks(makeSong({ bars: 5, beatsPerBar: 3 }))).toBe(360);
  });
});

describe("flattenSong", () => {
  test("gives an empty list for an empty song", () => {
    expect(flattenSong(makeSong())).toEqual([]);
  });

  test("lists a free note with its own id as key and no section", () => {
    const free: SongNote = { id: "n1", pitch: 64, start: 30, length: 12, velocity: 0.7 };
    expect(flattenSong(makeSong({ tracks: [track("lead", [free])] }))).toEqual([
      {
        key: "n1",
        noteId: "n1",
        trackId: "lead",
        placementId: null,
        sectionId: null,
        pitch: 64,
        start: 30,
        length: 12,
        velocity: 0.7,
      },
    ]);
  });

  test("lists the notes of each part once for each placement, from the song's start", () => {
    // Three beats in a bar, so that a fixed bar length of 96 gives wrong starts.
    const song = makeSong({
      beatsPerBar: 3,
      tracks: [track("lead"), track("bass")],
      sections: [
        section("verse", 1, [
          part("lead", [{ id: "a", pitch: 72, start: 10, length: 6, velocity: 0.9 }]),
          part("bass", [{ id: "b", pitch: 40, start: 20, length: 8, velocity: 0.4 }]),
        ]),
      ],
      placements: [placement("p1", "verse", 1), placement("p2", "verse", 3)],
    });
    const a = {
      noteId: "a", trackId: "lead", sectionId: "verse", pitch: 72, length: 6, velocity: 0.9,
    };
    const b = {
      noteId: "b", trackId: "bass", sectionId: "verse", pitch: 40, length: 8, velocity: 0.4,
    };
    expect(flattenSong(song)).toEqual([
      { ...a, key: "a@p1", placementId: "p1", start: 82 },
      { ...b, key: "b@p1", placementId: "p1", start: 92 },
      { ...a, key: "a@p2", placementId: "p2", start: 226 },
      { ...b, key: "b@p2", placementId: "p2", start: 236 },
    ]);
  });

  test("sorts by start, then track order, then pitch, then key", () => {
    // Track "z" is before track "a", so that a sort by track id gives a wrong order.
    const song = makeSong({
      tracks: [
        track("z", [note("late", 2 * BAR, 10)]),
        track("a", [note("f1", 0, 50), note("f2", 5, 40), note("f3", 5, 41)]),
      ],
      sections: [
        section("s", 1, [
          part("z", [note("k1", 0, 90), note("k2", 5, 80), note("k3", 5, 80), note("k4", 6, 1)]),
        ]),
      ],
      placements: [placement("p", "s", 0)],
    });
    expect(flattenSong(song).map((entry) => entry.key)).toEqual([
      "k1@p", "f1", "k2@p", "k3@p", "f2", "f3", "k4@p", "late",
    ]);
  });

  test("gives the same list object for the same song object", () => {
    const song = arrangedSong([note("n", 2 * BAR)]);
    expect(flattenSong(song)).toBe(flattenSong(song));
  });

  test("gives the new notes for a changed copy of a song", () => {
    const song = makeSong({ tracks: [track("lead", [note("old", 0)])] });
    flattenSong(song);
    const changed = makeSong({ ...song, tracks: [track("lead", [note("new", 0)])] });
    expect(flattenSong(changed).map((entry) => entry.key)).toEqual(["new"]);
  });
});

describe("instrumentOf", () => {
  // The first track has the id of the instrument of the second one, so that a search
  // by track id gives a wrong instrument.
  const song = makeSong({
    instruments: [createInstrument("a", PRESETS[0]!.id), createInstrument("b", PRESETS[1]!.id)],
    tracks: [
      { ...track("a"), instrumentId: "b" },
      { ...track("t2"), instrumentId: "a" },
      { ...track("t3"), instrumentId: "b" },
    ],
  });

  test("gives the object in the song that the track refers to, not a copy", () => {
    expect(instrumentOf(song, song.tracks[0] as MelodyTrack)).toBe(song.instruments[1]!);
    expect(instrumentOf(song, song.tracks[1] as MelodyTrack)).toBe(song.instruments[0]!);
  });

  test("gives the same object for two tracks that share an instrument", () => {
    expect(instrumentOf(song, song.tracks[2] as MelodyTrack)).toBe(instrumentOf(song, song.tracks[0] as MelodyTrack));
  });

  test("throws not-found if the song does not have the instrument", () => {
    expectNotFound(() => instrumentOf(song, { instrumentId: "t2" }));
  });
});

describe("placementAt", () => {
  test("finds the placement from its first tick to its last tick", () => {
    const song = arrangedSong();
    const hook = placement("hook-1", "hook", 5);
    expect(placementAt(song, "bass", 5 * BAR)).toEqual(hook);
    expect(placementAt(song, "bass", 6 * BAR - 1)).toEqual(hook);
  });

  test("gives null immediately before the first tick and at the end tick", () => {
    const song = arrangedSong();
    expect(placementAt(song, "bass", 5 * BAR - 1)).toBeNull();
    expect(placementAt(song, "bass", 6 * BAR)).toBeNull();
  });

  test("finds a section of two bars on each of its tracks", () => {
    const song = arrangedSong();
    expect(placementAt(song, "lead", 2 * BAR - 1)?.id).toBe("verse-1");
    expect(placementAt(song, "bass", 2 * BAR - 1)?.id).toBe("verse-1");
  });

  test("gives null on a track that the section does not use", () => {
    expect(placementAt(arrangedSong(), "drums", 0)).toBeNull();
  });
});

describe("checkPlacement", () => {
  const free = { problem: null, covered: [], coveredChords: [] };
  const overlap = { problem: "overlap" as const, covered: [], coveredChords: [] };
  const outside = { problem: "outside-song" as const, covered: [], coveredChords: [] };

  test("finds no problem directly after or directly before another placement", () => {
    const song = arrangedSong();
    expect(checkPlacement(song, "verse", 2)).toEqual(free); // after verse-1
    expect(checkPlacement(song, "hook", 4)).toEqual(free); // before hook-1
  });

  test("permits a section that ends exactly at the end of the song", () => {
    expect(checkPlacement(arrangedSong(), "verse", 6)).toEqual(free);
  });

  test("permits an overlap with a placement on tracks that the section does not use", () => {
    // Bars 3 and 4: only "fill" is there, on the drums.
    expect(checkPlacement(arrangedSong(), "verse", 3)).toEqual(free);
  });

  test("reports outside-song before the start, after the end, and between bars", () => {
    const song = arrangedSong();
    expect(checkPlacement(song, "verse", 7)).toEqual(outside);
    expect(checkPlacement(song, "verse", 2.5)).toEqual(outside);
    // This one also meets verse-1: outside-song comes first.
    expect(checkPlacement(song, "verse", -1)).toEqual(outside);
  });

  test("reports an overlap if only one of the tracks is occupied", () => {
    expect(checkPlacement(arrangedSong(), "verse", 4)).toEqual(overlap);
  });

  test("reports an overlap inside a longer placement", () => {
    expect(checkPlacement(arrangedSong(), "hook", 1)).toEqual(overlap);
  });

  test("ignores only the given placement", () => {
    const song = arrangedSong();
    expect(checkPlacement(song, "verse", 1)).toEqual(overlap); // meets verse-1
    expect(checkPlacement(song, "verse", 1, "verse-1")).toEqual(free);
    expect(checkPlacement(song, "verse", 4, "verse-1")).toEqual(overlap); // meets hook-1
  });

  test("lists the free notes of its tracks that start in the range, in song order", () => {
    const song = arrangedSong(
      [
        // Starts before the range and sounds into it.
        { ...note("before", 3 * BAR - 1), length: 20 },
        note("lead-first", 3 * BAR, 70),
        note("lead-mid", 4 * BAR),
        note("at-end", 5 * BAR),
      ],
      [note("bass-first", 3 * BAR, 40), note("bass-last", 5 * BAR - 1)],
      [note("other-track", 3 * BAR)],
    );
    const result = checkPlacement(song, "verse", 3);
    expect(result.problem).toBeNull();
    const keys = ["lead-first", "bass-first", "lead-mid", "bass-last"];
    expect(result.covered.map((entry) => entry.key)).toEqual(keys);
    expect(result.covered).toEqual(flattenSong(song).filter((entry) => keys.includes(entry.key)));
  });

  test("lists no covered notes if there is a problem", () => {
    const song = arrangedSong([note("a", 4 * BAR), note("b", 7 * BAR)]);
    expect(checkPlacement(song, "verse", 4)).toEqual(overlap);
    expect(checkPlacement(song, "verse", 7)).toEqual(outside);
  });

  test("throws not-found for an unknown section", () => {
    expectNotFound(() => checkPlacement(arrangedSong(), "missing", 2));
  });
});

describe("nextFreeBar", () => {
  test("gives fromBar if the section fits there and covers no notes", () => {
    expect(nextFreeBar(arrangedSong(), "verse", 3)).toBe(3);
  });

  test("goes past bars with a problem and bars with covered notes", () => {
    // Bars 0 and 1 meet verse-1. At bar 2 the section would cover the note.
    const song = arrangedSong([note("n", 3 * BAR - 1)]);
    expect(nextFreeBar(song, "verse", 0)).toBe(3);
  });

  test("gives the first bar without a problem if each such bar has covered notes", () => {
    // "verse" fits only at bars 2, 3 and 6.
    const song = arrangedSong([note("a", 3 * BAR), note("b", 7 * BAR)]);
    expect(nextFreeBar(song, "verse", 0)).toBe(2);
    expect(nextFreeBar(song, "verse", 3)).toBe(3);
  });

  test("gives null if the section fits at no bar from fromBar on", () => {
    // "verse" fits at bar 6, but not after it.
    expect(nextFreeBar(arrangedSong(), "verse", 7)).toBeNull();
  });

  test("throws not-found for an unknown section, also after the end of the song", () => {
    expectNotFound(() => nextFreeBar(arrangedSong(), "missing", 0));
    expectNotFound(() => nextFreeBar(arrangedSong(), "missing", 8));
  });
});
