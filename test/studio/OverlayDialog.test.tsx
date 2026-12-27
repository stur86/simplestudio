// Tests of the table of overlays, with a real session.
import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { createSongStore } from "../../src/song/store.ts";
import { OverlayDialog } from "../../src/studio/OverlayDialog.tsx";
import { trackWith } from "../song/build.ts";

const sessions: Session[] = [];

afterEach(() => {
  cleanup();
  for (const session of sessions.splice(0)) session.dispose();
});

const CHORDS: SongCommand = { type: "addChordTrack", trackId: "ch", instrumentId: "a" };
/** Two note tracks and a chord track. */
const THREE = [...trackWith("a", "kick"), ...trackWith("b", "snare"), CHORDS];

function setUp(commands: SongCommand[] = THREE) {
  const engine = createFakeEngine();
  const store = createSongStore(commands.reduce(applyCommand, createSong()));
  const player = createPlayer({ engine, store, every: () => () => {} });
  const session = createSession({ store, player, engine });
  sessions.push(session);
  render(<OverlayDialog session={session} onClose={mock(() => {})} />);
  /** The overlays of the tracks "a" and "b". */
  const overlays = () =>
    ["a", "b"].map((trackId) => session.getSong().tracks.find(({ id }) => id === trackId)?.overlays ?? []);
  return { session, overlays };
}

const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const pressed = (name: RegExp) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

test("the headers tell what the rows and the columns are", () => {
  setUp();
  const columns = screen.getAllByRole("columnheader").map(({ textContent }) => textContent);
  expect(columns.slice(0, 3)).toEqual(["Shown behind →", "Edited track ↓", "1. Kick"]);
  expect(columns).toHaveLength(5);
  expect(screen.getAllByRole("rowheader").map(({ textContent }) => textContent)).toEqual(["1. Kick", "2. Snare"]);
});

test("a cell shows one track behind another, and hides it again", () => {
  const { overlays } = setUp();
  const cell = screen.getByRole<HTMLInputElement>("checkbox", { name: "Show 2. Snare behind 1. Kick" });
  fireEvent.click(cell);
  expect(overlays()).toEqual([["b"], []]);
  expect(cell.checked).toBe(true);
  fireEvent.click(cell);
  expect(overlays()).toEqual([[], []]);
  expect(screen.getAllByRole("checkbox")).toHaveLength(4);
});

test("the name of a row sets all of the row, and then none", () => {
  const { session, overlays } = setUp();
  const name = /^Show all tracks behind 1\. Kick$/;
  expect(pressed(name)).toBe("false");
  act(() => void session.send({ type: "setOverlays", trackId: "a", overlayIds: ["ch"] }));
  expect(pressed(name)).toBe("mixed");
  click(name);
  expect(overlays()).toEqual([["b", "ch"], []]);
  expect(pressed(name)).toBe("true");
  click(name);
  expect(overlays()).toEqual([[], []]);
});

test("the name of a column sets all of the column in one undo step, and keeps the others", () => {
  const { session, overlays } = setUp();
  act(() => void session.send({ type: "setOverlays", trackId: "a", overlayIds: ["b"] }));
  const name = /^Show 3\. .* behind all tracks$/;
  click(name);
  expect(overlays()).toEqual([["b", "ch"], ["ch"]]);
  act(() => session.undo());
  expect(overlays()).toEqual([["b"], []]);
  act(() => session.redo());
  click(name);
  expect(overlays()).toEqual([["b"], []]);
});

test("the column of the only note track has no switch, because it has no cells", () => {
  setUp([...trackWith("a", "kick"), CHORDS]);
  expect(screen.queryByRole("button", { name: /^Show 1\. .* behind all tracks$/ })).toBeNull();
  expect(screen.getAllByRole("checkbox")).toHaveLength(1);
});

test("without two tracks that fit, a text tells what to add", () => {
  setUp(trackWith("a", "kick"));
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.getByText(/^Add a note track/)).toBeDefined();
});
