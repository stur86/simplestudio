// Tests which notes start in a range of ticks, and how loud a track's sound is.
import { describe, expect, test } from "bun:test";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { changeControls, createInstrument, resolvePatch } from "../../src/instruments/instrument.ts";
import { dueNotes, trackPatch } from "../../src/player/timing.ts";
import { applyCommand, createSong, type NewNote, type SongCommand } from "../../src/song/commands.ts";
import { SongError, type Song, type Track } from "../../src/song/model.ts";
import { flattenSong } from "../../src/song/query.ts";

/** Ticks in one bar of a 4-beat song. */
const BAR = 96;

/** A preset with its own level correction, so that a lost correction is visible. */
const TRIMMED_PRESET = PRESETS.find(({ trimDb }) => trimDb !== 0)!;

function note(id: string, start: number, pitch = 60): NewNote {
  return { id, pitch, start, length: 12, velocity: 0.5 };
}

/** Freeze all levels, so that a function that changes its argument throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

function track(id: string, instrumentId: string, volume = 1): Track {
  return { id, instrumentId, volume, muted: false, solo: false, notes: [] };
}

/** An 8-bar song with the tracks "lead", "bass" and "drums", changed by commands. */
function makeSong(...commands: SongCommand[]): Song {
  const song: Song = {
    ...createSong({ bars: 8 }),
    instruments: [createInstrument("shared", PRESETS[0]!.id)],
    tracks: ["lead", "bass", "drums"].map((id) => track(id, "shared")),
  };
  return deepFreeze(commands.reduce(applyCommand, song));
}

/** One note on each track at tick 0, with the note id equal to the track id. */
const NOTE_ON_EACH_TRACK = ["lead", "bass", "drums"].map(
  (trackId): SongCommand => ({ type: "addNotes", trackId, notes: [note(trackId, 0)] }),
);

type Mix = { volume?: number; muted?: boolean; solo?: boolean };

/** The tracks that sound at tick 0 when each has a note there. */
function audibleTracks(mixes: Record<string, Mix>): string[] {
  const setMixes = Object.entries(mixes).map(
    ([trackId, mix]): SongCommand => ({ type: "setMix", trackId, ...mix }),
  );
  return dueNotes(makeSong(...NOTE_ON_EACH_TRACK, ...setMixes), 0, 1).map(({ trackId }) => trackId);
}

function dueKeys(song: Song, from: number, to: number): string[] {
  return dueNotes(song, from, to).map(({ key }) => key);
}

describe("dueNotes: range", () => {
  const song = makeSong({
    type: "addNotes",
    trackId: "lead",
    notes: [note("a", 0), note("b", 24), note("c", 25), note("d", 48)],
  });

  test("contains a note at the start of the range but not one at the end", () => {
    expect(dueKeys(song, 24, 48)).toEqual(["b", "c"]);
  });

  test("accepts fractions of a tick at both ends", () => {
    expect(dueKeys(song, 23.5, 24.5)).toEqual(["b"]);
    expect(dueKeys(song, 24.5, 25)).toEqual([]);
  });

  test("does not contain a note that started before the range and still sounds", () => {
    expect(dueKeys(song, 1, 24)).toEqual([]);
  });

  test("is empty when from and to are equal", () => {
    expect(dueKeys(song, 24, 24)).toEqual([]);
  });

  test("is empty for a song without tracks", () => {
    expect(dueNotes(createSong(), 0, BAR)).toEqual([]);
  });
});

describe("dueNotes: notes and order", () => {
  test("gives the notes of flattenSong, in the same order", () => {
    const song = makeSong(
      { type: "addNotes", trackId: "bass", notes: [note("bass-0", 0, 40), note("bass-24", 24, 40)] },
      { type: "addNotes", trackId: "lead", notes: [note("high", 24, 72), note("low", 24, 60)] },
    );
    const due = dueNotes(song, 0, BAR);
    expect(due.map(({ key }) => key)).toEqual(["bass-0", "low", "high", "bass-24"]);
    expect(due).toEqual(flattenSong(song));
  });

  test("finds section notes in each copy, at the place of the copy", () => {
    const song = makeSong(
      { type: "addNotes", trackId: "lead", notes: [note("a", 12)] },
      {
        type: "createSection",
        sectionId: "verse",
        placementId: "first",
        trackIds: ["lead"],
        bar: 0,
        bars: 1,
      },
      { type: "placeSection", placementId: "second", sectionId: "verse", bar: 3 },
    );
    expect(dueKeys(song, 0, BAR)).toEqual(["a@first"]);
    expect(dueNotes(song, 3 * BAR, 4 * BAR)).toEqual([
      {
        key: "a@second",
        noteId: "a",
        trackId: "lead",
        placementId: "second",
        sectionId: "verse",
        pitch: 60,
        start: 3 * BAR + 12,
        length: 12,
        velocity: 0.5,
      },
    ]);
  });

  test("leaves out only the silent tracks of a section copy", () => {
    const song = makeSong(
      ...NOTE_ON_EACH_TRACK,
      {
        type: "createSection",
        sectionId: "verse",
        placementId: "first",
        trackIds: ["lead", "bass"],
        bar: 0,
        bars: 1,
      },
      { type: "setMix", trackId: "lead", muted: true },
    );
    expect(dueKeys(song, 0, 1)).toEqual(["bass@first", "drums"]);
  });
});

describe("dueNotes: silent tracks", () => {
  const cases: [name: string, mixes: Record<string, Mix>, audible: string[]][] = [
    ["a muted track is silent", { bass: { muted: true } }, ["lead", "drums"]],
    ["a track with volume 0 is silent", { bass: { volume: 0 } }, ["lead", "drums"]],
    ["a track with a very low volume is not silent", { bass: { volume: 0.001 } }, ["lead", "bass", "drums"]],
    ["one solo track silences the others", { bass: { solo: true } }, ["bass"]],
    ["all solo tracks sound", { lead: { solo: true }, drums: { solo: true } }, ["lead", "drums"]],
    ["a muted solo track is silent and still silences the others", { bass: { muted: true, solo: true } }, []],
    ["a solo track with volume 0 is silent and still silences the others", { bass: { volume: 0, solo: true } }, []],
  ];

  test.each(cases)("%s", (_name, mixes, audible) => {
    expect(audibleTracks(mixes)).toEqual(audible);
  });
});

describe("trackPatch", () => {
  const plain = createInstrument("plain", PRESETS.find(({ id }) => id !== TRIMMED_PRESET.id)!.id);
  const trimmed = changeControls(createInstrument("trimmed", TRIMMED_PRESET.id), { attack: 1.5 });
  // The track "plain" does not use the instrument "plain": the two kinds of id are separate.
  const full = track("plain", "trimmed", 1);
  const half = track("half", "trimmed", 0.5);
  const song: Song = deepFreeze({
    ...createSong(),
    instruments: [plain, trimmed],
    tracks: [full, half],
  });

  test("gives the patch of the instrument that the track refers to, unchanged at volume 1", () => {
    expect(trackPatch(song, full, 60)).toEqual(resolvePatch(trimmed));
  });

  test("adds -6.02 dB to the preset's level at volume 0.5, and changes nothing else", () => {
    const { trimDb, ...rest } = trackPatch(song, half, 60);
    const { trimDb: presetTrimDb, ...presetRest } = resolvePatch(trimmed);
    expect(trimDb - presetTrimDb).toBeCloseTo(-6.0206, 4);
    expect(rest).toEqual(presetRest);
  });

  test("throws not-found if the song does not have the instrument", () => {
    let error: unknown;
    try {
      trackPatch(song, track("lost", "no-such-instrument"), 60);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(SongError);
    expect((error as SongError).code).toBe("not-found");
  });
});
