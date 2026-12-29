// Tests of the tools of an agent, on a real session with a silent engine.
import { beforeEach, describe, expect, test } from "bun:test";
import { createToolRunner, type RunTool } from "../../src/agent/runTool.ts";
import { TOOLS, type ToolName } from "../../src/agent/tools.ts";
import { createBrowserLibrary } from "../../src/app/browserLibrary.ts";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { flattenSong } from "../../src/song/query.ts";
import { dueNotes } from "../../src/player/timing.ts";
import { parseSong } from "../../src/song/file.ts";
import { createSongStore } from "../../src/song/store.ts";
import { encodeWav } from "../../src/player/wav.ts";
import { createMemoryLibrary } from "../song/memoryLibrary.ts";
import { trackWith } from "../song/build.ts";
import { expectValidSong } from "../song/songRules.ts";

let session: Session;
let runTool: RunTool;
let library: ReturnType<typeof createMemoryLibrary>;
/** The songs and bars of the exports. */
let exported: { song: Song; bars: { from: number; to: number }; ending: string }[];
let wav: Blob | null;
const START = new Blob(["start"]);

/** Run a tool as the server does: the arguments go through the check first. */
async function run(name: ToolName, args: object = {}): Promise<any> {
  const { value } = await runTool(name, TOOLS[name].input.parse(args));
  return JSON.parse(JSON.stringify(value));
}

/** Give the text of the error of a call. */
async function errorOf(name: ToolName, args: object = {}): Promise<string> {
  return run(name, args).then(
    () => "no error",
    (reason: Error) => reason.message,
  );
}

const song = () => session.getSong();
const starts = () => flattenSong(song()).map(({ pitch, start, length }) => [pitch, start, length]);

beforeEach(() => {
  const first = [...trackWith("lead", "kick"), ...trackWith("bass", "snare")].reduce(
    applyCommand,
    createSong({ bars: 8 }),
  );
  const store = createSongStore(first);
  const engine = createFakeEngine();
  const player = createPlayer({ engine, store });
  session = createSession({ store, player, engine });
  library = createMemoryLibrary();
  exported = [];
  wav = new Blob(["sound"]);
  runTool = createToolRunner(session, async (exportedSong, bars, ending) => {
    exported.push({ song: exportedSong, bars, ending });
    return wav && { main: wav, ...(ending === "start-and-loop" && { start: START }) };
  }, library);
});

describe("reading", () => {
  test("get_song gives settings, parts and the view, with bars from 1", async () => {
    await run("add_notes", { track: "lead", notes: [{ bar: 3, pitch: "C4" }] });
    await run("create_section", { tracks: ["lead"], from_bar: 3, to_bar: 4, name: "Verse" });
    const result = await run("get_song");
    expect(result).toMatchObject({ title: "Untitled", tempo: 110, beats_per_bar: 4, bars: 8 });
    expect(result.instruments[0]).toMatchObject({ id: "lead", name: "Kick", sound: "kick" });
    expect(result.tracks[0]).toMatchObject({ id: "lead", notes: 1, instrument: "lead", scale: null });
    expect(result.sections[0]).toMatchObject({ name: "Verse", bars: 2, tracks: ["lead"] });
    expect(result.sections[0].copies[0].bar).toBe(3);
    expect(result.view).toMatchObject({ selected_track: "lead", visible_bars: [1, 8] });
  });

  test("get_notes gives the notes of the bars, and names their sections", async () => {
    const notes = [{ bar: 1, pitch: "C4" }, { bar: 2, beat: 2.5, length: 0.5, pitch: "F#3" }];
    await run("add_notes", { track: "lead", notes });
    await run("create_section", { tracks: ["lead"], from_bar: 2, to_bar: 2, name: "Verse" });
    await run("place_section", { section: "verse", bar: 5 });
    const { notes: found } = await run("get_notes", { track: "lead", from_bar: 2 });
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({ bar: 2, beat: 2.5, length: 0.5, pitch: "F♯3", section: "Verse" });
    expect(found[1]).toMatchObject({ bar: 5, beat: 2.5 });
    expect(found[0].id).not.toBe(found[1].id);
  });

  test("get_notes does not give more than 1000 notes, and tells it", async () => {
    const notes = Array.from({ length: 1001 }, () => ({ bar: 1, pitch: 60 }));
    await run("add_notes", { track: "lead", notes });
    const result = await run("get_notes", { track: "lead" });
    expect(result.notes).toHaveLength(1000);
    expect(result.hint).toContain("1 later");
  });

  test("list_sounds finds sounds by category and by words", async () => {
    const all = (await run("list_sounds")).sounds;
    const drums = (await run("list_sounds", { category: "drums" })).sounds;
    expect(drums.length).toBeGreaterThan(3);
    expect(all.length).toBeGreaterThan(drums.length);
    expect((await run("list_sounds", { search: "snare" })).sounds[0].id).toBe("snare");
  });

  test("reading makes no undo step and no message", async () => {
    await run("get_song");
    await run("get_notes", { track: "lead" });
    expect(session.getState()).toMatchObject({ canUndo: false, message: null });
  });
});

describe("each change", () => {
  test("is one undo step and tells the user what it did", async () => {
    const before = song();
    const scale = { root: "Bb", type: "minor-pentatonic" };
    await run("add_track", { sound: "tom", volume: 0.5, scale });
    expect(session.getState().message).toEqual({
      text: expect.stringMatching(/^Agent: added a track/),
      isError: false,
    });
    session.undo();
    expect(song()).toBe(before);
  });

  test("quick changes of one track are separate steps", async () => {
    await run("change_track", { track: "lead", volume: 0.1 });
    await run("change_track", { track: "lead", volume: 0.2 });
    await run("undo");
    expect(song().tracks[0]!.volume).toBe(0.1);
    await run("redo");
    expect(song().tracks[0]!.volume).toBe(0.2);
  });

  test("that the song refuses gives an error to the agent and none to the user", async () => {
    const before = song();
    expect(await errorOf("remove_instrument", { instrument: "lead" })).toContain("A track uses");
    expect(song()).toBe(before);
    expect(session.getState().message).toBeNull();
  });

  test("undo and redo tell when there is nothing to do", async () => {
    expect(await errorOf("undo")).toContain("nothing to undo");
    expect(await errorOf("redo")).toContain("nothing to redo");
  });
});

describe("song and instruments", () => {
  test("new_song removes everything, and undo brings it back", async () => {
    await run("add_notes", { track: "lead", notes: [{ bar: 1, pitch: 60 }] });
    await run("create_section", { tracks: ["lead", "bass"], from_bar: 1, to_bar: 2 });
    const before = song();
    await run("new_song", { title: "Waltz", beats_per_bar: 3, bars: 4 });
    expect(song()).toMatchObject({ title: "Waltz", tempo: 110, beatsPerBar: 3, bars: 4 });
    expect([song().tracks, song().instruments, song().sections, song().placements]).toEqual([[], [], [], []]);
    await run("undo");
    expect(song()).toEqual(before);
  });

  test("change_song changes only what it gets", async () => {
    await run("change_song", { tempo: 90, bars: 12 });
    expect(song()).toMatchObject({ title: "Untitled", tempo: 90, bars: 12 });
    expect(await errorOf("change_song")).toContain("at least one");
  });

  test("add_instrument gives a name that is not in use, and sets controls", async () => {
    const added = await run("add_instrument", { sound: "kick", controls: { attack: 0.5 } });
    expect(added.name).toBe("Kick 2");
    expect(song().instruments.at(-1)!.controls.attack).toBe(0.5);
    await run("change_instrument", { instrument: added.instrument, name: "Boom", controls: { sustain: 0.2 } });
    expect(song().instruments.at(-1)).toMatchObject({ name: "Boom", controls: { attack: 0.5, sustain: 0.2 } });
    await run("change_instrument", { instrument: "boom", sound: "snare" });
    expect(song().instruments.at(-1)).toMatchObject({ name: "Boom", presetId: "snare" });
    await run("remove_instrument", { instrument: "Boom" });
    expect(song().instruments).toHaveLength(2);
  });

  test("an unknown sound or instrument gives an error", async () => {
    expect(await errorOf("add_instrument", { sound: "nothing" })).toContain('"nothing"');
    expect(await errorOf("remove_instrument", { instrument: "nothing" })).toContain('"nothing"');
  });

  test("a name of two instruments needs an id", async () => {
    await run("change_instrument", { instrument: "bass", name: "Kick" });
    expect(await errorOf("change_instrument", { instrument: "kick", name: "A" })).toContain("Use an id");
    await run("change_instrument", { instrument: "lead", name: "A" });
    expect(song().instruments[0]!.name).toBe("A");
  });
});

describe("tracks", () => {
  test("add_track uses an instrument of the song, or makes one", async () => {
    const known = await run("add_track", { instrument: "kick" });
    expect(known.instrument).toBe("lead");
    await run("add_track", { sound: "tom" });
    expect(song().tracks).toHaveLength(4);
    expect(song().instruments.map(({ name }) => name)).toEqual(["Kick", "Snare", expect.any(String)]);
    expect(await errorOf("add_track")).toContain("sound or an instrument");
    expect(await errorOf("add_track", { sound: "tom", instrument: "kick" })).toContain("not both");
  });

  test("change_track changes the mix, the scale and the place", async () => {
    const scale = { root: "Bb", type: "minor-pentatonic" };
    await run("change_track", { track: "lead", muted: true, scale, position: 2, instrument: "snare" });
    expect(song().tracks[1]).toMatchObject({
      id: "lead",
      muted: true,
      instrumentId: "bass",
      scale: { root: 10, type: "minor-pentatonic" },
    });
    await run("change_track", { track: "lead", scale: null });
    expect(song().tracks[1]!.scale).toBeUndefined();
    expect(await errorOf("change_track", { track: "lead", scale: { ...scale, root: "H" } })).toContain('"H"');
  });

  test("a track gets a name when it is new or later, and get_song tells it", async () => {
    await run("add_track", { sound: "tom", name: "Toms" });
    await run("add_drum_track", { name: "Beat" });
    await run("change_track", { track: "lead", name: "Melody" });
    const names = song().tracks.map(({ name }) => name);
    expect(names[0]).toBe("Melody");
    expect(names.slice(-2)).toEqual(["Toms", "Beat"]);
    expect(JSON.stringify(await run("get_song"))).toContain("Melody");
    await run("change_track", { track: "lead", name: "" });
    expect(song().tracks[0]!.name).toBeUndefined();
  });

  test("remove_track removes it", async () => {
    await run("remove_track", { track: "lead" });
    expect(song().tracks.map(({ id }) => id)).toEqual(["bass"]);
  });

  test("a drum track has rows, which count from 1 at the bottom", async () => {
    const { track, rows } = await run("add_drum_track");
    expect(rows[0]).toEqual({ row: 1, instrument: "Kick" });
    expect(rows).toHaveLength(4);
    const { row } = await run("add_drum", { track, sound: "tom", pitch: "C3" });
    expect(row).toBe(5);
    await run("add_notes", { track, notes: [{ bar: 1, row: 5 }, { bar: 1, beat: 2, row: 1 }] });
    expect(starts()).toEqual([[4, 0, 24], [0, 24, 24]]);
    await run("change_drum", { track, row: 5, pitch: 50 });
    await run("change_drum", { track, row: 1, instrument: "snare" });
    expect(song().tracks[2]!.rows![4]!.pitch).toBe(50);
    expect(song().tracks[2]!.rows![0]!.instrumentId).toBe("bass");
    await run("remove_drum", { track, row: 5 });
    expect(starts()).toEqual([[0, 24, 24]]);
    expect(await errorOf("remove_drum", { track, row: 5 })).toContain("only 4 rows");
    expect(await errorOf("remove_drum", { track: "lead", row: 1 })).toContain("not a drum track");
    expect(await errorOf("add_notes", { track, notes: [{ bar: 1, pitch: 60 }] })).toContain("`row`");
  });

  test("drums can mix sounds and instruments, and share a new instrument", async () => {
    const drums = [{ instrument: "snare" }, { sound: "tom" }, { sound: "tom", pitch: 40 }];
    const { rows } = await run("add_drum_track", { drums });
    expect(rows.map((row: any) => row.instrument)).toEqual(["Snare", "Tom", "Tom"]);
    expect(song().instruments).toHaveLength(3);
    expect(song().tracks[2]!.rows![2]!.pitch).toBe(40);
  });
});

describe("notes", () => {
  test("add_notes puts notes and chords at bars and beats", async () => {
    const notes = [
      { bar: 2, beat: 1.5, length: 0.25, pitch: "A4", velocity: 0.3 },
      { bar: 1, pitch: "Bb2", chord: "minor" },
      { bar: 1, beat: 2 + 1 / 3, length: 1 / 3, pitch: 60 },
    ];
    const { ids } = await run("add_notes", { track: "lead", notes });
    expect(ids).toHaveLength(5);
    expect(starts()).toEqual([[46, 0, 24], [49, 0, 24], [53, 0, 24], [60, 32, 8], [69, 108, 6]]);
    const first = (await run("get_notes", { track: "lead", from_bar: 2 })).notes[0];
    expect(first).toEqual({ id: ids[0], bar: 2, beat: 1.5, length: 0.25, pitch: "A4", velocity: 0.3 });
    expectValidSong(song());
  });

  test("a note outside the song or the bar gives an error, and nothing changes", async () => {
    const add = (note: object) => errorOf("add_notes", { track: "lead", notes: [{ bar: 1, pitch: 60 }, note] });
    expect(await add({ bar: 9, pitch: 60 })).toContain("8 bars");
    expect(await add({ bar: 1, beat: 5, pitch: 60 })).toContain("4 beats");
    expect(await add({ bar: 1, pitch: "H4" })).toContain('"H4"');
    expect(await add({ bar: 1 })).toContain("needs a `pitch`");
    expect(await add({ bar: 1, row: 1 })).toContain("`pitch`");
    expect(starts()).toEqual([]);
  });

  test("change_notes keeps all that it does not get", async () => {
    const { ids } = await run("add_notes", { track: "lead", notes: [{ bar: 2, beat: 3, pitch: 60 }] });
    await run("change_notes", { notes: [{ id: ids[0], beat: 1 }] });
    await run("change_notes", { notes: [{ id: ids[0], pitch: "D4", length: 2 }] });
    expect(starts()).toEqual([[62, 96, 48]]);
    expect(await errorOf("change_notes", { notes: [{ id: "x", pitch: 1 }] })).toContain('no note "x"');
  });

  test("a change in one copy of a section changes the others, and the ids stay correct", async () => {
    await run("add_notes", { track: "lead", notes: [{ bar: 1, pitch: 60 }] });
    const { copy } = await run("create_section", { tracks: ["lead"], from_bar: 1, to_bar: 1 });
    await run("place_section", { section: "A", bar: 3 });
    const second = (await run("get_notes", { track: "lead", from_bar: 3 })).notes[0];
    const { ids } = await run("change_notes", { notes: [{ id: second.id, beat: 2, pitch: 65 }] });
    expect(ids).toEqual([second.id]);
    expect(starts()).toEqual([[65, 24, 24], [65, 216, 24]]);
    // Out of the section: the note is then a usual one, only once.
    const { ids: free } = await run("change_notes", { notes: [{ id: second.id, bar: 5 }] });
    expect(free[0]).not.toContain("@");
    expect(starts()).toEqual([[65, 408, 24]]);
    // Into it again.
    const { ids: back } = await run("change_notes", { notes: [{ id: free[0], bar: 1 }] });
    expect(back[0]).toEndWith(`@${copy}`);
  });

  test("remove_notes takes ids, or a track with bars", async () => {
    const notes = [1, 2, 3, 4].map((bar) => ({ bar, pitch: 60 }));
    const { ids } = await run("add_notes", { track: "lead", notes });
    expect((await run("remove_notes", { ids: [ids[0]] })).removed).toBe(1);
    expect((await run("remove_notes", { track: "lead", from_bar: 3 })).removed).toBe(2);
    expect(starts()).toEqual([[60, 96, 24]]);
    expect(await errorOf("remove_notes")).toContain("ids of notes, or a track");
    expect(await errorOf("remove_notes", { ids, from_bar: 1 })).toContain("only for a track");
  });
});

describe("sections", () => {
  test("copies can move, become independent and go away", async () => {
    await run("add_notes", { track: "lead", notes: [{ bar: 1, pitch: 60 }] });
    const made = await run("create_section", { tracks: ["lead"], from_bar: 1, to_bar: 2 });
    expect(made.name).toBe("A");
    const { copy } = await run("place_section", { section: made.section, bar: 3 });
    expect(await errorOf("place_section", { section: "A", bar: 4 })).toContain("already a section");
    await run("move_section", { copy, bar: 5 });
    expect((await run("make_section_independent", { copy })).name).toBe("B");
    // The copied note has an id with two parts, which is not the id of the first note.
    const [first, second] = (await run("get_notes", { track: "lead" })).notes;
    await run("change_notes", { notes: [{ id: second.id, pitch: 70 }] });
    await run("change_notes", { notes: [{ id: first.id, pitch: 50 }] });
    expect(starts().map(([pitch]) => pitch)).toEqual([50, 70]);
    await run("rename_section", { section: "B", name: "End" });
    expect(song().sections.map(({ name }) => name)).toEqual(["A", "End"]);
    await run("remove_section", { copy, keep_notes: true });
    await run("remove_section", { copy: made.copy });
    expect(starts()).toEqual([[70, 384, 24]]);
    expect(song().sections).toEqual([]);
  });

  test("a copy replaces notes only with permission", async () => {
    await run("add_notes", { track: "lead", notes: [{ bar: 1, pitch: 60 }, { bar: 3, pitch: 62 }] });
    await run("create_section", { tracks: ["lead"], from_bar: 1, to_bar: 1 });
    expect(await errorOf("place_section", { section: "A", bar: 3 })).toContain("already notes");
    await run("place_section", { section: "A", bar: 3, replace: true });
    expect(starts().map(([pitch]) => pitch)).toEqual([60, 60]);
  });
});

describe("whole bars", () => {
  /** The bars of the notes on each track, from 1. */
  const barsOf = async (track: string) =>
    (await run("get_notes", { track })).notes.map(({ bar, pitch }: any) => `${bar}:${pitch}`);

  beforeEach(async () => {
    await run("add_notes", { track: "lead", notes: [{ bar: 1, pitch: "C4" }, { bar: 2, pitch: "D4" }, { bar: 3, pitch: "E4" }] });
    await run("add_notes", { track: "bass", notes: [{ bar: 2, pitch: "D2" }] });
  });

  test("insert_bars moves the later bars of all tracks, and can add bars at the end", async () => {
    expect(await run("insert_bars", { bar: 2, count: 2 })).toMatchObject({ bars: 10 });
    expect(await barsOf("lead")).toEqual(["1:C4", "4:D4", "5:E4"]);
    expect(await barsOf("bass")).toEqual(["4:D2"]);
    expect(await run("insert_bars", { bar: 11 })).toMatchObject({ bars: 11 });
    expect(await errorOf("insert_bars", { bar: 13 })).toContain("last possible place is bar 12");
  });

  test("remove_bars closes the gap, as one undo step", async () => {
    const before = song();
    expect(await run("remove_bars", { from_bar: 1, to_bar: 2 })).toEqual({ done: "removed bars 1 to 2", bars: 6 });
    expect(await barsOf("lead")).toEqual(["1:E4"]);
    expect(await barsOf("bass")).toEqual([]);
    await run("undo");
    expect(song()).toEqual(before);
    expect(await errorOf("remove_bars", { from_bar: 1, to_bar: 8 })).toContain("at least one bar");
    expect(await errorOf("remove_bars", { from_bar: 1, to_bar: 9 })).toContain("only 8 bars");
  });

  test("move_bars goes in both directions", async () => {
    await run("move_bars", { from_bar: 1, to_bar: 1, new_bar: 3 });
    expect(await barsOf("lead")).toEqual(["1:D4", "2:E4", "3:C4"]);
    await run("move_bars", { from_bar: 2, to_bar: 3, new_bar: 1 });
    expect(await barsOf("lead")).toEqual(["1:E4", "2:C4", "3:D4"]);
    expect(await errorOf("move_bars", { from_bar: 1, to_bar: 2, new_bar: 8 })).toContain("bar 7");
  });

  test("copy_bars inserts or replaces, and keeps sections linked", async () => {
    await run("create_section", { tracks: ["lead"], from_bar: 1, to_bar: 1 });
    expect(await run("copy_bars", { from_bar: 1, to_bar: 2, new_bar: 3 })).toMatchObject({ bars: 10 });
    expect(await barsOf("lead")).toEqual(["1:C4", "2:D4", "3:C4", "4:D4", "5:E4"]);
    expect(song().sections).toHaveLength(1);
    expect(song().placements).toHaveLength(2);
    expect(await run("copy_bars", { from_bar: 1, to_bar: 1, new_bar: 5, replace: true })).toMatchObject({ bars: 10 });
    expect(await barsOf("lead")).toEqual(["1:C4", "2:D4", "3:C4", "4:D4", "5:C4"]);
    expect(await run("copy_bars", { from_bar: 1, to_bar: 2, new_bar: 11 })).toMatchObject({ bars: 12 });
    // The agent can use the ids of the new notes.
    const { notes } = await run("get_notes", { track: "lead", from_bar: 12 });
    await run("change_notes", { notes: [{ id: notes[0].id, pitch: "G4" }] });
    expect((await barsOf("lead")).at(-1)).toBe("12:G4");
    expectValidSong(song());
  });

  test("the answer tells if a section was cut, but not if it was removed", async () => {
    await run("create_section", { tracks: ["lead"], from_bar: 1, to_bar: 2 });
    expect((await run("insert_bars", { bar: 2 })).hint).toContain("1 copy of a section");
    await run("undo");
    expect((await run("remove_bars", { from_bar: 1, to_bar: 2 })).hint).toBeUndefined();
  });

  test("get_song tells which bars the user selected", async () => {
    expect((await run("get_song")).view.selected_bars).toBeNull();
    session.selectBars({ from: 1, to: 3 });
    expect((await run("get_song")).view.selected_bars).toEqual([2, 3]);
  });
});

describe("view, playback and export", () => {
  test("show selects the track and the bars", async () => {
    session.setTab("instruments");
    expect(await run("show", { track: "bass", from_bar: 3, to_bar: 4 })).toEqual({ visible_bars: [3, 4] });
    expect(session.getState()).toMatchObject({ tab: "song", trackId: "bass", range: { from: 2, to: 4 } });
    await run("show", { track: "lead" });
    expect(session.getState()).toMatchObject({ trackId: "lead", range: { from: 2, to: 4 } });
  });

  test("play starts at a bar, also during playback, and stop stops", async () => {
    expect(await run("play", { from_bar: 2 })).toEqual({ is_playing: true });
    expect(session.getState().startTick).toBe(96);
    expect(await run("play", { from_bar: 3 })).toEqual({ is_playing: true });
    expect(session.getState().startTick).toBe(192);
    await run("stop");
    expect(session.getState().isPlaying).toBe(false);
    await run("stop");
    expect(session.getState().isPlaying).toBe(false);
  });

  test("export_audio makes a file of the bars", async () => {
    const { audio } = await runTool("export_audio", { from_bar: 2, to_bar: 3 });
    expect(audio).toEqual([wav!]);
    expect(exported).toEqual([{ song: song(), bars: { from: 1, to: 3 }, ending: "fade" }]);
    expect((await runTool("export_audio", { ending: "loop" })).audio).toEqual([wav!]);
    expect((await runTool("export_audio", { ending: "start-and-loop" })).audio).toEqual([wav!, START]);
    expect(exported.slice(1).map(({ ending }) => ending)).toEqual(["loop", "start-and-loop"]);
    expect(await errorOf("export_audio", { from_bar: 3, to_bar: 2 })).toContain("after the last");
    wav = null;
    expect(await errorOf("export_audio")).toContain("Nothing can be heard");
  });
});

describe("the sound of single tracks", () => {
  /** The tracks that the exported song lets the user hear. */
  const heard = () => exported.map(({ song }) => dueNotes(song, 0, 10_000).map(({ trackId }) => trackId));

  beforeEach(async () => {
    for (const track of ["lead", "bass"]) await run("add_notes", { track, notes: [{ bar: 1, pitch: 60 }] });
    await run("change_track", { track: "bass", muted: true, name: "Low" });
  });

  test("export_audio can give only some tracks, also muted ones, and does not change the song", async () => {
    const before = song();
    const { value } = await runTool("export_audio", { tracks: ["bass"] });
    expect(value).toEqual({ title: "Untitled - Low" });
    expect(await run("export_audio", { tracks: ["lead", "bass"] })).toEqual({ title: "Untitled" });
    await run("export_audio");
    expect(heard()).toEqual([["bass"], ["lead", "bass"], ["lead"]]);
    expect(song()).toBe(before);
    expect(await errorOf("export_audio", { tracks: ["x"] })).toContain('no track "x"');
  });

  test("measure_audio gives the levels of the sum, of each track and of groups of bars", async () => {
    // 110 beats per minute: a bar has 4 * 60 / 110 seconds. The second half is silent.
    const bar = Math.round((44100 * 240) / 110);
    const samples = new Float32Array(3 * bar).fill(0.5, 0, 2 * bar);
    wav = new Blob([encodeWav({ samples, sampleRate: 44100 })]);
    const { mix, tracks } = await run("measure_audio", { from_bar: 2, to_bar: 4, every_bars: 2 });
    expect(mix).toEqual({
      peak: 0.5,
      mean_level_db: -7.8,
      groups: [
        { from_bar: 2, to_bar: 3, peak: 0.5, mean_level_db: -6 },
        { from_bar: 4, to_bar: 4, peak: 0, mean_level_db: null },
      ],
    });
    expect(tracks).toMatchObject([{ id: "lead", name: "Kick" }, { id: "bass", name: "Low", muted: true }]);
    expect(heard()).toEqual([["lead"], ["lead"], ["bass"]]);
    expect(exported.every(({ bars }) => bars.from === 1 && bars.to === 4)).toBe(true);
    wav = null;
    expect((await run("measure_audio", { tracks: ["lead"] })).tracks).toEqual([
      { id: "lead", name: "Kick", peak: 0, mean_level_db: null },
    ]);
  });
});

test("export_song gives a file that the program can open", async () => {
  await run("add_notes", { track: "lead", notes: [{ bar: 1, pitch: 60 }] });
  const { title, json } = await run("export_song");
  expect(title).toBe("Untitled");
  expect(parseSong(json)).toEqual(song());
});

test("import_song opens the text of a file, but does not lose changes", async () => {
  const { json } = await run("export_song");
  await run("save_song", { name: "One" });
  await run("change_song", { title: "Changed" });
  expect(await errorOf("import_song")).toContain("Give `file` or `json`");
  expect(await errorOf("import_song", { json })).toContain("not saved");
  // A bad file is refused, and the open song stays.
  expect(await errorOf("import_song", { json: "{}", discard_changes: true })).not.toBe("no error");
  expect(await errorOf("import_song", { json: "no", discard_changes: true })).not.toBe("no error");
  expect(song().title).toBe("Changed");
  await run("save_song");
  expect(await run("import_song", { json })).toEqual({ opened: "Untitled", tracks: 2, bars: 8 });
  expect(song()).toEqual(parseSong(json));
  // The next save must not go over "One".
  expect(session.getState()).toMatchObject({ savedName: null, canUndo: false });
});

describe("saved songs", () => {
  const add = (pitch: number) => run("add_notes", { track: "lead", notes: [{ bar: 1, pitch }] });

  test("a song can be saved, changed and opened again", async () => {
    expect(await errorOf("save_song")).toContain("Give a name");
    expect(await run("save_song", { name: " One " })).toEqual({ saved_as: "One" });
    expect((await run("get_song")).saved_as).toBe("One");
    await add(60);
    expect(await errorOf("open_song", { name: "One" })).toContain("not saved");
    await run("save_song");
    await run("change_song", { title: "Other" });
    await run("open_song", { name: "One", discard_changes: true });
    expect(song().title).toBe("Untitled");
    expect(starts()).toHaveLength(1);
    // Nothing has changed since it was saved.
    await run("open_song", { name: "One" });
    expect(await errorOf("open_song", { name: "Two" })).toContain("Two");
  });

  test("the library of the browser also knows that nothing has changed", async () => {
    const real = createBrowserLibrary(localStorage);
    const runReal = createToolRunner(session, async () => null, real);
    await run("add_track", { sound: "flute", name: "Flute", scale: { root: "C", type: "major" } });
    await run("add_chord_track", { instrument: "lead", name: "Pad", chords: [{ bar: 1, root: "C3" }] });
    await add(60);
    await run("create_section", { tracks: ["lead"], from_bar: 1, to_bar: 1 });
    await runReal("save_song", { name: "Real" });
    await runReal("open_song", { name: "Real" });
    await add(62);
    expect(runReal("open_song", { name: "Real" })).rejects.toThrow("not saved");
    await real.remove("Real");
  });

  test("another saved song is replaced only with permission", async () => {
    await run("save_song", { name: "One" });
    await run("save_song", { name: "Two" });
    expect(await errorOf("save_song", { name: "One" })).toContain("already another");
    await run("save_song", { name: "One", replace: true });
    const { songs } = await run("list_songs");
    expect(songs.map(({ name, is_open }: any) => [name, is_open])).toEqual([["One", true], ["Two", undefined]]);
  });

  test("delete_song deletes only the song with the exact name", async () => {
    await run("save_song", { name: "One" });
    await run("save_song", { name: "Two" });
    expect(await errorOf("delete_song", { name: "one" })).toContain("exact name");
    expect(await run("delete_song", { name: "One" })).toEqual({ deleted: "One" });
    expect([...library.songs.keys()]).toEqual(["Two"]);
    expect(session.getState().savedName).toBe("Two");
  });

  test("the open song stays after delete_song, and is not saved then", async () => {
    await run("save_song", { name: "One" });
    await run("save_song", { name: "Two" });
    const before = song();
    expect((await run("delete_song", { name: "Two" })).note).toContain("not saved");
    expect(song()).toBe(before);
    expect(session.getState().savedName).toBeNull();
    expect(await errorOf("open_song", { name: "One" })).toContain("not saved");
  });

  test("check_storage tells the space in kB", async () => {
    library.measure = async () => ({ used: 1536, limit: 5120, songs: [{ name: "One", size: 1024 }] });
    expect(await run("check_storage")).toEqual({
      used_kb: 1.5,
      limit_kb: 5,
      free_kb: 3.5,
      songs: [{ name: "One", kb: 1 }],
    });
  });

  test("a new song does not go over the saved one", async () => {
    await run("save_song", { name: "One" });
    await run("new_song");
    expect(await errorOf("save_song")).toContain("Give a name");
    // The new song is empty, so nothing is lost.
    await run("open_song", { name: "One" });
    expect(song().tracks).toHaveLength(2);
  });
});

test("the check refuses names that a tool does not know", () => {
  expect(TOOLS.add_notes.input.safeParse({ track: "a", notes: [{ bar: 1, tone: 3 }] }).success).toBe(false);
  expect(TOOLS.add_notes.input.safeParse({ track: "a", notes: [{ bar: 0, pitch: 3 }] }).success).toBe(false);
});

describe("chord tracks", () => {
  test("add_chord_track writes chords and a rhythm, and get_song gives them back", async () => {
    const { track } = await run("add_chord_track", {
      instrument: "lead",
      name: "Pad",
      chords: [{ bar: 1, root: "A3", type: "minor" }, { bar: 2, root: "F3", rhythm: [{ beat: 2 }] }],
      rhythm: [{ beat: 1 }, { beat: 3, length: 1 }],
      mode: "up",
    });
    expectValidSong(song());
    const { tracks } = await run("get_song");
    expect(tracks[2]).toMatchObject({
      id: track,
      name: "Pad",
      notes: 3,
      chords: [
        { bar: 1, root: "A3", type: "minor", rhythm: [{ beat: 1, length: 2 }, { beat: 3, length: 1 }] },
        { bar: 2, root: "F3", type: "major", rhythm: [{ beat: 2, length: 3 }] },
      ],
      mode: "up",
    });
    const { notes } = await run("get_notes", { track, to_bar: 1 });
    expect(notes[0]).toMatchObject({ bar: 1, beat: 1, pitch: "A3" });
    expect(notes[0].id).toBeUndefined();

    // A bar can change its rhythm and keep its chord.
    await run("change_chords", { track, chords: [{ bar: 1, rhythm: [{ beat: 4 }] }] });
    expect((await run("get_song")).tracks[2].chords[0]).toMatchObject({ type: "minor", rhythm: [{ beat: 4 }] });
    await run("change_chords", { track, rhythm: [{ beat: 3 }] });
    const all = (await run("get_song")).tracks[2].chords;
    expect(all.map((chord: any) => chord.rhythm[0].beat)).toEqual([3, 3]);

    await run("change_chords", { track, chords: [{ bar: 1, root: null }] });
    expect((await run("get_song")).tracks[2].chords).toHaveLength(1);
  });

  test("its notes can change only after turn_into_note_track", async () => {
    const { track } = await run("add_chord_track", { instrument: "lead", chords: [{ bar: 1, root: "C4" }] });
    const note = { bar: 1, pitch: "C4" };
    expect(await errorOf("add_notes", { track, notes: [note] })).toContain("change_chords");
    expect(await errorOf("remove_notes", { track })).toContain("change_chords");
    await run("turn_into_note_track", { track });
    await run("add_notes", { track, notes: [note] });
    expect(await errorOf("change_chords", { track, mode: "up" })).toContain("not a chord track");
  });

  test("wrong bars, beats and empty changes give an error", async () => {
    const { track } = await run("add_chord_track", { instrument: "lead" });
    expect(await errorOf("change_chords", { track })).toContain("Give chords");
    expect(await errorOf("change_chords", { track, chords: [{ bar: 9, root: "C4" }] })).toContain("no bar 9");
    expect(await errorOf("change_chords", { track, rhythm: [{ beat: 5 }] })).toContain("only 4 beats");
    expect(await errorOf("change_chords", { track, rhythm: [{ beat: 1 }] })).toContain("no chords");
    expect(await errorOf("change_chords", { track, chords: [{ bar: 1, type: "minor" }] })).toContain("Give a root");
  });
});

test("duplicate_track and the overlays of change_track", async () => {
  const { track } = await run("duplicate_track", { track: "lead" });
  expect((await run("get_song")).tracks.map(({ id }: { id: string }) => id)).toEqual(["lead", track, "bass"]);
  await run("change_track", { track: "lead", overlays: [track, "bass"] });
  expect((await run("get_song")).tracks[0].overlays).toEqual([track, "bass"]);
  await run("change_track", { track: "lead", overlays: [] });
  expect((await run("get_song")).tracks[0].overlays).toBeUndefined();
});
