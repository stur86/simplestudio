// Tests of the status line with a real session: which text has priority, and the visible bars.
import { afterEach, describe, expect, test } from "bun:test";
import { act, cleanup, render, screen } from "@testing-library/react";
import { placeDrop } from "../../src/editor/sectionDrag.ts";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Song } from "../../src/song/model.ts";
import { createSongStore } from "../../src/song/store.ts";
import { StatusLine } from "../../src/studio/StatusLine.tsx";
import { trackWith } from "../song/build.ts";

const DRAW_HELP =
  "Draw: click or drag to add a note. Right click deletes one. Drag in the lane above a track to make a section.";
const SELECT_HELP = "Select: drag around notes to select them. Shift+click adds or removes one.";
const INSTRUMENTS_HELP = "Computer keys Z to M and Q to I play notes.";
const HINT = "Release to copy";

const openSessions: Session[] = [];

afterEach(() => {
  cleanup();
  for (const session of openSessions.splice(0)) session.dispose();
});

/** 16 bars with a section at bar 0 ("p1"), and one free note at bar 4. */
function sectionSong(): Song {
  const commands: SongCommand[] = [
    ...trackWith("lead", "kick"),
    {
      type: "addNotes",
      trackId: "lead",
      notes: [{ id: "a", pitch: 60, start: 4 * 96, length: 12, velocity: 0.5 }],
    },
    {
      type: "createSection",
      sectionId: "sec",
      placementId: "p1",
      trackIds: ["lead"],
      bar: 0,
      bars: 1,
    },
  ];
  return commands.reduce(applyCommand, createSong({ bars: 16 }));
}

/** Show the status line. `showHint` changes the hint. */
function setUp(hint: string | null = null) {
  const engine = createFakeEngine();
  const store = createSongStore(sectionSong());
  const player = createPlayer({ engine, store, every: () => () => {} });
  const session = createSession({ store, player, engine });
  openSessions.push(session);
  const view = render(<StatusLine session={session} hint={hint} />);
  const showHint = (next: string | null) =>
    view.rerender(<StatusLine session={session} hint={next} />);
  return { session, showHint };
}

function status(): { text: string | null; isError: boolean } {
  const element = screen.getByRole("status");
  return { text: element.textContent, isError: element.classList.contains("is-error") };
}

/** Make the session show an error, and give its text. */
function causeError(session: Session): string {
  act(() => void session.send({ type: "setTempo", tempo: 1000 }));
  return session.getState().message!.text;
}

describe("text", () => {
  test("the hint comes before a message, and is not an error", () => {
    const { session, showHint } = setUp(HINT);
    expect(status()).toEqual({ text: HINT, isError: false });
    const error = causeError(session);
    expect(status()).toEqual({ text: HINT, isError: false });
    showHint(null);
    expect(status()).toEqual({ text: error, isError: true });
  });

  test("a message that is not an error has no error class", () => {
    const { session } = setUp();
    act(() => session.drop(placeDrop(session.getSong(), "p1", 4, "link")));
    expect(status()).toEqual({ text: "Replaced 1 note", isError: false });
  });

  test("the help comes back when the message is gone", () => {
    const { session } = setUp();
    causeError(session);
    act(() => void session.send({ type: "setTempo", tempo: 100 }));
    expect(status()).toEqual({ text: DRAW_HELP, isError: false });
  });

  test("on the Song tab, gives the help for the present tool", () => {
    const { session } = setUp();
    expect(status().text).toBe(DRAW_HELP);
    act(() => session.setTool("select"));
    expect(status().text).toBe(SELECT_HELP);
  });

  test("on the Instruments tab, gives the help for the keys, after a message", () => {
    const { session } = setUp();
    act(() => session.setTab("instruments"));
    expect(status()).toEqual({ text: INSTRUMENTS_HELP, isError: false });
    const error = causeError(session);
    expect(status()).toEqual({ text: error, isError: true });
  });
});

describe("visible bars", () => {
  test("shows a range of bars or one bar, counted from 1", () => {
    const { session } = setUp();
    expect(screen.getByText("Bars 1 to 8")).toBeDefined();
    act(() => session.setRange({ from: 2, to: 3 }));
    expect(screen.getByText("Bar 3")).toBeDefined();
    act(() => session.setRange({ from: 2, to: 4 }));
    expect(screen.getByText("Bars 3 to 4")).toBeDefined();
  });

  test("stay visible with a hint", () => {
    setUp(HINT);
    expect(screen.getByText("Bars 1 to 8")).toBeDefined();
  });

  test("are not shown on the Instruments tab", () => {
    const { session } = setUp();
    act(() => session.setTab("instruments"));
    expect(screen.queryByText(/^Bars? \d/)).toBeNull();
  });
});
