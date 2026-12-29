// Tests the melody guesser in the studio, with made recordings.
import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import type { Sound } from "../../src/melody/pitchTrack.ts";
import type { SoundInput } from "../../src/melody/soundInput.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong } from "../../src/song/commands.ts";
import { createSongStore } from "../../src/song/store.ts";
import { StudioApp } from "../../src/studio/StudioApp.tsx";
import { noSoundInput, sing } from "../melody/sounds.ts";
import { trackWith } from "../song/build.ts";
import { createMemoryLibrary } from "../song/memoryLibrary.ts";

let session: Session;
let engine: ReturnType<typeof createFakeEngine>;

setDefaultTimeout(20_000);

afterEach(() => {
  cleanup();
  session.dispose();
});

/** Quarter notes at 120 beats per minute: C D E C. */
const TUNE = sing([[60, 0.5], [62, 0.5], [64, 0.5], [60, 0.5]]);

/** An input with a microphone, which gives a sound for each file. */
function inputWith(sound: Sound) {
  const calls: string[] = [];
  const input: SoundInput = {
    canRecord: true,
    record: async () => {
      calls.push("record");
      return {
        stop: async () => (calls.push("stop"), new Blob(["x"])),
        cancel: () => void calls.push("cancel"),
      };
    },
    read: async () => sound,
  };
  return { input, calls };
}

/** Open the guesser in a song of one bar with the empty track "lead". */
function setUp(soundInput: SoundInput): void {
  const song = trackWith("lead", "electric-piano").reduce(applyCommand, createSong({ bars: 1, tempo: 120 }));
  engine = createFakeEngine();
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  session = createSession({ store, player, engine, newId: () => `new${++count}` });
  render(
    <EngineProvider engine={engine}>
      <StudioApp
        session={session}
        player={player}
        newSong={createSong}
        library={createMemoryLibrary()}
        renderAudio={async () => null}
        saveFile={() => {}}
        soundInput={soundInput}
        agentUrl={null}
        goHome={null}
      />
    </EngineProvider>,
  );
  toggle();
}
function toggle(): void {
  fireEvent.click(screen.getByRole("menuitem", { name: "Tools" }));
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Melody guesser" }));
}
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const chooseFile = () =>
  fireEvent.change(screen.getByLabelText("Audio file"), { target: { files: [new File(["x"], "tune.wav")] } });
/** The roll of the guesser, not that of the song. */
const roll = () => document.querySelector<HTMLElement>(".ss-melody-music .ss-roll")!;
const drawn = () => roll()?.querySelectorAll(".ss-note") ?? [];
/** Finding the notes is real work, and some computers are slow. */
const SLOW = { timeout: 15_000 };
const result = (count: number) => waitFor(() => expect(drawn()).toHaveLength(count), SLOW);
const inGuesser = (name: string) =>
  within(screen.getByRole("dialog", { name: "Melody guesser" })).getByRole<HTMLButtonElement>("button", { name });
const notes = () => session.getSong().tracks[0]!.notes.map(({ pitch, start, length }) => [pitch, start, length]);

test("a file becomes notes on the track from the start marker on, in one undo step", async () => {
  setUp(inputWith(TUNE).input);
  chooseFile();
  await result(4);
  expect(notes()).toEqual([]);
  act(() => session.setStart(24));
  fireEvent.click(button("Add to track"));
  expect(notes()).toEqual([[60, 24, 24], [62, 48, 24], [64, 72, 24], [60, 96, 24]]);
  // The song was too short.
  expect(session.getSong().bars).toBe(2);
  expect(session.getState().notes).toHaveLength(4);
  act(() => session.undo());
  expect(notes()).toEqual([]);
  expect(session.getSong().bars).toBe(1);
});

test("the microphone records until Stop", async () => {
  const { input, calls } = inputWith(TUNE);
  setUp(input);
  fireEvent.click(button("Record"));
  fireEvent.click(await screen.findByRole("button", { name: /^Stop \(/ }));
  await result(4);
  expect(calls).toEqual(["record", "stop"]);
});

test("the microphone goes off when the window closes", async () => {
  const { input, calls } = inputWith(TUNE);
  setUp(input);
  fireEvent.click(button("Record"));
  await screen.findByRole("button", { name: /^Stop \(/ });
  toggle();
  expect(calls).toEqual(["record", "cancel"]);
});

test("the microphone goes off if the window closes while the browser asks", async () => {
  const { input, calls } = inputWith(TUNE);
  setUp(input);
  fireEvent.click(button("Record"));
  toggle();
  await waitFor(() => expect(calls).toEqual(["record", "cancel"]));
});

test("each correction can be off", async () => {
  // The second note is a wrong part of the first one.
  setUp(inputWith(sing([[60, 0.25], [61, 0.25], [64, 0.5], [67, 0.5], [71, 0.5], [60, 0.5]])).input);
  chooseFile();
  await result(5);
  fireEvent.click(screen.getByRole("checkbox", { name: "Simplify" }));
  await result(6);
  fireEvent.change(screen.getByRole("combobox", { name: "Snap to scale" }), { target: { value: "none" } });
  fireEvent.click(button("Add to track"));
  expect(notes()[1]).toEqual([61, 12, 12]);
});

test("the tempo of the recording changes the lengths", async () => {
  setUp(inputWith(TUNE).input);
  chooseFile();
  await result(4);
  const field = screen.getByRole("spinbutton", { name: "Tempo of the recording" });
  fireEvent.change(field, { target: { value: "60" } });
  fireEvent.blur(field);
  fireEvent.click(button("Add to track"));
  expect(notes()[1]).toEqual([62, 12, 12]);
});

test("the user can hear the melody", async () => {
  setUp(inputWith(TUNE).input);
  chooseFile();
  await result(4);
  fireEvent.click(button("Play melody"));
  expect(engine.notes[0]!.note.pitch).toBe(60);
  fireEvent.click(button("Stop melody"));
});

test("a correction goes into the song, and the keys do not change the song behind", async () => {
  setUp(inputWith(TUNE).input);
  act(() => void session.send({ type: "setTitle", title: "Kept" }));
  chooseFile();
  await result(4);
  fireEvent.keyDown(roll(), { key: "a", ctrlKey: true });
  fireEvent.keyDown(roll(), { key: "ArrowUp" });
  fireEvent.click(button("Add to track"));
  expect(notes().map(([pitch]) => pitch)).toEqual([61, 63, 65, 61]);
  act(() => session.undo());
  fireEvent.keyDown(roll(), { key: "Delete" });
  expect(drawn()).toHaveLength(0);
  expect(button("Add to track").disabled).toBe(true);
  // More than there is to undo here.
  for (let count = 0; count < 5; count++) fireEvent.keyDown(roll(), { key: "z", ctrlKey: true });
  expect(drawn()).toHaveLength(4);
  expect(session.getSong().title).toBe("Kept");
});

test("a setting makes the notes again, and Undo gives the corrections back", async () => {
  setUp(inputWith(TUNE).input);
  chooseFile();
  await result(4);
  fireEvent.keyDown(roll(), { key: "a", ctrlKey: true });
  fireEvent.keyDown(roll(), { key: "Delete" });
  // This has no effect on these notes, so the correction stays.
  fireEvent.click(screen.getByRole("checkbox", { name: "Simplify" }));
  expect(drawn()).toHaveLength(0);
  fireEvent.change(screen.getByRole("combobox", { name: "Snap to durations" }), { target: { value: "1/4" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Snap to scale" }), { target: { value: "none" } });
  expect(drawn()).toHaveLength(4);
  fireEvent.click(inGuesser("Undo"));
  expect(drawn()).toHaveLength(0);
});

test("a long recording can be zoomed", async () => {
  setUp(inputWith(sing(Array.from({ length: 32 }, (_, index) => [60 + (index % 2) * 2, 0.5] as const))).input);
  chooseFile();
  // 4 of 9 bars are visible at first.
  await result(16);
  fireEvent.click(inGuesser("Zoom in"));
  expect(drawn()).toHaveLength(8);
  fireEvent.click(inGuesser("Full view"));
  expect(drawn()).toHaveLength(32);
  expect(inGuesser("Full view").disabled).toBe(true);
});

test("without a microphone, only files work, and a bad file gives an error", async () => {
  setUp(noSoundInput);
  expect(button("Record").disabled).toBe(true);
  const { error } = console;
  console.error = () => {};
  try {
    chooseFile();
    await screen.findByText(/cannot read this file/);
  } finally {
    console.error = error;
  }
});

test("a recording without notes tells so", async () => {
  setUp(inputWith({ samples: new Float32Array(16000), sampleRate: 16000 }).input);
  chooseFile();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("No clear notes"), SLOW);
});

test("the roll starts at the visible notes, not at the middle of all notes", async () => {
  const low = Array.from({ length: 16 }, () => [48, 0.5] as const);
  const high = Array.from({ length: 16 }, () => [84, 0.5] as const);
  setUp(inputWith(sing([...low, ...high])).input);
  chooseFile();
  await waitFor(() => expect(drawn().length).toBeGreaterThan(0), SLOW);
  const row = parseFloat(roll().style.getPropertyValue("--ss-row-height"));
  const rows = parseFloat(roll().style.getPropertyValue("--ss-rows"));
  // The page of the tests has no heights, so the top of the view is the middle of the notes.
  expect(roll().scrollTop / row).toBeGreaterThan(rows / 2 + 6);
});
