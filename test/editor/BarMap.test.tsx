// Tests of the Song Map tab in the whole program: the selection of bars, the buttons and the menu.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { createSongStore } from "../../src/song/store.ts";
import { StudioApp } from "../../src/studio/StudioApp.tsx";
import { trackWith } from "../song/build.ts";
import { noSoundInput } from "../melody/sounds.ts";
import { createMemoryLibrary } from "../song/memoryLibrary.ts";
import { expectValidSong } from "../song/songRules.ts";

let session: Session;

/** 20 bars, with a section in bars 5 and 6. */
beforeEach(() => {
  const engine = createFakeEngine();
  const commands: SongCommand[] = [
    ...trackWith("lead", "kick"),
    { type: "createSection", sectionId: "s", placementId: "p", trackIds: ["lead"], bar: 4, bars: 2, name: "Verse" },
  ];
  const song = commands.reduce(applyCommand, createSong({ bars: 20 }));
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  session = createSession({ store, player, engine });
  render(
    <EngineProvider engine={engine}>
      <StudioApp
        {...{ session, player, newSong: createSong, library: createMemoryLibrary(), agentUrl: null, goHome: null }}
        soundInput={noSoundInput}
        renderAudio={async () => null}
        saveFile={() => {}}
      />
    </EngineProvider>,
  );
  fireEvent.click(screen.getByRole("tab", { name: "Song Map" }));
});

afterEach(() => {
  cleanup();
  session.dispose();
});

/** The Beats field of the toolbar also has options. */
const list = () => within(screen.getByRole("listbox", { name: "Bars" }));
const bar = (number: number) => list().getByRole("option", { name: `Bar ${number}` });
/** The numbers of the selected bars on the screen. The time of the bar comes after its number. */
const selected = () => list().queryAllByRole("option", { selected: true }).map(({ textContent }) => parseInt(textContent ?? ""));
const down = (number: number, init = {}) => fireEvent.pointerDown(bar(number), { button: 0, ...init });
const press = (name: string) => fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name }));
const key = (name: string, init = {}) => fireEvent.keyDown(screen.getByRole("listbox", { name: "Bars" }), { key: name, ...init });

test("shows all bars in rows of 8, with the names of the sections", () => {
  expect(list().getAllByRole("option")).toHaveLength(20);
  const rows = [...document.querySelectorAll(".ss-bar-map-row")];
  expect(rows.map((row) => within(row as HTMLElement).getAllByRole("option").length)).toEqual([8, 8, 4]);
  expect(screen.getAllByText("Verse")).toHaveLength(1);
});

test("a click selects one bar; a drag or Shift+click selects more, in both directions", () => {
  down(7);
  expect(selected()).toEqual([7]);
  fireEvent.pointerEnter(bar(10), { buttons: 1, pointerType: "mouse" });
  expect(selected()).toEqual([7, 8, 9, 10]);
  fireEvent.pointerEnter(bar(12), { buttons: 0, pointerType: "mouse" });
  expect(selected()).toEqual([7, 8, 9, 10]);
  down(5, { shiftKey: true });
  expect(selected()).toEqual([5, 6, 7]);
});

test("the arrows move the selection, Shift makes it longer and Escape clears it", () => {
  key("ArrowRight");
  expect(selected()).toEqual([1]);
  key("ArrowDown");
  key("ArrowRight", { shiftKey: true });
  expect(selected()).toEqual([9, 10]);
  key("ArrowLeft", { shiftKey: true });
  key("ArrowLeft", { shiftKey: true });
  expect(selected()).toEqual([8, 9]);
  key("End");
  expect(selected()).toEqual([20]);
  key("Escape");
  expect(selected()).toEqual([]);
});

test("the buttons insert, copy, paste, delete and move, and the selection goes with the bars", () => {
  const bars = () => session.getSong().bars;
  const section = () => session.getSong().placements.map((placement) => placement.bar);
  down(4);
  press("Move later");
  expect(selected()).toEqual([6]);
  expect(section()).toEqual([3]);
  press("Move earlier");
  expect(section()).toEqual([4]);
  press("Insert bar before");
  expect([bars(), selected(), section()]).toEqual([21, [4], [5]]);
  press("Insert bar after");
  expect([bars(), selected()]).toEqual([22, [5]]);
  press("Delete");
  expect([bars(), selected()]).toEqual([21, []]);

  down(6);
  down(7, { shiftKey: true });
  press("Copy");
  press("Paste after");
  expect([bars(), selected(), section()]).toEqual([23, [8, 9], [5, 7]]);
  down(12);
  press("Paste");
  expect([bars(), selected(), section()]).toEqual([23, [12, 13], [5, 7, 11]]);
  press("Undo");
  press("Undo");
  expect([bars(), section()]).toEqual([21, [5]]);
  expectValidSong(session.getSong());
});

test("a cut through a section is told to the user", () => {
  down(5);
  press("Insert bar after");
  expect(session.getSong().placements).toEqual([]);
  expect(screen.getByRole("status").textContent).toContain("cut through a section");
  press("Undo");
  down(5);
  down(6, { shiftKey: true });
  press("Delete");
  expect(screen.getByRole("status").textContent).not.toContain("cut through");
});

test("a right click selects the bar and opens the menu, but keeps a selection around it", () => {
  fireEvent.contextMenu(bar(3));
  expect(selected()).toEqual([3]);
  fireEvent.click(within(screen.getByRole("menu", { name: "Bars" })).getByRole("menuitem", { name: "Insert bar after" }));
  expect(session.getSong().bars).toBe(21);
  down(2);
  down(6, { shiftKey: true });
  fireEvent.contextMenu(bar(4));
  expect(selected()).toEqual([2, 3, 4, 5, 6]);
});

test("another song has no copied bars", () => {
  down(1);
  press("Copy");
  act(() => session.replaceSong(createSong()));
  act(() => session.setTab("map"));
  expect(within(screen.getByRole("toolbar")).getByRole<HTMLButtonElement>("button", { name: "Paste after" }).disabled).toBe(true);
});

test("each bar shows the time at which it starts, and follows the tempo", () => {
  act(() => void session.send([{ type: "setTempo", tempo: 120 }, { type: "setBars", bars: 40 }]));
  expect(bar(1).textContent).toBe("1 0:00");
  expect(bar(2).textContent).toBe("2 0:02");
  expect(bar(33).textContent).toBe("33 1:04");
  act(() => void session.send({ type: "setTempo", tempo: 60 }));
  expect(bar(2).textContent).toBe("2 0:04");
});
