// Tests of the session: the view of one open song, with a real store and player and a silent engine.
import { afterEach, beforeEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import type { NoteRef } from "../../src/editor/edits.ts";
import { createDrop, placeDrop } from "../../src/editor/sectionDrag.ts";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { changeControls, createInstrument, resolvePatch } from "../../src/instruments/instrument.ts";
import { InstrumentError } from "../../src/instruments/model.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session, type SessionState } from "../../src/session/session.ts";
import { applyCommand, createSong, type NewNote, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { flattenSong } from "../../src/song/query.ts";
import { createSongStore } from "../../src/song/store.ts";
import { trackWith } from "../song/build.ts";
import { expectValidSong } from "../song/songRules.ts";

/** Ticks in a bar of 4 beats. */
const BAR = 96;
const SONG_BARS = 16;
/** The volume of a new track. */
const FIRST_VOLUME = 0.8;

function note(id: string, pitch: number, start: number): NewNote {
  return { id, pitch, start, length: 12, velocity: 0.5 };
}

function addNotes(trackId: string, ...notes: NewNote[]): SongCommand {
  return { type: "addNotes", trackId, notes };
}

function free(noteId: string): NoteRef {
  return { noteId, placementId: null };
}

function setVolume(trackId: string, volume: number): SongCommand {
  return { type: "setMix", trackId, volume };
}

/**
 * 16 bars with the tracks "lead" and "bass" and the unused instrument "spare". The lead has
 * the free notes "a" and "b" in bar 0, the bass has "c".
 */
function plainSong(...commands: SongCommand[]): Song {
  return [
    ...trackWith("lead", "kick"),
    ...trackWith("bass", "snare"),
    { type: "addInstrument", instrument: createInstrument("spare", "tom") } as const,
    addNotes("lead", note("a", 60, 0), note("b", 64, 24)),
    addNotes("bass", note("c", 40, 0)),
    ...commands,
  ].reduce(applyCommand, createSong({ bars: SONG_BARS }));
}

/** The plain song with a section of 2 bars on the lead: "p1" at bar 2 and its copy at `copyBar`. */
function sectionSong(copyBar = 10, ...commands: SongCommand[]): Song {
  return plainSong(
    addNotes("lead", note("s", 67, 2 * BAR)),
    { type: "createSection", sectionId: "sec", placementId: "p1", trackIds: ["lead"], bar: 2, bars: 2 },
    { type: "placeSection", placementId: "p2", sectionId: "sec", bar: copyBar },
    ...commands,
  );
}

const openSessions: Session[] = [];

beforeEach(() => {
  setSystemTime(new Date("2030-01-01T00:00:00Z"));
});

afterEach(() => {
  for (const session of openSessions.splice(0)) session.dispose();
  setSystemTime();
});

function setUp(song: Song = plainSong()) {
  const engine = createFakeEngine();
  const store = createSongStore(song);
  // The tests need no timer steps: they only look at the start of the playback.
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  const session = createSession({ store, player, engine, newId: () => `new${++count}` });
  openSessions.push(session);
  const listener = mock(() => {});
  session.subscribe(listener);
  return { engine, store, player, session, listener, state: () => session.getState() };
}

/** Move the system clock forward. */
function wait(ms: number): void {
  setSystemTime(new Date(Date.now() + ms));
}

function volumeOf(song: Song, trackId: string): number | undefined {
  return song.tracks.find(({ id }) => id === trackId)?.volume;
}

/** Place, pitch and track of all notes that sound, without their ids. */
function sounds(song: Song): [trackId: string, pitch: number, start: number][] {
  return flattenSong(song).map(({ trackId, pitch, start }) => [trackId, pitch, start]);
}

/** The bars of all copies of sections. */
function placedBars(song: Song): number[] {
  return song.placements.map(({ bar }) => bar);
}

const FIRST_STATE: SessionState = {
  tab: "song",
  tool: "draw",
  grid: "1/8",
  chord: "single",
  range: { from: 0, to: 8 },
  isTrackOpen: true,
  follow: true,
  trackId: "lead",
  instrumentId: "lead",
  notes: [],
  placementId: null,
  startTick: 0,
  loop: null,
  selectedBars: null,
  canPasteBars: false,
  savedName: null,
  canPaste: false,
  canUndo: false,
  canRedo: false,
  isPlaying: false,
  message: null,
};

describe("first state", () => {
  test("shows the start of the song, with the first track and the first instrument", () => {
    const { session, store } = setUp();
    expect(session.getState()).toEqual(FIRST_STATE);
    expect(session.getSong()).toBe(store.getSong());
  });

  test("has no track and no instrument for an empty song, and only the bars of a short song", () => {
    const { state } = setUp(createSong({ bars: 3 }));
    expect(state()).toEqual({
      ...FIRST_STATE,
      trackId: null,
      instrumentId: null,
      range: { from: 0, to: 3 },
    });
  });
});

describe("getState and subscribe", () => {
  test("a change of the song alone calls the listener but keeps the state object", () => {
    const { session, listener, state } = setUp();
    session.send({ type: "setTitle", title: "One" });
    const before = state();
    listener.mockClear();
    session.send({ type: "setTitle", title: "Two" });
    expect(listener).toHaveBeenCalled();
    expect(session.getSong().title).toBe("Two");
    expect(state()).toBe(before);
  });

  test("a change of the state makes a new object and does not change the old one", () => {
    const { session, state } = setUp();
    const before = state();
    session.setTab("instruments");
    expect(state()).not.toBe(before);
    expect(before).toEqual(FIRST_STATE);
  });

  test("a change made in the store, not in the session, calls the listener", () => {
    const { store, listener, state } = setUp();
    store.dispatch({ type: "setTempo", tempo: 90 });
    expect(listener).toHaveBeenCalled();
    expect(state().canUndo).toBe(true);
  });

  test("a listener never sees a state that does not fit the song", () => {
    const { session, store } = setUp();
    const seen: boolean[] = [];
    session.subscribe(() => {
      const { trackId } = session.getState();
      seen.push(session.getSong().tracks.some(({ id }) => id === trackId));
    });
    store.dispatch({ type: "removeTrack", trackId: "lead" });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen).not.toContain(false);
  });

  test("the returned function ends the subscription", () => {
    const { session } = setUp();
    const listener = mock(() => {});
    const unsubscribe = session.subscribe(listener);
    unsubscribe();
    session.setTab("instruments");
    expect(listener).not.toHaveBeenCalled();
  });

  test("the functions work without `this`", () => {
    const { getState, getSong, send, setTab, selectAll, undo } = setUp().session;
    setTab("instruments");
    selectAll();
    expect(getState()).toMatchObject({ tab: "instruments", notes: [free("a"), free("b")] });
    expect(send({ type: "setTitle", title: "New" })).toBe(true);
    undo();
    expect(getSong().title).toBe("Untitled");
  });
});

describe("setters", () => {
  const cases: [name: string, act: (session: Session) => void, expected: Partial<SessionState>][] = [
    ["setTab", (s) => s.setTab("instruments"), { tab: "instruments" }],
    ["setTool", (s) => s.setTool("select"), { tool: "select" }],
    ["setGrid", (s) => s.setGrid("1/8T"), { grid: "1/8T" }],
    ["setFollow", (s) => s.setFollow(false), { follow: false }],
    ["setRange", (s) => s.setRange({ from: 3, to: 5 }), { range: { from: 3, to: 5 } }],
    ["selectTrack", (s) => s.selectTrack("bass"), { trackId: "bass" }],
    ["selectInstrument", (s) => s.selectInstrument("spare"), { instrumentId: "spare" }],
    ["selectPlacement", (s) => s.selectPlacement("p1"), { placementId: "p1" }],
    ["setStart", (s) => s.setStart(48), { startTick: 48 }],
    ["setLoop", (s) => s.setLoop({ from: 1, to: 2 }), { loop: { from: 1, to: 2 } }],
  ];

  test.each(cases)("%s changes only its value; the same value again calls no listener", (_name, act, expected) => {
    const { session, listener, state } = setUp(sectionSong());
    act(session);
    expect(state()).toEqual({ ...FIRST_STATE, ...expected });
    expect(listener).toHaveBeenCalled();

    const before = state();
    listener.mockClear();
    act(session);
    expect(listener).not.toHaveBeenCalled();
    expect(state()).toBe(before);
  });

  test("selectNotes with the selected notes calls no listener", () => {
    const { session, listener, state } = setUp();
    session.selectNotes([free("a")]);
    expect(state().notes).toEqual([free("a")]);
    listener.mockClear();
    session.selectNotes(state().notes);
    expect(listener).not.toHaveBeenCalled();
  });

  test("setRange moves the range into the song", () => {
    const { session, state } = setUp();
    session.setRange({ from: 14, to: 20 });
    expect(state().range).toEqual({ from: 10, to: 16 });
  });

  test("reveal moves the range only as far as necessary", () => {
    const { session, listener, state } = setUp();
    session.reveal({ from: 9, to: 10 });
    expect(state().range).toEqual({ from: 2, to: 10 });
    listener.mockClear();
    session.reveal({ from: 4, to: 6 });
    expect(listener).not.toHaveBeenCalled();
  });

  test.each([
    [-1, 0],
    [SONG_BARS * BAR - 24, SONG_BARS * BAR - 24],
    [SONG_BARS * BAR - 23, SONG_BARS * BAR - 24],
  ])("setStart(%p) gives %p", (tick, expected) => {
    const { session, state } = setUp();
    session.setStart(24);
    session.setStart(tick);
    expect(state().startTick).toBe(expected);
  });

  test("an unknown id changes nothing", () => {
    const { session, listener, state } = setUp(sectionSong());
    session.selectPlacement("p1");
    const before = state();
    listener.mockClear();
    session.selectTrack("nobody");
    session.selectInstrument("nobody");
    session.selectPlacement("nobody");
    expect(state()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("selection", () => {
  test("another track clears the notes, the same track does not", () => {
    const { session, state } = setUp();
    session.selectNotes([free("a")]);
    session.selectTrack("lead");
    expect(state().notes).toEqual([free("a")]);
    session.selectTrack("bass");
    expect(state().notes).toEqual([]);
  });

  test("a closed track keeps the selection of the track, but not of its notes", () => {
    const { session, state } = setUp();
    session.selectNotes([free("a")]);
    session.closeTrack();
    expect(state()).toMatchObject({ trackId: "lead", notes: [], isTrackOpen: false });
    session.selectTrack("bass");
    expect(state()).toMatchObject({ trackId: "bass", isTrackOpen: false });
    session.openTrack("nobody");
    expect(state().isTrackOpen).toBe(false);
    session.openTrack("bass");
    expect(state()).toMatchObject({ trackId: "bass", isTrackOpen: true });
  });

  test("a copy of a section clears the notes and shows its bars, but keeps the track", () => {
    const { session, state } = setUp(sectionSong());
    session.selectTrack("bass");
    session.selectNotes([free("c")]);
    session.selectPlacement("p2");
    expect(state()).toMatchObject({
      trackId: "bass",
      notes: [],
      placementId: "p2",
      range: { from: 4, to: 12 },
    });
  });

  test("selectPlacement(null) clears the selected copy", () => {
    const { session, state } = setUp(sectionSong());
    session.selectPlacement("p1");
    session.selectPlacement(null);
    expect(state().placementId).toBeNull();
  });

  test("one note clears the selected copy, an empty selection does not", () => {
    const { session, state } = setUp(sectionSong());
    session.selectPlacement("p1");
    session.selectNotes([]);
    expect(state().placementId).toBe("p1");
    session.selectNotes([free("a")]);
    expect(state()).toMatchObject({ placementId: null, notes: [free("a")] });
  });

  test("selectAll selects each note of the selected track once", () => {
    const { session, state } = setUp(sectionSong());
    session.selectAll();
    expect(state().notes).toEqual([free("a"), free("b"), { noteId: "s", placementId: "p1" }]);
  });
});

describe("the state fits the song after each change", () => {
  test("a shorter song clamps the range and cuts the start and the loop", () => {
    const { session, store, state } = setUp();
    session.setRange({ from: 8, to: 16 });
    session.setStart(15 * BAR);
    session.setLoop({ from: 10, to: 16 });
    store.dispatch({ type: "setBars", bars: 12 });
    expect(state()).toMatchObject({
      range: { from: 4, to: 12 },
      startTick: 12 * BAR - 24,
      loop: { from: 10, to: 12 },
    });
  });

  test("a loop without bars in the song becomes null", () => {
    const { session, store, state } = setUp();
    session.setLoop({ from: 12, to: 16 });
    store.dispatch({ type: "setBars", bars: 12 });
    expect(state().loop).toBeNull();
  });

  test("a removed track changes to the first track, or to null if there is none", () => {
    const { session, store, state } = setUp();
    session.selectTrack("bass");
    session.selectNotes([free("c")]);
    store.dispatch({ type: "removeTrack", trackId: "bass" });
    expect(state()).toMatchObject({ trackId: "lead", notes: [] });
    store.dispatch({ type: "removeTrack", trackId: "lead" });
    expect(state().trackId).toBeNull();
  });

  test("the first track and instrument of an empty song become selected", () => {
    const { store, state } = setUp(createSong());
    store.dispatch(trackWith("only", "kick"));
    expect(state()).toMatchObject({ trackId: "only", instrumentId: "only" });
  });

  test("a removed instrument changes to the first instrument", () => {
    const { session, store, state } = setUp();
    session.selectInstrument("spare");
    store.dispatch({ type: "removeInstrument", instrumentId: "spare" });
    expect(state().instrumentId).toBe("lead");
  });

  test("a removed copy of a section changes to null", () => {
    const { session, store, state } = setUp(sectionSong());
    session.selectPlacement("p1");
    store.dispatch({ type: "removePlacement", placementId: "p1" });
    expect(state().placementId).toBeNull();
  });

  test("a removed note leaves the selection and does not come back with undo", () => {
    const { session, store, state } = setUp();
    session.selectNotes([free("a"), free("b")]);
    store.dispatch({ type: "removeNotes", noteIds: ["a"] });
    expect(state().notes).toEqual([free("b")]);
    store.undo();
    expect(state().notes).toEqual([free("b")]);
  });

  test("a selected note that goes into a section stays selected in its new place", () => {
    const { session, store, state } = setUp();
    session.selectNotes([free("a")]);
    store.dispatch({
      type: "createSection",
      sectionId: "sec",
      placementId: "p",
      trackIds: ["lead"],
      bar: 0,
      bars: 1,
    });
    expect(state().notes).toEqual([{ noteId: "a", placementId: "p" }]);
  });
});

describe("send", () => {
  test("applies a list of commands as one undo step", () => {
    const { session, state } = setUp();
    const before = session.getSong();
    const sent = session.send([
      { type: "setTitle", title: "New" },
      { type: "setTempo", tempo: 90 },
    ]);
    expect(sent).toBe(true);
    expect(session.getSong()).toMatchObject({ title: "New", tempo: 90 });
    expect(state()).toMatchObject({ canUndo: true, canRedo: false });
    session.undo();
    expect(session.getSong()).toBe(before);
    expect(state()).toMatchObject({ canUndo: false, canRedo: true });
    session.redo();
    expect(session.getSong().title).toBe("New");
  });

  test("a SongError gives false and its text as an error message, until the next success", () => {
    const { session, state, listener } = setUp();
    const before = session.getSong();
    expect(session.send({ type: "removeInstrument", instrumentId: "lead" })).toBe(false);
    expect(session.getSong()).toBe(before);
    expect(state().message).toEqual({ text: "A track uses this instrument.", isError: true });
    expect(listener).toHaveBeenCalled();
    session.send({ type: "setTempo", tempo: 90 });
    expect(state().message).toBeNull();
  });

  test("other errors pass on", () => {
    const { session } = setUp();
    const instrument = { ...createInstrument("x", "kick"), presetId: "no-such-preset" };
    expect(() => session.send({ type: "addInstrument", instrument })).toThrow(InstrumentError);
  });

  test("commands with the same gesture key are one undo step", () => {
    const { session, state } = setUp();
    session.send({ type: "setTempo", tempo: 90 }, "drag");
    wait(5000);
    session.send({ type: "setTempo", tempo: 95 }, "drag");
    expect(session.getSong().tempo).toBe(95);
    session.undo();
    expect(session.getSong().tempo).toBe(110);
    expect(state().canUndo).toBe(false);
  });
});

describe("undo steps of volume and instrument changes", () => {
  /** An instrument of the song with another attack time. */
  function withAttack(song: Song, id: string, attack: number): SongCommand {
    const instrument = song.instruments.find((other) => other.id === id)!;
    return { type: "updateInstrument", instrument: changeControls(instrument, { attack }) };
  }

  function attackOf(song: Song, id: string): number | undefined {
    return song.instruments.find((other) => other.id === id)?.controls.attack;
  }

  test("volume changes of one track without a pause are one step, also if they take long", () => {
    const { session, state } = setUp();
    for (const volume of [0.5, 0.4, 0.3]) {
      session.send(setVolume("lead", volume));
      wait(900);
    }
    expect(volumeOf(session.getSong(), "lead")).toBe(0.3);
    session.undo();
    expect(volumeOf(session.getSong(), "lead")).toBe(FIRST_VOLUME);
    expect(state().canUndo).toBe(false);
  });

  test("a volume change after a pause is a new step", () => {
    const { session } = setUp();
    session.send(setVolume("lead", 0.5));
    wait(1100);
    session.send(setVolume("lead", 0.4));
    session.undo();
    expect(volumeOf(session.getSong(), "lead")).toBe(0.5);
  });

  test("volume changes of two tracks are two steps", () => {
    const { session } = setUp();
    session.send(setVolume("lead", 0.5));
    session.send(setVolume("bass", 0.4));
    session.undo();
    expect(volumeOf(session.getSong(), "bass")).toBe(FIRST_VOLUME);
    expect(volumeOf(session.getSong(), "lead")).toBe(0.5);
  });

  test("changes of one instrument are one step without a pause, and two with a pause", () => {
    const { session } = setUp();
    const song = session.getSong();
    const first = attackOf(song, "lead");
    session.send(withAttack(song, "lead", 0.1));
    wait(900);
    session.send(withAttack(song, "lead", 0.2));
    wait(1100);
    session.send(withAttack(song, "lead", 0.3));
    session.undo();
    expect(attackOf(session.getSong(), "lead")).toBe(0.2);
    session.undo();
    expect(attackOf(session.getSong(), "lead")).toBe(first);
  });

  test("changes of two instruments are two steps", () => {
    const { session } = setUp();
    session.send(withAttack(session.getSong(), "lead", 0.1));
    session.send(withAttack(session.getSong(), "bass", 0.2));
    session.undo();
    expect(attackOf(session.getSong(), "lead")).toBe(0.1);
    expect(attackOf(session.getSong(), "bass")).not.toBe(0.2);
  });

  test("other changes are always steps of their own", () => {
    const { session } = setUp();
    session.send({ type: "setTempo", tempo: 90 });
    session.send({ type: "setTempo", tempo: 95 });
    session.undo();
    expect(session.getSong().tempo).toBe(90);
  });
});

describe("undo and redo", () => {
  test("both clear the message", () => {
    const { session, state } = setUp();
    const fail = () => session.send({ type: "removeInstrument", instrumentId: "lead" });
    session.send({ type: "setTempo", tempo: 90 });
    fail();
    expect(state().message).not.toBeNull();
    session.undo();
    expect(state().message).toBeNull();
    fail();
    expect(state().message).not.toBeNull();
    session.redo();
    expect(state().message).toBeNull();
  });
});

describe("playback and loop", () => {
  test("togglePlay starts at the start marker, then stops", () => {
    const { session, player, listener, state } = setUp();
    session.setStart(5 * BAR);
    listener.mockClear();
    session.togglePlay();
    expect(player.position()).toBe(5 * BAR);
    expect(state().isPlaying).toBe(true);
    expect(listener).toHaveBeenCalled();
    session.togglePlay();
    expect(player.isPlaying()).toBe(false);
    expect(state().isPlaying).toBe(false);
  });

  test("a start of the player itself calls the listener", () => {
    const { player, listener, state } = setUp();
    player.play();
    expect(listener).toHaveBeenCalled();
    expect(state().isPlaying).toBe(true);
  });

  test("setLoop also sets and removes the loop of the player", () => {
    const { session, player } = setUp();
    session.setLoop({ from: 3, to: 5 });
    player.play(0);
    expect(player.position()).toBe(3 * BAR);
    session.setLoop(null);
    player.play(0);
    expect(player.position()).toBe(0);
  });

  test("toggleLoop uses the visible bars the first time", () => {
    const { session, player, state } = setUp();
    session.setRange({ from: 2, to: 6 });
    session.toggleLoop();
    expect(state().loop).toEqual({ from: 2, to: 6 });
    player.play(0);
    expect(player.position()).toBe(2 * BAR);
  });

  test("toggleLoop turns the loop off, then on again with the last loop", () => {
    const { session, player, state } = setUp();
    session.setLoop({ from: 3, to: 5 });
    session.toggleLoop();
    expect(state().loop).toBeNull();
    player.play(0);
    expect(player.position()).toBe(0);
    session.toggleLoop();
    expect(state().loop).toEqual({ from: 3, to: 5 });
  });
});

describe("copy, cut and paste", () => {
  test("paste puts the notes on the selected track at the start marker and selects them", () => {
    const { session, state } = setUp();
    session.selectNotes([free("a"), free("b")]);
    session.copy();
    expect(state().canPaste).toBe(true);
    const before = session.getSong();
    session.selectTrack("bass");
    session.setStart(5 * BAR);
    session.paste();

    const pasted = session.getSong().tracks[1]!.notes.filter(({ id }) => id !== "c");
    expect(pasted.map(({ pitch, start }) => [pitch, start])).toEqual([
      [60, 5 * BAR],
      [64, 5 * BAR + 24],
    ]);
    expect(state().notes).toEqual(pasted.map(({ id }) => free(id)));
    session.undo();
    expect(session.getSong()).toBe(before);
  });

  test("notes that are pasted into a section are selected in that copy", () => {
    const { session, state } = setUp(sectionSong());
    session.selectNotes([free("a")]);
    session.copy();
    session.setStart(10 * BAR);
    session.paste();
    expect(state().notes).toEqual([{ noteId: expect.any(String), placementId: "p2" }]);
    expect(sounds(session.getSong())).toContainEqual(["lead", 60, 2 * BAR]);
  });

  test("cut copies and removes the notes, in one undo step", () => {
    const { session, state } = setUp();
    const before = session.getSong();
    session.selectNotes([free("a")]);
    session.cut();
    expect(sounds(session.getSong())).toEqual([
      ["bass", 40, 0],
      ["lead", 64, 24],
    ]);
    expect(state()).toMatchObject({ notes: [], canPaste: true });
    session.undo();
    expect(session.getSong()).toBe(before);
  });

  test("copy and cut without notes do nothing, and earlier copied notes stay", () => {
    const { session, listener, state } = setUp();
    session.copy();
    session.cut();
    expect(listener).not.toHaveBeenCalled();
    expect(state()).toEqual(FIRST_STATE);

    session.selectNotes([free("a")]);
    session.copy();
    session.selectNotes([]);
    session.copy();
    session.cut();
    expect(state().canPaste).toBe(true);
  });

  test("paste without copied notes does nothing", () => {
    const { session, listener, state } = setUp();
    session.paste();
    expect(listener).not.toHaveBeenCalled();
    expect(state()).toEqual(FIRST_STATE);
  });

  test("paste without a track does nothing", () => {
    const { session, listener } = setUp();
    session.selectNotes([free("a")]);
    session.copy();
    session.send([
      { type: "removeTrack", trackId: "lead" },
      { type: "removeTrack", trackId: "bass" },
    ]);
    const before = session.getSong();
    listener.mockClear();
    session.paste();
    expect(session.getSong()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  test("copied notes stay after replaceSong", () => {
    const { session, state } = setUp();
    session.selectNotes([free("b")]);
    session.copy();
    session.replaceSong(trackWith("solo", "tom").reduce(applyCommand, createSong()));
    expect(state().canPaste).toBe(true);
    session.paste();
    expect(sounds(session.getSong())).toEqual([["solo", 64, 0]]);
  });
});

describe("deleteSelection", () => {
  test("deletes the selected notes", () => {
    const { session, state } = setUp();
    session.selectNotes([free("a"), free("b")]);
    session.deleteSelection();
    expect(sounds(session.getSong())).toEqual([["bass", 40, 0]]);
    expect(state()).toMatchObject({ notes: [], canPaste: false });
  });

  test("deletes the selected copy of a section if no notes are selected", () => {
    const { session, state } = setUp(sectionSong());
    session.selectPlacement("p1");
    session.deleteSelection();
    expect(session.getSong().placements.map(({ id }) => id)).toEqual(["p2"]);
    expect(state().placementId).toBeNull();
  });

  test("does nothing without a selection", () => {
    const { session, listener } = setUp(sectionSong());
    const before = session.getSong();
    session.deleteSelection();
    expect(session.getSong()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("drop", () => {
  test("makes a new section and selects its copy", () => {
    const { session, state } = setUp();
    const [from, to] = [{ bar: 0, trackId: "lead" }, { bar: 1, trackId: "bass" }];
    session.drop(createDrop(session.getSong(), from, to));
    const [placement] = session.getSong().placements;
    expect(placement?.bar).toBe(0);
    expect(state()).toMatchObject({ placementId: placement!.id, message: null });
  });

  test("moves a copy and keeps it selected", () => {
    const { session, state } = setUp(sectionSong());
    session.drop(placeDrop(session.getSong(), "p1", 5, "move"));
    expect(placedBars(session.getSong())).toEqual([5, 10]);
    expect(state().placementId).toBe("p1");
  });

  test("places an independent copy in one undo step and selects it", () => {
    const { session, state } = setUp(sectionSong());
    const before = session.getSong();
    session.drop(placeDrop(before, "p1", 5, "independent"));
    const song = session.getSong();
    expect(song.sections).toHaveLength(2);
    expect(state().placementId).toBe(song.placements.find(({ bar }) => bar === 5)!.id);
    session.undo();
    expect(session.getSong()).toBe(before);
  });

  test.each([
    ["Replaced 1 note", [note("x", 50, 5 * BAR)]],
    ["Replaced 2 notes", [note("x", 50, 5 * BAR), note("y", 52, 6 * BAR)]],
  ])("gives the message %p if it covers notes", (text, notes) => {
    const { session, state } = setUp(sectionSong(10, addNotes("lead", ...notes)));
    session.drop(placeDrop(session.getSong(), "p1", 5, "link"));
    const song = session.getSong();
    expect(placedBars(song)).toEqual([2, 5, 10]);
    expect(song.tracks[0]!.notes.map(({ id }) => id)).toEqual(["a", "b"]);
    expect(state().message).toEqual({ text, isError: false });
  });

  test("with a problem gives an error message and changes nothing", () => {
    const { session, state } = setUp(sectionSong());
    session.selectPlacement("p1");
    const [song, before] = [session.getSong(), state()];
    session.drop(placeDrop(song, "p1", 9, "link"));
    expect(session.getSong()).toBe(song);
    expect(state()).toEqual({ ...before, message: { text: expect.any(String), isError: true } });
    expect(state().message!.text).not.toBe("");
  });
});

describe("copyAfter", () => {
  test("places a linked copy directly after the selected one", () => {
    const { session } = setUp(sectionSong());
    session.selectPlacement("p1");
    session.copyAfter("link");
    expect(placedBars(session.getSong())).toEqual([2, 4, 10]);
    expect(session.getSong().sections).toHaveLength(1);
  });

  test("places an independent copy, which has its own section", () => {
    const { session } = setUp(sectionSong());
    session.selectPlacement("p1");
    session.copyAfter("independent");
    expect(placedBars(session.getSong())).toEqual([2, 4, 10]);
    expect(session.getSong().sections).toHaveLength(2);
    expectValidSong(session.getSong());
  });

  test("goes past other copies and free notes", () => {
    const { session, state } = setUp(sectionSong(4, addNotes("lead", note("x", 50, 6 * BAR))));
    session.selectPlacement("p1");
    session.copyAfter("link");
    expect(placedBars(session.getSong())).toEqual([2, 4, 7]);
    expect(state().message).toBeNull();
  });

  test.each([
    ["the song ends", sectionSong(14), "p2"],
    [
      "there are notes in all later bars",
      sectionSong(12, addNotes("lead", note("x", 50, 14 * BAR))),
      "p2",
    ],
  ])("gives an error message and changes nothing if %s", (_name, song, placementId) => {
    const { session, state } = setUp(song);
    session.selectPlacement(placementId);
    session.copyAfter("link");
    expect(session.getSong()).toBe(song);
    expect(state().message).toEqual({ text: expect.any(String), isError: true });
  });
});

describe("replaceSong", () => {
  test("stops the player, removes its loop and gives the first state of the new song", () => {
    const { session, player, state } = setUp(sectionSong());
    session.setTab("instruments");
    session.setTool("select");
    session.setGrid("1/4");
    session.selectTrack("bass");
    session.selectInstrument("spare");
    session.selectPlacement("p2");
    session.setStart(BAR);
    session.setLoop({ from: 3, to: 5 });
    session.send({ type: "setTempo", tempo: 90 });
    session.send({ type: "removeInstrument", instrumentId: "lead" });
    session.togglePlay();

    const next = plainSong();
    session.replaceSong(next);
    expect(session.getSong()).toBe(next);
    expect(state()).toEqual(FIRST_STATE);
    expect(player.isPlaying()).toBe(false);
    player.play(0);
    expect(player.position()).toBe(0);
  });

  test("forgets the name of the saved song, or takes the new one", () => {
    const { session, state } = setUp();
    session.setSavedName("First");
    session.send({ type: "setTempo", tempo: 90 });
    session.undo();
    expect(state().savedName).toBe("First");
    session.replaceSong(plainSong(), "Second");
    expect(state()).toEqual({ ...FIRST_STATE, savedName: "Second" });
    session.replaceSong(plainSong());
    expect(state().savedName).toBeNull();
  });

  test("calls the listener for the lost history, also if the song is the same object", () => {
    const { session, listener, state } = setUp();
    session.send({ type: "setTempo", tempo: 90 });
    listener.mockClear();
    session.replaceSong(session.getSong());
    expect(listener).toHaveBeenCalled();
    expect(state().canUndo).toBe(false);
  });
});

describe("previewNote", () => {
  test("plays the pitch now for 0.25 s with the instrument of the selected track", () => {
    const { session, engine } = setUp();
    session.selectTrack("bass");
    engine.advance(2);
    session.previewNote(45);
    expect(engine.resumed).toBe(1);
    expect(engine.notes).toEqual([
      {
        patch: resolvePatch(session.getSong().instruments[1]!),
        note: { pitch: 45, velocity: 0.8 },
        start: 2,
        released: 2.25,
      },
    ]);
  });

  test("does nothing without a track", () => {
    const { session, engine } = setUp(createSong());
    session.previewNote(45);
    expect(engine.notes).toHaveLength(0);
    expect(engine.resumed).toBe(0);
  });

  test("does nothing during playback", () => {
    const { session, engine } = setUp();
    session.togglePlay();
    const count = engine.notes.length;
    session.previewNote(45);
    expect(engine.notes).toHaveLength(count);
  });
});

describe("newId", () => {
  test("uses the function of the caller", () => {
    expect(setUp().session.newId()).toBe("new1");
  });

  test("makes different ids that are not empty by default", () => {
    const engine = createFakeEngine();
    const store = createSongStore(createSong());
    const player = createPlayer({ engine, store, every: () => () => {} });
    const session = createSession({ store, player, engine });
    openSessions.push(session);
    const ids = Array.from({ length: 50 }, () => session.newId());
    expect(ids).not.toContain("");
    expect(new Set(ids).size).toBe(50);
  });
});

describe("dispose", () => {
  test("stops the player, removes its loop and ends the subscription to the store", () => {
    const { session, player, store, listener } = setUp();
    session.setLoop({ from: 3, to: 5 });
    session.togglePlay();
    session.dispose();
    expect(player.isPlaying()).toBe(false);

    listener.mockClear();
    store.dispatch({ type: "setTempo", tempo: 90 });
    expect(listener).not.toHaveBeenCalled();
    player.play(0);
    expect(player.position()).toBe(0);
  });
});
