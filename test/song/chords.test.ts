// Tests chord tracks, overlays and copies of tracks in the song model.
import { describe, expect, test } from "bun:test";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { parseSong, serialiseSong } from "../../src/song/file.ts";
import type { ChordHit, ChordTrack, Song } from "../../src/song/model.ts";
import { chordsOfTrack, flattenSong, nextFreeBar } from "../../src/song/query.ts";
import { trackWith } from "./build.ts";
import { deepFreeze, expectValidSong } from "./songRules.ts";

const BAR = 96;

/** Apply commands to a frozen song, and check each result. */
function run(song: Song, ...commands: SongCommand[]): Song {
  return commands.reduce((before, command) => {
    const after = deepFreeze(applyCommand(before, command));
    expectValidSong(after);
    return after;
  }, song);
}

const chord = (bar: number, pitch: number, type = "major"): SongCommand => ({
  type: "setChord",
  trackId: "ch",
  bar,
  chord: { pitch, type },
});
const hit = (start: number, length = 24): ChordHit => ({ start, length, velocity: 0.5 });
const rhythm = (bar: number, ...hits: ChordHit[]): SongCommand => ({
  type: "setRhythm",
  trackId: "ch",
  bar,
  rhythm: hits,
});
const section = (bar: number, bars: number, ...trackIds: string[]): SongCommand => ({
  type: "createSection",
  sectionId: "s",
  placementId: "p1",
  trackIds,
  bar,
  bars,
});

/** 8 bars: a note track "lead" and a chord track "ch" with chords in bars 0 and 1. */
function start(beatsPerBar: 3 | 4 = 4): Song {
  return run(
    createSong({ bars: 8, beatsPerBar }),
    ...trackWith("lead", "electric-piano"),
    { type: "addChordTrack", trackId: "ch", instrumentId: "lead" },
    chord(0, 60),
    chord(1, 57, "minor"),
  );
}

const trackOf = (song: Song) => song.tracks.find(({ id }) => id === "ch") as ChordTrack;
/** Where a track sounds, without ids. */
const sounds = (song: Song, trackId = "ch") =>
  flattenSong(song)
    .filter((note) => note.trackId === trackId)
    .map(({ start, length, pitch }) => [start, length, pitch]);
/** The rhythm of each chord, by bar. */
const rhythms = (song: Song) =>
  Object.fromEntries(chordsOfTrack(song, "ch").map((chord) => [chord.bar, chord.rhythm]));
const chords = (song: Song, trackId = "ch") =>
  chordsOfTrack(song, trackId).map(({ bar, pitch, type }) => `${bar}:${pitch}${type}`);

describe("the notes of a chord track", () => {
  test("a new rhythm plays each chord for the full bar", () => {
    expect(sounds(start())).toEqual([
      [0, BAR, 60], [0, BAR, 64], [0, BAR, 67],
      [BAR, BAR, 57], [BAR, BAR, 60], [BAR, BAR, 64],
    ]);
    expect(sounds(start(3))[0]).toEqual([0, 72, 60]);
  });

  test("an arpeggio plays one note for each hit, and starts again in each bar", () => {
    const hits = [0, 24, 48, 72].map((at) => hit(at));
    const pitches = (mode: "up" | "down", count: number) =>
      sounds(run(start(), rhythm(0, ...hits.slice(0, count)), rhythm(1, ...hits.slice(0, count)), { type: "setChordMode", trackId: "ch", mode })).map(
        ([, , pitch]) => pitch,
      );
    expect(pitches("up", 4)).toEqual([60, 64, 67, 60, 57, 60, 64, 57]);
    expect(pitches("down", 4)).toEqual([67, 64, 60, 67, 64, 60, 57, 64]);
    expect(pitches("up", 2)).toEqual([60, 64, 57, 60]);
  });

  test("hits are sorted, cut at the next hit and at the end of the bar", () => {
    const song = run(start(), rhythm(0, hit(48, 500), hit(0, 60)));
    expect(rhythms(song)[0]).toEqual([hit(0, 48), hit(48, 48)]);
    expect(rhythms(run(song, rhythm(0, hit(0, 5), hit(0, 9))))[0]).toEqual([hit(0, 9)]);
  });

  test("each bar has its own rhythm, which stays if the chord changes", () => {
    const song = run(start(), rhythm(1, hit(24)), chord(1, 65));
    expect(sounds(song)).toEqual([
      [0, BAR, 60], [0, BAR, 64], [0, BAR, 67],
      [BAR + 24, 24, 65], [BAR + 24, 24, 69], [BAR + 24, 24, 72],
    ]);
    const given = run(song, { type: "setChord", trackId: "ch", bar: 2, chord: { pitch: 60, type: "major", rhythm: [hit(48)] } });
    expect(rhythms(given)[2]).toEqual([hit(48)]);
  });

  test("a bar of another length keeps a full hit full", () => {
    const three = run(start(), { type: "setBeatsPerBar", beatsPerBar: 3 });
    expect(rhythms(three)[0]![0]!.length).toBe(72);
    expect(rhythms(run(three, { type: "setBeatsPerBar", beatsPerBar: 4 }))[0]![0]!.length).toBe(96);
    const late = run(start(), rhythm(0, hit(0), hit(80, 10)), { type: "setBeatsPerBar", beatsPerBar: 3 });
    expect(rhythms(late)[0]).toEqual([hit(0)]);
  });
});

test("wrong chords, and notes on a chord track, are refused", () => {
  const song = start();
  const refused: SongCommand[] = [
    chord(8, 60),
    chord(0, 125),
    chord(0, 60, "unknown"),
    { ...(chord(0, 60) as Extract<SongCommand, { type: "setChord" }>), trackId: "lead" },
    rhythm(0, hit(96)),
    // This bar has no chord.
    rhythm(2, hit(0)),
    { type: "addNotes", trackId: "ch", notes: [{ id: "n", pitch: 60, start: 0, length: 1, velocity: 1 }] },
    { type: "setScale", trackId: "ch", scale: { root: 0, type: "major" } },
    { type: "setBars", bars: 1 },
  ];
  for (const command of refused) expect(() => applyCommand(song, command), JSON.stringify(command)).toThrow();
});

describe("chords in sections", () => {
  /** Bars 0 and 1 are a section, with a linked copy in bars 4 and 5. */
  const linked = () =>
    run(start(), section(0, 2, "lead", "ch"), { type: "placeSection", placementId: "p2", sectionId: "s", bar: 4 });

  test("linked copies share the chords", () => {
    expect(trackOf(linked()).chords).toEqual([]);
    const changed = run(linked(), chord(5, 65));
    expect(chords(changed)).toEqual(["0:60major", "1:65major", "4:60major", "5:65major"]);
    const removed = run(changed, { type: "setChord", trackId: "ch", bar: 0, chord: null });
    expect(chords(removed)).toEqual(["1:65major", "5:65major"]);
    const { 0: first, 1: second, 4: copy } = rhythms(run(linked(), rhythm(4, hit(24))));
    expect([first, copy]).toEqual([[hit(24)], [hit(24)]]);
    expect(second).not.toEqual(first);
  });

  test("an independent copy has its own chords, and free chords keep their place", () => {
    const apart = run(linked(), { type: "makeIndependent", placementId: "p2", sectionId: "s2" }, chord(4, 72));
    expect(chords(apart)).toEqual(["0:60major", "1:57minor", "4:72major", "5:57minor"]);
    const free = run(linked(), { type: "removeBracket", placementId: "p2" });
    expect(trackOf(free).chords.map(({ bar }) => bar)).toEqual([4, 5]);
    expect(sounds(free)).toEqual(sounds(linked()));
  });

  test("a section replaces chords only with permission, also if they make no sound", () => {
    const song = run(linked(), chord(6, 60), rhythm(0), rhythm(1), rhythm(6));
    expect(flattenSong(song)).toEqual([]);
    const place = { type: "placeSection", placementId: "p3", sectionId: "s", bar: 6 } as const;
    expect(() => applyCommand(song, place)).toThrow("already notes or chords");
    expect(nextFreeBar(song, "s", 5)).toBe(6);
    expect(nextFreeBar(song, "s", 2)).toBe(2);
    expect(chords(run(song, { ...place, replace: true }))).toContain("6:60major");
    expect(trackOf(run(song, { type: "movePlacement", placementId: "p2", bar: 6, replace: true })).chords).toEqual([]);
  });

  test("the track turns into notes that sound the same, in all copies", () => {
    const song = run(linked(), chord(7, 62), rhythm(1, hit(0), hit(36)), rhythm(7, hit(12)), {
      type: "setChordMode",
      trackId: "ch",
      mode: "up",
    });
    const converted = run(song, { type: "convertChordTrack", trackId: "ch" });
    expect(sounds(converted)).toEqual(sounds(song));
    expect(converted.tracks[1]!.chords).toBeUndefined();
    expect(converted.placements).toEqual(song.placements);
    expect(() => applyCommand(converted, { type: "convertChordTrack", trackId: "ch" })).toThrow();
  });

  test("a file keeps chord tracks, and a wrong one is refused", () => {
    const song = run(linked(), chord(7, 62), { type: "setOverlays", trackId: "lead", overlayIds: ["ch"] });
    expect(parseSong(serialiseSong(song))).toEqual(song);
    const broken = (change: (track: any, song: any) => void) => {
      const data = JSON.parse(serialiseSong(song));
      change(data.tracks[1], data);
      return () => parseSong(JSON.stringify(data));
    };
    expect(broken((track) => track.chords.push({ ...track.chords[0], bar: 0 }))).toThrow("inside a section");
    expect(broken((track) => track.chords.push({ ...track.chords[0], bar: 7 }))).toThrow("only one");
    expect(broken((track) => (track.mode = "sideways"))).toThrow();
    expect(broken((track) => delete track.chords[0].rhythm)).toThrow();
    expect(broken((_, { sections }) => delete sections[0].parts[1].chords)).toThrow();
    expect(broken((track, { tracks }) => (tracks[0].overlays = [track.id, track.id]))).toThrow();
    expect(broken((_, { tracks }) => (tracks[0].overlays = ["gone"]))).toThrow();
  });
});

describe("overlays", () => {
  const overlays = (trackId: string, ...overlayIds: string[]): SongCommand => ({
    type: "setOverlays",
    trackId,
    overlayIds,
  });
  const song = () =>
    run(start(), { type: "addTrack", trackId: "bass", instrumentId: "lead" }, {
      type: "addDrumTrack",
      trackId: "drums",
      rows: [{ instrumentId: "lead", pitch: 60 }],
    });

  test("are kept in song order, and go away with their track", () => {
    const both = run(song(), overlays("lead", "bass", "ch"));
    expect(both.tracks[0]!.overlays).toEqual(["ch", "bass"]);
    const one = run(both, { type: "removeTrack", trackId: "ch" });
    expect(one.tracks[0]!.overlays).toEqual(["bass"]);
    expect("overlays" in run(one, overlays("lead")).tracks[0]!).toBe(false);
  });

  test("refuse the track itself, drums, repeats and unknown tracks", () => {
    for (const wrong of [
      overlays("lead", "lead"),
      overlays("lead", "drums"),
      overlays("lead", "ch", "ch"),
      overlays("lead", "gone"),
      overlays("drums", "lead"),
      overlays("ch", "lead"),
    ]) {
      expect(() => applyCommand(song(), wrong), JSON.stringify(wrong)).toThrow();
    }
  });
});

describe("a copy of a track", () => {
  test("is below the original, sounds the same and has its own sections", () => {
    const song = run(
      start(),
      { type: "renameTrack", trackId: "lead", name: "Tune" },
      { type: "addNotes", trackId: "lead", notes: [
        { id: "n", pitch: 60, start: 0, length: 9, velocity: 1 },
        { id: "free", pitch: 62, start: 3 * BAR, length: 9, velocity: 1 },
      ] },
      section(0, 2, "lead", "ch"),
      { type: "placeSection", placementId: "p2", sectionId: "s", bar: 4 },
    );
    const copied = run(song, { type: "duplicateTrack", trackId: "lead", newTrackId: "copy" }, {
      type: "duplicateTrack",
      trackId: "ch",
      newTrackId: "ch2",
    });
    expect(copied.tracks.map(({ id }) => id)).toEqual(["lead", "copy", "ch", "ch2"]);
    expect(copied.tracks[1]!.name).toBe("Tune 2");
    expect(sounds(copied, "copy")).toEqual(sounds(song, "lead"));
    expect(sounds(copied, "ch2")).toEqual(sounds(song, "ch"));
    expect(new Set(copied.sections.map(({ name }) => name)).size).toBe(3);
    // The copy can change without the original.
    const changed = run(copied, { type: "setChord", trackId: "ch2", bar: 0, chord: null });
    expect(chords(changed)).toEqual(chords(song));
    expect(chords(changed, "ch2")).toEqual(["1:57minor", "5:57minor"]);
  });

  test("is refused if the song is full", () => {
    let song = start();
    for (let count = 3; count <= 16; count++) {
      song = run(song, { type: "duplicateTrack", trackId: "ch", newTrackId: `t${count}` });
    }
    expect(() => applyCommand(song, { type: "duplicateTrack", trackId: "ch", newTrackId: "x" })).toThrow("at most 16");
  });
});
