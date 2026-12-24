// Tests of the toolbar with a real session: each control's effect, shown state and disabled cases.
import { afterEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { createSongStore } from "../../src/song/store.ts";
import { Toolbar } from "../../src/studio/Toolbar.tsx";
import { trackWith } from "../song/build.ts";

const openSessions: Session[] = [];

afterEach(() => {
  cleanup();
  for (const session of openSessions.splice(0)) session.dispose();
});

/** A song of 16 bars with one track. */
function songWith(...commands: SongCommand[]): Song {
  return [...trackWith("lead", "kick"), ...commands].reduce(applyCommand, createSong({ bars: 16 }));
}

function openSession(song: Song): Session {
  const engine = createFakeEngine();
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  const session = createSession({ store, player, engine });
  openSessions.push(session);
  return session;
}

/** Show the toolbar for a song. */
function setUp(song: Song = songWith()): Session {
  const session = openSession(song);
  render(<Toolbar session={session} />);
  return session;
}

/** The message that a session gives when the song refuses a command. */
function refusalOf(song: Song, command: SongCommand): string {
  const session = openSession(song);
  expect(session.send(command)).toBe(false);
  return session.getState().message!.text;
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

function press(name: string): void {
  fireEvent.click(button(name));
}

function isPressed(name: string): boolean {
  return button(name).getAttribute("aria-pressed") === "true";
}

function select(name: string): HTMLSelectElement {
  return screen.getByRole<HTMLSelectElement>("combobox", { name });
}

function optionTexts(name: string): string[] {
  return [...select(name).options].map((option) => option.text);
}

function shownOption(name: string): string | undefined {
  // Not `selectedOptions`: happy-dom does not update it after a change by React.
  return [...select(name).options].find((option) => option.value === select(name).value)?.text;
}

function choose(name: string, text: string): void {
  const option = [...select(name).options].find((candidate) => candidate.text === text);
  fireEvent.change(select(name), { target: { value: option!.value } });
}

function field(name: string): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("spinbutton", { name });
}

function enter(name: string, text: string): void {
  fireEvent.change(field(name), { target: { value: text } });
  fireEvent.keyDown(field(name), { key: "Enter" });
}

test("is a toolbar with the name Tools and has its controls in order", () => {
  setUp();
  const controls = [
    button("Play"),
    button("Loop"),
    button("Follow"),
    button("Draw"),
    button("Select"),
    select("Grid"),
    button("Undo"),
    button("Redo"),
    button("Zoom in"),
    button("Zoom out"),
    button("Whole song"),
    button("Other tracks"),
    field("Tempo"),
    field("Bars"),
    select("Beats in a bar"),
  ];
  const toolbar = screen.getByRole("toolbar", { name: "Tools" });
  const shown = [...toolbar.querySelectorAll("button, select, input")];
  expect(shown.map((element) => controls.indexOf(element as never))).toEqual(controls.map((_, i) => i));
});

describe("playback", () => {
  test("Play starts the playback and changes to Stop, which stops it", () => {
    const session = setUp();
    press("Play");
    expect(session.getState().isPlaying).toBe(true);
    expect(screen.queryByRole("button", { name: "Play" })).toBeNull();
    press("Stop");
    expect(session.getState().isPlaying).toBe(false);
    expect(button("Play")).toBeDefined();
  });

  test("Loop turns the loop on and off, and shows it", () => {
    const session = setUp();
    expect(button("Loop").getAttribute("aria-pressed")).toBe("false");
    press("Loop");
    expect(session.getState().loop).toEqual({ from: 0, to: 8 });
    expect(isPressed("Loop")).toBe(true);
    press("Loop");
    expect(session.getState().loop).toBeNull();
    expect(isPressed("Loop")).toBe(false);
  });
});

describe("tool and grid", () => {
  test("Draw and Select set the tool, and only the present one is pressed", () => {
    const session = setUp();
    expect([isPressed("Draw"), isPressed("Select")]).toEqual([true, false]);
    press("Select");
    expect(session.getState().tool).toBe("select");
    expect([isPressed("Draw"), isPressed("Select")]).toEqual([false, true]);
    press("Draw");
    expect(session.getState().tool).toBe("draw");
    expect([isPressed("Draw"), isPressed("Select")]).toEqual([true, false]);
  });

  test("Grid offers the four grids, shows the present one and sets it", () => {
    const session = setUp();
    expect(optionTexts("Grid")).toEqual(["1/4", "1/8", "1/16", "1/8T"]);
    expect(shownOption("Grid")).toBe("1/8");
    choose("Grid", "1/8T");
    expect(session.getState().grid).toBe("1/8T");
    expect(shownOption("Grid")).toBe("1/8T");
  });
});

test("Undo and Redo move in the history, and are disabled when there is nothing to do", () => {
  const session = setUp(songWith({ type: "setTempo", tempo: 100 }));
  expect([button("Undo").disabled, button("Redo").disabled]).toEqual([true, true]);
  act(() => void session.send({ type: "setTempo", tempo: 90 }));
  expect([button("Undo").disabled, button("Redo").disabled]).toEqual([false, true]);
  press("Undo");
  expect(session.getSong().tempo).toBe(100);
  expect([button("Undo").disabled, button("Redo").disabled]).toEqual([true, false]);
  press("Redo");
  expect(session.getSong().tempo).toBe(90);
});

describe("view", () => {
  const zoomDisabled = () => ["Zoom in", "Zoom out", "Whole song"].map((name) => button(name).disabled);

  test("the zoom buttons change the visible bars", () => {
    const session = setUp();
    press("Zoom in");
    expect(session.getState().range).toEqual({ from: 0, to: 4 });
    press("Zoom out");
    expect(session.getState().range).toEqual({ from: 0, to: 8 });
    press("Whole song");
    expect(session.getState().range).toEqual({ from: 0, to: 16 });
  });

  test("Zoom in is disabled at one bar, Zoom out and Whole song at the whole song", () => {
    const session = setUp();
    expect(zoomDisabled()).toEqual([false, false, false]);
    act(() => session.setRange({ from: 3, to: 4 }));
    expect(zoomDisabled()).toEqual([true, false, false]);
    act(() => session.setRange({ from: 0, to: 16 }));
    expect(zoomDisabled()).toEqual([false, true, true]);
  });

  test("Follow turns the following of the playback off and on", () => {
    const session = setUp();
    expect(isPressed("Follow")).toBe(true);
    press("Follow");
    expect(session.getState().follow).toBe(false);
    press("Follow");
    expect(session.getState().follow).toBe(true);
  });

  test("Other tracks shows and hides the other tracks", () => {
    const session = setUp();
    expect(button("Other tracks").getAttribute("aria-pressed")).toBe("false");
    press("Other tracks");
    expect(session.getState().showOthers).toBe(true);
    expect(isPressed("Other tracks")).toBe(true);
    press("Other tracks");
    expect(session.getState().showOthers).toBe(false);
  });

  test("the zoom buttons and Other tracks are disabled on the Instruments tab", () => {
    const session = setUp();
    expect(button("Other tracks").disabled).toBe(false);
    act(() => session.setTab("instruments"));
    expect([...zoomDisabled(), button("Other tracks").disabled]).toEqual([true, true, true, true]);
  });
});

describe("song settings", () => {
  test.each([
    ["Tempo", "tempo", "95", 95],
    ["Bars", "bars", "20", 20],
  ] as const)("%s shows the value of the song and changes it", (name, key, text, value) => {
    const session = setUp();
    expect(field(name).value).toBe(String(session.getSong()[key]));
    enter(name, text);
    expect(session.getSong()[key]).toBe(value);
    expect(field(name).value).toBe(text);
  });

  test.each([
    ["Tempo", "241", { type: "setTempo", tempo: 241 }],
    ["Bars", "257", { type: "setBars", bars: 257 }],
    ["Bars", "2.5", { type: "setBars", bars: 2.5 }],
  ] as const)("%s: the refused number %s gives the session's message", (name, text, command) => {
    const song = songWith();
    const session = setUp(song);
    const before = field(name).value;
    enter(name, text);
    expect(session.getState().message).toEqual({ text: refusalOf(song, command), isError: true });
    expect(session.getSong()).toBe(song);
    expect(field(name).value).toBe(before);
  });

  test("Beats in a bar offers 2, 3 and 4, shows the present number and sets it", () => {
    const session = setUp();
    expect(optionTexts("Beats in a bar")).toEqual(["2", "3", "4"]);
    expect(shownOption("Beats in a bar")).toBe("4");
    choose("Beats in a bar", "3");
    expect(session.getSong().beatsPerBar).toBe(3);
    expect(shownOption("Beats in a bar")).toBe("3");
  });

  test("Beats in a bar gives the session's message if the song has sections", () => {
    const song = songWith({
      type: "createSection",
      sectionId: "sec",
      placementId: "p1",
      trackIds: ["lead"],
      bar: 0,
      bars: 2,
    });
    const session = setUp(song);
    choose("Beats in a bar", "3");
    const text = refusalOf(song, { type: "setBeatsPerBar", beatsPerBar: 3 });
    expect(session.getState().message).toEqual({ text, isError: true });
    expect(shownOption("Beats in a bar")).toBe("4");
  });
});
