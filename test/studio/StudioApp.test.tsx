// Tests the whole program with a real session: tabs, keys, files and the flows through dialogs.
import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createInstrument } from "../../src/instruments/instrument.ts";
import type { Instrument } from "../../src/instruments/model.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { parseSong, serialiseSong } from "../../src/song/file.ts";
import { SongError, type Song } from "../../src/song/model.ts";
import { createSongStore } from "../../src/song/store.ts";
import { AgentDialog } from "../../src/studio/AgentDialog.tsx";
import type { AudioFiles, RenderAudio } from "../../src/studio/ExportDialog.tsx";
import { createExampleSong } from "../../src/studio/exampleSong.ts";
import type { DocumentFile, DocumentFiles } from "../../src/studio/documentFiles.ts";
import { StudioApp } from "../../src/studio/StudioApp.tsx";
import { trackWith } from "../song/build.ts";
import { noSoundInput } from "../melody/sounds.ts";
import { createMemoryLibrary } from "../song/memoryLibrary.ts";
import { expectValidSong } from "../song/songRules.ts";

const DRAW_HELP = /^Draw: click or drag/;
const NOT_OPENED = "This file was not opened";
const REPLACE_QUESTION = 'This replaces "Demo". Changes that you did not save are lost.';

const openSessions: Session[] = [];
const originalConfirm = window.confirm;
let confirmMock = mock((_text?: string) => true);

/** Set the answer of the user to the next questions. */
function answer(isYes: boolean): void {
  confirmMock = mock((_text?: string) => isYes);
  window.confirm = confirmMock;
}

beforeEach(() => answer(true));

afterEach(() => {
  cleanup();
  window.confirm = originalConfirm;
  for (const session of openSessions.splice(0)) session.dispose();
});

/** A song from commands, with the title "Demo". */
function songOf(...commands: SongCommand[]): Song {
  return commands.reduce(applyCommand, createSong({ title: "Demo" }));
}

/** The command that adds an instrument without a track. */
function instrument(id: string, presetId: string, name?: string): SongCommand {
  const made = createInstrument(id, presetId);
  return { type: "addInstrument", instrument: name === undefined ? made : { ...made, name } };
}

/** Two tracks, "lead" with the instrument "Kick" and "back" with "Snare". */
const TWO_TRACKS = songOf(...trackWith("lead", "kick"), ...trackWith("back", "snare"));
const NO_TRACKS = songOf(instrument("i1", "kick"), instrument("i2", "snare"));
const EMPTY = songOf();
const WITH_SECTION = applyCommand(TWO_TRACKS, {
  type: "createSection",
  sectionId: "sec",
  placementId: "p1",
  trackIds: ["lead"],
  bar: 0,
  bars: 2,
  name: "Verse",
});
const OTHER_SONG = applyCommand(createSong({ title: "Other", tempo: 90 }), instrument("o", "tom"));

const AGENT_URL = "http://localhost:3000/mcp";

/** Show the program for a song. */
function setUp(song: Song = TWO_TRACKS, hasHome = true, agentUrl: string | null = AGENT_URL, saved: Record<string, Song> = {}, recovery?: { song: Song; name: string | null }, files?: DocumentFiles) {
  const library = createMemoryLibrary(new Map(Object.entries(saved)));
  const engine = createFakeEngine();
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  let count = 0;
  const session = createSession({ store, player, engine, newId: () => `new${++count}` });
  openSessions.push(session);
  const newSong = mock(() => OTHER_SONG);
  const saveFile = mock((_fileName: string, _content: string | Blob) => {});
  const renderAudio = mock(async (..._args: Parameters<RenderAudio>): Promise<AudioFiles | null> => ({ main: new Blob(["wav"]) }));
  const goHome = mock(() => {});
  const { unmount } = render(
    <EngineProvider engine={engine}>
      <StudioApp themeStorage={localStorage} {...{ recovery, session, player, newSong, library: files ?? library, saveFile, renderAudio, soundInput: noSoundInput, agentUrl, goHome: hasHome ? goHome : null }} />
    </EngineProvider>,
  );
  return { session, library, saveFile, renderAudio, goHome, unmount };
}

/** Choose an item of the menu bar. */
function chooseMenu(menu: string, item: string): void {
  const bar = screen.getByRole("menubar");
  fireEvent.click(within(bar).getByRole("menuitem", { name: menu }));
  chooseItem(menu, item);
}

/** Choose an item of the open menu with this name. */
function chooseItem(menu: string, item: string): void {
  fireEvent.click(within(screen.getByRole("menu", { name: menu })).getByRole("menuitem", { name: item }));
}

/** The texts of the open menu, with "-" for a separator. */
function menuTexts(name: string): (string | null)[] {
  const items = screen
    .getByRole("menu", { name })
    .querySelectorAll('[role="menuitem"], [role="separator"]');
  return [...items].map((item) => (item.getAttribute("role") === "separator" ? "-" : item.textContent));
}

function dialog(name: string): HTMLDialogElement {
  return screen.getByRole<HTMLDialogElement>("dialog", { name });
}

function dialogButton(title: string, name: string): HTMLButtonElement {
  return within(dialog(title)).getByRole<HTMLButtonElement>("button", { name });
}

function expectNoDialog(): void {
  expect(screen.queryAllByRole("dialog")).toEqual([]);
}

function openTab(name: string): void {
  fireEvent.click(screen.getByRole("tab", { name }));
}

/** Find a sound in the open sound dialog and use it. */
function useSound(title: string, presetName: string): void {
  const search = within(dialog(title)).getByRole("searchbox");
  fireEvent.change(search, { target: { value: presetName } });
  fireEvent.click(dialogButton(title, presetName));
  fireEvent.click(dialogButton(title, "Use this sound"));
}

/** Give a file to one of the hidden file fields. */
function giveFile(label: string, text: string): void {
  fireEvent.change(screen.getByLabelText(label), { target: { files: [new File([text], "x.json")] } });
}

/** Let the reading of a file and all that follows it finish. */
async function settle(): Promise<void> {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
}

/** Press a key as the browser does. Returns true if the program prevented the default. */
function pressKey(key: string, options: KeyboardEventInit = {}, target: Element = document.body): boolean {
  return !fireEvent.keyDown(target, { key, ...options });
}

/** Press Enter in a text field. A browser then also submits the form of the field. */
function pressEnter(field: HTMLInputElement): void {
  const { form } = field;
  if (pressKey("Enter", {}, field) || !form?.isConnected) return;
  const submit = form.querySelector<HTMLButtonElement>('button:not([type="button"])');
  if (!submit?.disabled) fireEvent.submit(form);
}

function names(session: Session): string[] {
  return session.getSong().instruments.map(({ name }) => name);
}

/** Check that one undo gives the song from before, and that no more steps are there. */
function expectOneUndoStep(session: Session, before: Song): void {
  expectValidSong(session.getSong());
  act(() => session.undo());
  expect(session.getSong()).toEqual(before);
  expect(session.getState().canUndo).toBe(false);
}

/** The message that a user gets for a text that is not a song. */
function parseMessage(text: string): string {
  try {
    parseSong(text);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("The text is a song.");
}

describe("the parts of the window", () => {
  test("the Song tab has the menus, the toolbar, the tracks and the status line", () => {
    setUp();
    const menus = within(screen.getByRole("menubar")).getAllByRole("menuitem");
    expect(menus.map((menu) => menu.textContent)).toEqual([
      "File", "Edit", "View", "Track", "Section", "Bars", "Play", "Tools", "AI", "Help",
    ]);
    expect(screen.getByRole("toolbar", { name: "Tools" })).toBeDefined();
    expect(document.querySelectorAll("[data-track-row]")).toHaveLength(2);
    expect(screen.queryByRole("list", { name: "Instruments" })).toBeNull();
    expect(screen.getByRole("status").textContent).toMatch(DRAW_HELP);
  });

  test("the tabs show which view is open, and change it", () => {
    const { session } = setUp();
    const tabs = within(screen.getByRole("tablist", { name: "Views" })).getAllByRole("tab");
    const selected = () => tabs.map((tab) => tab.getAttribute("aria-selected"));
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Instruments", "Song", "Song Map"]);
    expect(selected()).toEqual(["false", "true", "false"]);

    openTab("Instruments");
    expect(session.getState().tab).toBe("instruments");
    expect(selected()).toEqual(["true", "false", "false"]);
    expect(screen.getByRole("list", { name: "Instruments" })).toBeDefined();
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(document.querySelector("[data-track-row]")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Computer keys Z to M and Q to I play notes.");

    openTab("Song");
    expect(selected()).toEqual(["false", "true", "false"]);
    expect(screen.getByRole("toolbar")).toBeDefined();
  });

  test("the Title field shows and changes the title", () => {
    const { session } = setUp();
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
    expect(field.value).toBe("Demo");
    fireEvent.change(field, { target: { value: "My tune" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(session.getSong().title).toBe("My tune");
    expect(field.value).toBe("My tune");
  });

  test("the status line shows the hint of the Song tab during the drag of a section", () => {
    setUp(WITH_SECTION);
    fireEvent.pointerDown(document.querySelector('[data-placement-id="p1"]')!, {
      pointerId: 1, button: 0, clientX: 0, clientY: 0,
    });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 20, clientY: 0 });
    expect(screen.getByRole("status").textContent).toBe(
      "Ctrl: independent copy. Shift: linked copy. Escape: cancel.",
    );
    pressKey("Escape");
    expect(screen.getByRole("status").textContent).toMatch(DRAW_HELP);
  });
});

describe("keys", () => {
  test("a shortcut runs its action, and its default is prevented", () => {
    const { session } = setUp();
    expect(pressKey(" ")).toBe(true);
    expect(session.getState().isPlaying).toBe(true);
    expect(pressKey(" ")).toBe(true);
    expect(session.getState().isPlaying).toBe(false);
  });

  test("a key without an action keeps its default", () => {
    setUp();
    expect(pressKey("F9")).toBe(false);
  });

  test("the keys follow the present state", () => {
    const { session } = setUp();
    expect(pressKey("z", { ctrlKey: true })).toBe(false);
    act(() => void session.send({ type: "setTempo", tempo: 80 }));
    expect(pressKey("z", { ctrlKey: true })).toBe(true);
    expect(session.getSong().tempo).toBe(TWO_TRACKS.tempo);
    expect(pressKey("z", { ctrlKey: true })).toBe(false);
  });

  test("a held Space is prevented but does nothing", () => {
    const { session } = setUp();
    pressKey(" ");
    expect(pressKey(" ", { repeat: true })).toBe(true);
    expect(session.getState().isPlaying).toBe(true);
  });

  test("an event that is already prevented does nothing", () => {
    const { session } = setUp();
    const prevent = (event: Event) => event.preventDefault();
    document.body.addEventListener("keydown", prevent);
    try {
      pressKey(" ");
    } finally {
      document.body.removeEventListener("keydown", prevent);
    }
    expect(session.getState().isPlaying).toBe(false);
  });

  test("Space in the Title field is text", () => {
    const { session } = setUp();
    expect(pressKey(" ", {}, screen.getByRole("textbox", { name: "Title" }))).toBe(false);
    expect(session.getState().isPlaying).toBe(false);
  });

  test("the keys stop when the program goes away", () => {
    const { session, unmount } = setUp();
    unmount();
    expect(pressKey(" ")).toBe(false);
    expect(session.getState().isPlaying).toBe(false);
  });
});

describe("New song", () => {
  test("asks if the song has a track, and then replaces it", () => {
    const { session } = setUp();
    chooseMenu("File", "New song");
    expect(confirmMock.mock.calls).toEqual([[REPLACE_QUESTION]]);
    expect(session.getSong()).toEqual(OTHER_SONG);
  });

  test("changes nothing if the user says no", () => {
    answer(false);
    const { session } = setUp();
    chooseMenu("File", "New song");
    expect(confirmMock).toHaveBeenCalledTimes(1);
    expect(session.getSong()).toBe(TWO_TRACKS);
  });

  test("does not ask if the song has no track", () => {
    const { session } = setUp(NO_TRACKS);
    chooseMenu("File", "New song");
    expect(confirmMock).not.toHaveBeenCalled();
    expect(session.getSong()).toEqual(OTHER_SONG);
  });
});

describe("Open file", () => {
  test.each([
    ["Open file...", "Song file"],
    ["Import instruments...", "File with instruments"],
  ])("%s opens the file field %s, also again after a file", async (item, label) => {
    setUp(NO_TRACKS);
    const field = screen.getByLabelText<HTMLInputElement>(label);
    expect(field.type).toBe("file");
    const onClick = mock(() => {});
    field.addEventListener("click", onClick);
    chooseMenu("File", item);
    expect(onClick).toHaveBeenCalledTimes(1);

    // A browser reports no change if the field still has the same file.
    let value = "C:\\fakepath\\x.json";
    Object.defineProperty(field, "value", {
      configurable: true,
      get: () => value,
      set: (next: string) => void (value = next),
    });
    giveFile(label, "not a song");
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close" }));
    chooseMenu("File", item);
    expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe("");
  });

  test("the file field takes .json files", () => {
    setUp();
    expect(screen.getByLabelText<HTMLInputElement>("Song file").accept).toContain(".json");
  });

  test("a file replaces the song after a question", async () => {
    const { session } = setUp();
    giveFile("Song file", serialiseSong(OTHER_SONG));
    await waitFor(() => expect(session.getSong()).toEqual(OTHER_SONG));
    expect(confirmMock.mock.calls).toEqual([[REPLACE_QUESTION]]);
    expectNoDialog();
  });

  test("a file changes nothing if the user says no", async () => {
    answer(false);
    const { session } = setUp();
    giveFile("Song file", serialiseSong(OTHER_SONG));
    await waitFor(() => expect(confirmMock).toHaveBeenCalledTimes(1));
    await settle();
    expect(session.getSong()).toBe(TWO_TRACKS);
  });

  test("a file replaces a song without tracks without a question", async () => {
    const { session } = setUp(NO_TRACKS);
    giveFile("Song file", serialiseSong(OTHER_SONG));
    await waitFor(() => expect(session.getSong()).toEqual(OTHER_SONG));
    expect(confirmMock).not.toHaveBeenCalled();
  });

  test.each(["Song file", "File with instruments"])(
    "%s: a file that is not a song gives a dialog with the reason",
    async (label) => {
      const { session } = setUp();
      const text = JSON.stringify({ ...TWO_TRACKS, tempo: -1 });
      giveFile(label, text);
      const shown = await screen.findByRole("dialog", { name: NOT_OPENED });
      expect(shown.textContent).toContain(parseMessage(text));
      expect(session.getSong()).toBe(TWO_TRACKS);
      fireEvent.click(dialogButton(NOT_OPENED, "Close"));
      expectNoDialog();
    },
  );
});

describe("Download file", () => {
  test.each([
    ["My song_1-b", "My song_1-b.json"],
    ['A/B: "C"?.', "AB C.json"],
    ["Été", "Été.json"],
    ["?!", "song.json"],
    ["", "song.json"],
  ])("the title %p gives the file %p with the song", (title, fileName) => {
    const song = applyCommand(TWO_TRACKS, { type: "setTitle", title });
    const { saveFile } = setUp(song);
    chooseMenu("File", "Download file");
    expect(saveFile.mock.calls).toEqual([[fileName, serialiseSong(song)]]);
  });
});

describe("saved songs", () => {
  const SAVE = "Save song";
  const OPEN = "Open song";
  const nameField = () => within(dialog(SAVE)).getByRole<HTMLInputElement>("textbox", { name: "Name" });
  const status = () => document.querySelector(".ss-status-text")!.textContent;
  const retitle = (session: Session, title: string) => act(() => void session.send({ type: "setTitle", title }));

  /** Choose an item, and wait for the answer of the library. */
  async function chooseFile(item: string): Promise<void> {
    chooseMenu("File", item);
    await settle();
  }

  /** Press a button of a dialog, and wait for the answer of the library. */
  async function press(title: string, name: string): Promise<void> {
    fireEvent.click(dialogButton(title, name));
    await settle();
  }

  test("the first save asks for a name, and the next one does not", async () => {
    const { session, library } = setUp();
    pressKey("s", { ctrlKey: true });
    await settle();
    expect(nameField().value).toBe("Demo");
    fireEvent.change(nameField(), { target: { value: " My song " } });
    pressEnter(nameField());
    await settle();
    expectNoDialog();
    expect([...library.songs]).toEqual([["My song", TWO_TRACKS]]);
    expect(status()).toBe('Saved as "My song".');

    retitle(session, "Changed");
    pressKey("s", { ctrlKey: true });
    await settle();
    expectNoDialog();
    expect([...library.songs]).toEqual([["My song", session.getSong()]]);
  });

  test("a save includes the title that the user types now", async () => {
    const { session, library } = setUp();
    act(() => session.setSavedName("A"));
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "Title" });
    act(() => field.focus());
    fireEvent.change(field, { target: { value: "Typed" } });
    pressKey("s", { ctrlKey: true }, field);
    await settle();
    expect(library.songs.get("A")!.title).toBe("Typed");
  });

  test("Save as... makes a second song, and the next save goes there", async () => {
    const { session, library } = setUp();
    act(() => session.setSavedName("A"));
    await chooseFile("Save as...");
    expect(nameField().value).toBe("A");
    fireEvent.change(nameField(), { target: { value: "B" } });
    await press(SAVE, "Save");
    retitle(session, "Changed");
    await chooseFile("Save");
    expect([...library.songs]).toEqual([["B", session.getSong()]]);
  });

  test("the name of another saved song needs the button Replace, not Enter", async () => {
    const { library } = setUp(TWO_TRACKS, true, null, { Demo: OTHER_SONG });
    await chooseFile("Save");
    pressEnter(nameField());
    await settle();
    expect(library.songs.get("Demo")).toBe(OTHER_SONG);
    expect(dialog(SAVE).textContent).toContain("There is a saved song with this name.");
    await press(SAVE, "Replace");
    expect(library.songs.get("Demo")).toBe(TWO_TRACKS);
  });

  test("Open... opens a song after a question, and Save then writes that song", async () => {
    const { session, library } = setUp(TWO_TRACKS, true, null, { A: EMPTY, B: OTHER_SONG });
    await chooseFile("Open...");
    await press(OPEN, "Open B");
    expect(confirmMock.mock.calls).toEqual([[REPLACE_QUESTION]]);
    expect(session.getSong()).toBe(OTHER_SONG);
    expectNoDialog();
    retitle(session, "Changed");
    await chooseFile("Save");
    expect(library.songs.get("B")).toBe(session.getSong());
    expect(library.songs.get("A")).toBe(EMPTY);
  });

  test("Open... changes nothing if the user says no", async () => {
    answer(false);
    const { session } = setUp(TWO_TRACKS, true, null, { B: OTHER_SONG });
    await chooseFile("Open...");
    await press(OPEN, "Open B");
    expect(session.getSong()).toBe(TWO_TRACKS);
    expect(session.getState().savedName).toBeNull();
    expect(dialog(OPEN)).toBeDefined();
  });

  test("there is a question only if the song changed after the save", async () => {
    const { session } = setUp(TWO_TRACKS, true, null, { B: TWO_TRACKS });
    act(() => session.setSavedName("A"));
    await chooseFile("Save");
    await chooseFile("Open...");
    await press(OPEN, "Open B");
    expect(session.getState().savedName).toBe("B");
    expect(confirmMock).not.toHaveBeenCalled();
    retitle(session, "Changed");
    chooseMenu("File", "New song");
    expect(confirmMock).toHaveBeenCalledTimes(1);
  });

  test("there is a question if an agent deleted the saved copy", async () => {
    const { session, library } = setUp(TWO_TRACKS, true, null, { A: TWO_TRACKS });
    act(() => session.setSavedName("A"));
    await chooseFile("Save");
    await library.remove("A");
    act(() => session.setSavedName(null));
    chooseMenu("File", "New song");
    expect(confirmMock).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["New song", () => chooseMenu("File", "New song")],
    ["a song from a file", () => giveFile("Song file", serialiseSong(OTHER_SONG))],
  ])("after %s, Save asks for a name and does not write over the song before", async (_name, replace) => {
    const { session, library } = setUp(TWO_TRACKS, true, null, { A: TWO_TRACKS });
    act(() => session.setSavedName("A"));
    replace();
    await settle();
    expect(session.getSong()).toEqual(OTHER_SONG);
    await chooseFile("Save");
    expect(dialog(SAVE)).toBeDefined();
    expect(library.songs.get("A")).toBe(TWO_TRACKS);
  });

  test("Delete removes a song after a question, and the open song then has no name", async () => {
    const { session, library } = setUp(TWO_TRACKS, true, null, { A: TWO_TRACKS, B: OTHER_SONG });
    act(() => session.setSavedName("A"));
    await chooseFile("Open...");
    answer(false);
    await press(OPEN, "Delete A");
    expect(library.songs.size).toBe(2);
    answer(true);
    await press(OPEN, "Delete A");
    expect([...library.songs.keys()]).toEqual(["B"]);
    expect(within(dialog(OPEN)).getAllByRole("listitem")).toHaveLength(1);
    expect(session.getState().savedName).toBeNull();
    expect(session.getSong()).toBe(TWO_TRACKS);
    await press(OPEN, "Delete B");
    expect(dialog(OPEN).textContent).toContain("There are no saved songs.");
  });

  test("a failure gives a dialog with the reason, and the song keeps no name", async () => {
    const { session, library } = setUp();
    library.save = async () => {
      throw new SongError("storage", "It is full.");
    };
    await chooseFile("Save");
    await press(SAVE, "Save");
    expect(dialog("The song was not saved").textContent).toContain("It is full.");
    expect(session.getState().savedName).toBeNull();
  });
});

describe("Import instruments", () => {
  // The first has the id of an instrument that is already in the song.
  const FILE_SONG = songOf(
    instrument("lead", "kick"),
    instrument("x2", "tom"),
    instrument("x3", "snare", "Kick"),
  );

  test("adds the chosen ones with new ids and free names in one step, and selects the first", async () => {
    const { session } = setUp();
    giveFile("File with instruments", serialiseSong(FILE_SONG));
    await screen.findByRole("dialog", { name: "Import instruments" });
    expect(session.getSong()).toBe(TWO_TRACKS);
    fireEvent.click(screen.getByRole("checkbox", { name: "Tom (Tom)" }));
    fireEvent.click(dialogButton("Import instruments", "Import"));
    expectNoDialog();

    const { instruments, tracks } = session.getSong();
    const [first, , last] = FILE_SONG.instruments as [Instrument, Instrument, Instrument];
    const added = instruments.slice(2);
    expect(instruments.slice(0, 2)).toEqual(TWO_TRACKS.instruments);
    expect(added).toEqual([
      { ...first, id: expect.any(String), name: "Kick 2" },
      { ...last, id: expect.any(String), name: "Kick 3" },
    ]);
    expect(added.map(({ id }) => id)).not.toContain("x3");
    expect(tracks).toEqual(TWO_TRACKS.tracks);
    expect(session.getState().instrumentId).toBe(added[0]!.id);
    expectOneUndoStep(session, TWO_TRACKS);
  });

  test("tells if the song in the file has no instruments", async () => {
    const { session } = setUp();
    giveFile("File with instruments", serialiseSong(EMPTY));
    expect((await screen.findByRole("dialog")).textContent).toContain("This song has no instruments.");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(session.getSong()).toBe(TWO_TRACKS);
  });
});

describe("Rename section", () => {
  const TITLE = "Rename section";

  /** Open the dialog for the section and give its text field. */
  function openRename() {
    const { session } = setUp(WITH_SECTION);
    act(() => session.selectPlacement("p1"));
    chooseMenu("Section", "Rename...");
    const field = within(dialog(TITLE)).getByRole<HTMLInputElement>("textbox", { name: "Name" });
    return { session, field };
  }

  test("starts with the present name, selected", () => {
    const { field } = openRename();
    expect(field.value).toBe("Verse");
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 5]);
  });

  test.each([
    ["the button Rename", () => fireEvent.click(dialogButton(TITLE, "Rename"))],
    ["Enter", (field: HTMLInputElement) => pressEnter(field)],
  ])("%s gives the new name and closes the dialog", (_name, finish) => {
    const { session, field } = openRename();
    fireEvent.change(field, { target: { value: "Chorus" } });
    finish(field);
    expect(session.getSong().sections[0]!.name).toBe("Chorus");
    expectNoDialog();
    expectOneUndoStep(session, WITH_SECTION);
  });

  test("an empty name is not possible", () => {
    const { session, field } = openRename();
    fireEvent.change(field, { target: { value: "" } });
    expect(dialogButton(TITLE, "Rename").disabled).toBe(true);
    pressEnter(field);
    expect(session.getSong()).toBe(WITH_SECTION);
    expect(session.getState().message).toBeNull();
    expect(dialog(TITLE).open).toBe(true);
  });
});

describe("Add track", () => {
  test("the menu has the instruments, a separator and a new instrument", () => {
    setUp();
    chooseMenu("Track", "Add track...");
    expect(menuTexts("Add track")).toEqual(["Kick", "Snare", "-", "New instrument...", "Chord track", "Drum track"]);
  });

  test("a choice adds a track with that instrument and selects it", () => {
    const { session } = setUp();
    chooseMenu("Track", "Add track...");
    chooseItem("Add track", "Snare");
    const { tracks, instruments } = session.getSong();
    expect(tracks.map(({ instrumentId }) => instrumentId)).toEqual(["lead", "back", "back"]);
    expect(instruments).toEqual(TWO_TRACKS.instruments);
    expect(session.getState().trackId).toBe(tracks[2]!.id);
    expect(screen.queryByRole("menu")).toBeNull();
    expectOneUndoStep(session, TWO_TRACKS);
  });

  test("the menu opens at the given position", () => {
    setUp();
    const button = screen.getByRole("button", { name: "Add track" });
    button.getBoundingClientRect = () => new DOMRect(40, 200, 80, 20);
    fireEvent.click(button);
    const { style } = screen.getByRole("menu", { name: "Add track" });
    expect([style.getPropertyValue("--ss-x"), style.getPropertyValue("--ss-y")]).toEqual(["40px", "220px"]);
  });

  test("without a position the menu opens below the menu bar", () => {
    setUp();
    // happy-dom has no layout, so each element gets the place of the menu bar.
    const layout = spyOn(Element.prototype, "getBoundingClientRect");
    layout.mockImplementation(() => new DOMRect(0, 0, 100, 30));
    try {
      chooseMenu("Track", "Add track...");
      const { style } = screen.getByRole("menu", { name: "Add track" });
      expect(parseFloat(style.getPropertyValue("--ss-y"))).toBeGreaterThanOrEqual(30);
    } finally {
      layout.mockRestore();
    }
  });

  test("in a song without instruments the menu has the other three items", () => {
    const { session } = setUp(EMPTY);
    chooseMenu("Track", "Add track...");
    expect(menuTexts("Add track")).toEqual(["New instrument...", "Chord track", "Drum track"]);
    chooseItem("Add track", "New instrument...");
    useSound("New instrument", "Tom");
    const { tracks, instruments } = session.getSong();
    expect(names(session)).toEqual(["Tom"]);
    expect(tracks.map(({ instrumentId }) => instrumentId)).toEqual([instruments[0]!.id]);
    expectOneUndoStep(session, EMPTY);
  });

  test("a drum track gets four drums, and uses the instruments that are there", () => {
    const { session } = setUp();
    chooseMenu("Track", "Add track...");
    chooseItem("Add track", "Drum track");
    const { tracks, instruments } = session.getSong();
    expect(names(session)).toEqual(["Kick", "Snare", "Closed Hat", "Open Hat"]);
    const ids = instruments.map(({ id }) => id);
    expect(tracks[2]!.rows).toEqual([
      { instrumentId: "lead", pitch: 36 },
      { instrumentId: "back", pitch: 38 },
      { instrumentId: ids[2]!, pitch: 42 },
      { instrumentId: ids[3]!, pitch: 46 },
    ]);
    expect(session.getState().trackId).toBe(tracks[2]!.id);
    expectOneUndoStep(session, TWO_TRACKS);
  });
});

describe("a drum track", () => {
  /** Two drums: "Kick" in row 0 and "Snare" in row 1. The other track is "lead". */
  const WITH_DRUMS = songOf(...trackWith("lead", "kick"), instrument("snare", "snare"), {
    type: "addDrumTrack",
    trackId: "drums",
    rows: [
      { instrumentId: "lead", pitch: 36 },
      { instrumentId: "snare", pitch: 38 },
    ],
  });
  const rowsOf = (session: Session) => session.getSong().tracks[1]!.rows!;

  /** Show the song with the drum track open. */
  function openDrums(song = WITH_DRUMS) {
    const { session } = setUp(song);
    act(() => session.selectTrack("drums"));
    return session;
  }

  /** The list of drums of the open track. */
  const drums = () => within(screen.getByRole("group", { name: "Drums" }));

  function choose(name: string, label: string): void {
    const field = drums().getByRole<HTMLSelectElement>("combobox", { name });
    const selectedIndex = [...field.options].findIndex(({ text }) => text === label);
    fireEvent.change(field, { target: { selectedIndex } });
  }

  test("shows its drums from the top row down, only when it is open", () => {
    const session = openDrums();
    const removeButtons = drums().getAllByRole("button");
    expect(removeButtons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Remove Snare",
      "Remove Kick",
    ]);
    act(() => session.selectTrack("lead"));
    expect(screen.queryByRole("group", { name: "Drums" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Instrument of track 2" })).toBeNull();
  });

  test("another instrument also gives its own note", () => {
    const session = openDrums();
    choose("Instrument of row 1", "Snare");
    expect(rowsOf(session)[0]).toEqual({ instrumentId: "snare", pitch: 38 });
    expectOneUndoStep(session, WITH_DRUMS);
  });

  test("the note of a drum can change", () => {
    const session = openDrums();
    choose("Note of Snare", "C4");
    expect(rowsOf(session)[1]).toEqual({ instrumentId: "snare", pitch: 60 });
    expectOneUndoStep(session, WITH_DRUMS);
  });

  test("a drum can be added and removed, but one always stays", () => {
    const session = openDrums();
    choose("Add a drum", "Kick");
    expect(rowsOf(session)[2]).toEqual({ instrumentId: "lead", pitch: 36 });
    fireEvent.click(drums().getByRole("button", { name: "Remove Snare" }));
    expect(rowsOf(session).map(({ instrumentId }) => instrumentId)).toEqual(["lead", "lead"]);
    fireEvent.click(drums().getAllByRole("button", { name: "Remove Kick" })[0]!);
    expect(drums().getByRole<HTMLButtonElement>("button", { name: "Remove Kick" }).disabled).toBe(true);
  });

  test("a new instrument goes to a row, or makes a new one, in one undo step", () => {
    const session = openDrums();
    choose("Instrument of row 2", "New instrument...");
    useSound("New instrument", "Tom");
    const added = session.getSong().instruments[2]!;
    expect(rowsOf(session)[1]!.instrumentId).toBe(added.id);
    expectOneUndoStep(session, WITH_DRUMS);

    choose("Add a drum", "New instrument...");
    useSound("New instrument", "Tom");
    expect(rowsOf(session)[2]!.instrumentId).toBe(session.getSong().instruments[2]!.id);
    expectOneUndoStep(session, WITH_DRUMS);
  });

  test("Edit instrument opens the instrument of the row", () => {
    const session = openDrums();
    choose("Instrument of row 2", "Edit instrument...");
    expect(session.getState().instrumentId).toBe("snare");
    expect(screen.getByRole("tab", { name: "Instruments" }).getAttribute("aria-selected")).toBe("true");
  });

  test("notes do not go between a drum track and another track", () => {
    const hit = { id: "h", pitch: 1, start: 0, length: 6, velocity: 0.8 };
    const song = applyCommand(WITH_DRUMS, { type: "addNotes", trackId: "drums", notes: [hit] });
    const session = openDrums(song);
    pressKey("a", { ctrlKey: true });
    pressKey("c", { ctrlKey: true });
    act(() => session.selectTrack("lead"));
    pressKey("v", { ctrlKey: true });
    expect(session.getSong()).toBe(song);
    expect(session.getState().message?.isError).toBe(true);
    act(() => session.selectTrack("drums"));
    pressKey("v", { ctrlKey: true });
    expect(session.getSong().tracks[1]!.notes).toHaveLength(2);
  });
});

describe("New instrument", () => {
  const TITLE = "New instrument";

  test("from the Instruments tab it goes only into the song, with a free name, and is selected", () => {
    const { session } = setUp();
    openTab("Instruments");
    fireEvent.click(screen.getByRole("button", { name: "New" }));
    expect(within(dialog(TITLE)).queryAllByRole("button", { pressed: true })).toEqual([]);
    useSound(TITLE, "Kick");
    expectNoDialog();
    const added = session.getSong().instruments[2]!;
    expect(added).toEqual({ ...createInstrument(added.id, "kick"), name: "Kick 2" });
    expect(session.getSong().tracks).toEqual(TWO_TRACKS.tracks);
    expect(session.getState().instrumentId).toBe(added.id);
    expectOneUndoStep(session, TWO_TRACKS);
  });

  test("from a track it is given to that track", () => {
    const { session } = setUp();
    fireEvent.change(screen.getByRole("combobox", { name: "Instrument of track 2" }), {
      target: { value: "new-instrument" },
    });
    useSound(TITLE, "Tom");
    const { tracks, instruments } = session.getSong();
    expect(names(session)).toEqual(["Kick", "Snare", "Tom"]);
    expect(tracks.map(({ instrumentId }) => instrumentId)).toEqual(["lead", instruments[2]!.id]);
    expect(session.getState().instrumentId).toBe(instruments[2]!.id);
    expectOneUndoStep(session, TWO_TRACKS);
  });

  test("from the Add track menu it gets a new track, and both are selected", () => {
    const { session } = setUp();
    chooseMenu("Track", "Add track...");
    chooseItem("Add track", "New instrument...");
    useSound(TITLE, "Tom");
    const { tracks, instruments } = session.getSong();
    expect(names(session)).toEqual(["Kick", "Snare", "Tom"]);
    expect(tracks).toHaveLength(3);
    expect(tracks[2]!.instrumentId).toBe(instruments[2]!.id);
    expect(session.getState().trackId).toBe(tracks[2]!.id);
    expect(session.getState().instrumentId).toBe(instruments[2]!.id);
    expectOneUndoStep(session, TWO_TRACKS);
  });

  test("Cancel adds nothing", () => {
    const { session } = setUp();
    chooseMenu("Track", "Add track...");
    chooseItem("Add track", "New instrument...");
    fireEvent.click(dialogButton(TITLE, "Cancel"));
    expectNoDialog();
    expect(session.getSong()).toBe(TWO_TRACKS);
  });
});

describe("Change the base sound", () => {
  const TITLE = "Change the base sound";

  /** Open the dialog for the first instrument of a song. */
  function openChange(song: Song): Session {
    const { session } = setUp(song);
    openTab("Instruments");
    fireEvent.click(screen.getByRole("button", { name: "Change..." }));
    return session;
  }

  test("marks the present preset", () => {
    openChange(TWO_TRACKS);
    const marked = within(dialog(TITLE)).getAllByRole("button", { pressed: true });
    expect(marked.map((button) => button.textContent)).toEqual(["Kick"]);
  });

  test("changes the preset, and an automatic name becomes a free one", () => {
    const session = openChange(TWO_TRACKS);
    useSound(TITLE, "Snare");
    expectNoDialog();
    const [first, second] = session.getSong().instruments;
    expect(first).toEqual({ ...createInstrument("lead", "snare"), name: "Snare 2" });
    expect(second).toEqual(TWO_TRACKS.instruments[1]!);
    expectOneUndoStep(session, TWO_TRACKS);
  });

  test("keeps a name of the user, also if another instrument has it", () => {
    const session = openChange(songOf(instrument("a", "kick", "Boom"), instrument("b", "tom", "Boom")));
    useSound(TITLE, "Snare");
    expect(session.getSong().instruments[0]).toEqual({ ...createInstrument("a", "snare"), name: "Boom" });
  });

  test("the same preset again keeps the name, because its own name is not in the way", () => {
    const session = openChange(TWO_TRACKS);
    useSound(TITLE, "Kick");
    expect(names(session)).toEqual(["Kick", "Snare"]);
  });
});

describe("AI, Help and Homepage", () => {
  test("the server status, action and connection details change together", async () => {
    const control = {
      enabled: false,
      async setEnabled(value: boolean) { this.enabled = value; },
    };
    render(<AgentDialog agentUrl={AGENT_URL} control={control} onClose={() => {}} />);
    const view = within(dialog("Connect an agent"));
    expect(view.getByRole("status").textContent).toBe("MCP server off");
    expect(view.queryByText(AGENT_URL)).toBeNull();
    fireEvent.click(view.getByRole("button", { name: "Run server" }));
    await view.findByRole("button", { name: "Stop server" });
    expect(view.getByRole("status").textContent).toBe("MCP server running");
    expect(view.getByText(AGENT_URL)).toBeDefined();
    fireEvent.click(view.getByRole("button", { name: "Stop server" }));
    await view.findByRole("button", { name: "Run server" });
    expect(view.getByRole("status").textContent).toBe("MCP server off");
    expect(view.queryByText(AGENT_URL)).toBeNull();
  });

  test("Connect an agent shows the address and the commands", () => {
    setUp();
    chooseMenu("AI", "Connect an agent...");
    const text = dialog("Connect an agent").textContent;
    expect(text).toContain("claude mcp add --transport http simple-studio http://localhost:3000/mcp");
    expect(text).toContain("codex mcp add simple-studio --url http://localhost:3000/mcp");
  });

  test("Mouse and keys opens the help with the shortcuts of the menus, and Close closes it", () => {
    setUp();
    chooseMenu("Help", "Mouse and keys");
    const keys = within(dialog("Mouse and keys")).getByRole("table", { name: "Keys" });
    expect(within(keys).getByRole("cell", { name: "Ctrl+Shift+D" })).toBeDefined();
    fireEvent.click(dialogButton("Mouse and keys", "Close"));
    expectNoDialog();
  });

  test("Homepage leaves the program", () => {
    const { goHome } = setUp();
    chooseMenu("File", "Homepage");
    expect(goHome).toHaveBeenCalledTimes(1);
  });

  test("without a homepage and an address for agents, the menus do not have their items", () => {
    setUp(TWO_TRACKS, false, null);
    const bar = screen.getByRole("menubar");
    fireEvent.click(within(bar).getByRole("menuitem", { name: "File" }));
    expect(menuTexts("File").at(-1)).toStartWith("Import instruments...");
    fireEvent.click(within(bar).getByRole("menuitem", { name: "Help" }));
    expect(within(bar).queryByRole("menuitem", { name: "AI" })).toBeNull();
    expect(menuTexts("Help")).toEqual(["Mouse and keys", "Load example song"]);
  });
});

test("only one dialog is open at a time", () => {
  const { session } = setUp(WITH_SECTION);
  act(() => session.selectPlacement("p1"));
  chooseMenu("Help", "Mouse and keys");
  pressKey("F2");
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
});

describe("chords and scales", () => {
  test("a choice of a chord also selects the Draw tool; a drum track has no chords", () => {
    const { session } = setUp();
    act(() => session.setTool("select"));
    const field = screen.getByRole<HTMLSelectElement>("combobox", { name: "Chord" });
    fireEvent.change(field, { target: { value: "minor" } });
    expect(session.getState()).toMatchObject({ chord: "minor", tool: "draw" });
    chooseMenu("Track", "Add track...");
    chooseItem("Add track", "Drum track");
    expect(field.disabled).toBe(true);
    expect(screen.queryByRole("combobox", { name: "Scale" })).toBeNull();
  });

  test("each track has its own scale, and the root stays when the type changes", () => {
    const { session } = setUp();
    const type = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Scale" });
    const root = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Root of the scale" });
    expect(root().disabled).toBe(true);
    fireEvent.change(type(), { target: { value: "minor-pentatonic" } });
    fireEvent.change(root(), { target: { value: "9" } });
    fireEvent.change(type(), { target: { value: "blues" } });
    expect(session.getSong().tracks[0]!.scale).toEqual({ root: 9, type: "blues" });
    act(() => session.selectTrack("back"));
    expect(type().value).toBe("");
    act(() => session.selectTrack("lead"));
    fireEvent.change(type(), { target: { value: "" } });
    expect(session.getSong()).toEqual(TWO_TRACKS);
  });
});

describe("Export audio", () => {
  const TITLE = "Export audio";
  const choices = () => within(dialog(TITLE)).getAllByRole<HTMLInputElement>("radio");
  const labels = () => choices().map((choice) => choice.labels![0]!.textContent);

  test("gives a WAV file of the whole song with its title", async () => {
    const { saveFile, renderAudio } = setUp();
    chooseMenu("File", "Export audio...");
    // 16 bars of 4 beats, 110 beats per minute.
    expect(labels()).toEqual(["Whole song (bars 1 to 16, 0:35)", "Visible bars (bars 1 to 8, 0:17)"]);
    fireEvent.click(dialogButton(TITLE, "Export"));
    expect(dialogButton(TITLE, "Export").disabled).toBe(true);
    await waitFor(expectNoDialog);
    expect(renderAudio.mock.calls[0]!.slice(0, 3)).toEqual([TWO_TRACKS, { from: 0, to: 16 }, "fade"]);
    expect(saveFile.mock.calls.map(([name]) => name)).toEqual(["Demo.wav"]);
  });

  test("can export only the loop", async () => {
    const { session, renderAudio } = setUp();
    act(() => session.setLoop({ from: 3, to: 4 }));
    chooseMenu("File", "Export audio...");
    expect(labels()[2]).toBe("Loop (bar 4, 0:02)");
    fireEvent.click(choices()[2]!);
    fireEvent.click(dialogButton(TITLE, "Export"));
    await waitFor(expectNoDialog);
    expect(renderAudio.mock.calls[0]![1]).toEqual({ from: 3, to: 4 });
  });

  test("can make a file that repeats without a gap", async () => {
    const { renderAudio } = setUp();
    chooseMenu("File", "Export audio...");
    const box = within(dialog(TITLE)).getByRole<HTMLInputElement>("checkbox", { name: /repeats without a gap/ });
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    fireEvent.click(dialogButton(TITLE, "Export"));
    await waitFor(expectNoDialog);
    expect(renderAudio.mock.calls[0]![2]).toBe("loop");
  });

  test("can also make a start file, but only with a loop", async () => {
    const { saveFile, renderAudio } = setUp();
    const files = { main: new Blob(["loop"]), start: new Blob(["start"]) };
    renderAudio.mockResolvedValue(files);
    chooseMenu("File", "Export audio...");
    const box = (name: RegExp) => within(dialog(TITLE)).getByRole<HTMLInputElement>("checkbox", { name });
    expect(box(/start file/).disabled).toBe(true);
    fireEvent.click(box(/repeats without a gap/));
    fireEvent.click(box(/start file/));
    fireEvent.click(dialogButton(TITLE, "Export"));
    await waitFor(expectNoDialog);
    expect(renderAudio.mock.calls[0]![2]).toBe("start-and-loop");
    expect(saveFile.mock.calls).toEqual([["Demo.wav", files.main], ["Demo start.wav", files.start]]);
  });

  test("tells the user when nothing can be heard, and stays open", async () => {
    const { saveFile, renderAudio } = setUp();
    renderAudio.mockResolvedValue(null);
    chooseMenu("File", "Export audio...");
    fireEvent.click(dialogButton(TITLE, "Export"));
    await screen.findByText("There is nothing to hear in these bars.");
    expect(dialogButton(TITLE, "Export").disabled).toBe(false);
    expect(saveFile).not.toHaveBeenCalled();
  });

  test("shows the progress", async () => {
    const { renderAudio } = setUp();
    renderAudio.mockImplementation((_song, _bars, _ending, onProgress) => {
      onProgress(0.426);
      return new Promise(() => {});
    });
    chooseMenu("File", "Export audio...");
    fireEvent.click(dialogButton(TITLE, "Export"));
    await screen.findByText("Making the file... 42%");
    expect(screen.getByRole<HTMLProgressElement>("progressbar", { name: "Export" }).value).toBe(42);
  });

  test("Cancel during the work gives no file", async () => {
    const { saveFile } = setUp();
    chooseMenu("File", "Export audio...");
    fireEvent.click(dialogButton(TITLE, "Export"));
    fireEvent.click(dialogButton(TITLE, "Cancel"));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 80)));
    expectNoDialog();
    expect(saveFile).not.toHaveBeenCalled();
  });
});

test("Load example song checks before replacing unsaved music", () => {
  const { session } = setUp();
  answer(false);
  chooseMenu("Help", "Load example song");
  expect(confirmMock.mock.calls).toEqual([[REPLACE_QUESTION]]);
  expect(session.getSong()).toBe(TWO_TRACKS);
  answer(true);
  chooseMenu("Help", "Load example song");
  expect(session.getSong()).toEqual(createExampleSong());
});

test("Theme remembers the choice and System returns control to the browser", () => {
  function select(previous: string, next: string) {
    chooseMenu("View", "Theme");
    const menu = within(screen.getByRole("menu", { name: "Theme" }));
    menu.getByRole("menuitemcheckbox", { name: previous, checked: true });
    fireEvent.click(menu.getByRole("menuitemcheckbox", { name: next }));
  }
  const scheme = () => document.documentElement.style.getPropertyValue("color-scheme");
  try {
    const { unmount } = setUp();
    select("System", "Dark");
    expect(scheme()).toBe("dark");
    unmount();
    setUp();
    expect(scheme()).toBe("dark");
    select("Dark", "Light");
    expect(scheme()).toBe("light");
    select("Light", "System");
    expect(scheme()).toBe("");
  } finally {
    localStorage.removeItem("simplestudio.theme");
  }
});

test("Recover last session asks before replacing work and restores the saved name", () => {
  const { session } = setUp(TWO_TRACKS, true, null, {}, { song: OTHER_SONG, name: "Draft" });
  answer(false);
  chooseMenu("File", "Recover last session");
  expect(session.getSong()).toBe(TWO_TRACKS);
  answer(true);
  chooseMenu("File", "Recover last session");
  expect(session.getSong()).toEqual(OTHER_SONG);
  expect(session.getState().savedName).toBe("Draft");
});

test("desktop Save follows the selected file and New clears its handle", async () => {
  const selected = { id: "chosen", name: "A song.json" };
  const save = mock(async (_song: Song, _file?: DocumentFile) => selected);
  const files = { open: async () => ({ ...selected, song: OTHER_SONG }), save };
  const { session } = setUp(NO_TRACKS, false, null, {}, undefined, files);
  fireEvent.click(within(screen.getByRole("menubar")).getByRole("menuitem", { name: "File" }));
  const items = menuTexts("File");
  expect(items).not.toContain("Download file");
  expect(items).not.toContain("Open file...");
  expect(items).not.toContain("Recover last session");
  await act(async () => chooseItem("File", "Open..."));
  expect(session.getSong()).toBe(OTHER_SONG);
  chooseMenu("File", "Save");
  await act(async () => {});
  expect(save.mock.calls[0]?.[1]).toEqual(selected);
  chooseMenu("File", "Save as...");
  await act(async () => {});
  expect(save.mock.calls[1]?.[1]).toBeUndefined();
  chooseMenu("File", "New song");
  chooseMenu("File", "Save");
  await act(async () => {});
  expect(save).toHaveBeenCalledTimes(3);
  expect(save.mock.calls[2]?.[1]).toBeUndefined();
});

describe("desktop close requests", () => {
  function desktop(save: DocumentFiles["save"] = async () => null) {
    const quit = mock(() => {});
    const setTitle = mock((_title: string) => {});
    let close = () => {};
    const { session } = setUp(NO_TRACKS, false, null, {}, undefined, {
      window: {
        setTitle, quit,
        onCloseRequest(handler) { close = handler; return () => { close = () => {}; }; },
      },
      open: async () => null,
      save,
    });
    return {
      session, quit, setTitle,
      request: () => act(async () => { close(); }),
      edit: () => act(() => { session.send({ type: "setTitle", title: "Edited" }); }),
    };
  }

  async function decide(name: string) {
    const button = within(dialog("Save changes?")).getByRole("button", { name });
    await act(async () => { fireEvent.click(button); });
  }

  test("editing only the title marks the song, and undo returns to clean", async () => {
    const app = desktop();
    app.edit();
    expect(app.setTitle.mock.calls.at(-1)?.[0]).toStartWith("*Edited");
    act(() => app.session.undo());
    expect(app.setTitle.mock.calls.at(-1)?.[0]).not.toStartWith("*");
    await app.request();
    expect(app.quit).toHaveBeenCalledTimes(1);
  });

  test("close commits pending text and Cancel preserves it, then Discard exits", async () => {
    const app = desktop();
    const title = screen.getByLabelText("Title");
    title.focus();
    fireEvent.change(title, { target: { value: "Draft" } });
    await app.request();
    await app.request();
    await decide("Cancel");
    expect(app.quit).not.toHaveBeenCalled();
    expect(app.session.getSong().title).toBe("Draft");
    await app.request();
    await decide("Discard");
    expect(app.quit).toHaveBeenCalledTimes(1);
  });

  test("save and quit waits for the file, and ignores repeated close requests", async () => {
    const pending = Promise.withResolvers<DocumentFile>();
    const app = desktop(() => pending.promise);
    app.edit();
    await app.request();
    await decide("Save");
    await app.request();
    expect(app.quit).not.toHaveBeenCalled();
    await act(async () => { pending.resolve({ name: "Test.json", id: "one" }); });
    expect(app.quit).toHaveBeenCalledTimes(1);
    expect(app.session.getState().savedName).toBe("Test.json");
  });

  test("cancelling the file picker keeps the document dirty", async () => {
    const app = desktop();
    app.edit();
    await app.request();
    await decide("Save");
    expect(app.quit).not.toHaveBeenCalled();
    await app.request();
    await decide("Cancel");
    expect(app.session.getSong().title).toBe("Edited");
  });

  test("a failed write leaves the song open and reports the error", async () => {
    const app = desktop(async () => { throw new Error("Disk full"); });
    app.edit();
    await app.request();
    await decide("Save");
    expect(app.quit).not.toHaveBeenCalled();
    expect(dialog("The song was not saved").textContent).toContain("Disk full");
    expect(app.session.getSong().title).toBe("Edited");
  });

  test("an edit during a save prevents quit", async () => {
    const pending = Promise.withResolvers<DocumentFile>();
    const app = desktop(() => pending.promise);
    app.edit();
    await app.request();
    await decide("Save");
    await act(async () => {
      app.session.send({ type: "setTitle", title: "Newer" });
      pending.resolve({ name: "Test.json", id: "one" });
    });
    expect(app.quit).not.toHaveBeenCalled();
    expect(app.session.getSong().title).toBe("Newer");
    expect(app.setTitle.mock.calls.at(-1)?.[0]).toStartWith("*Newer");
  });
});
