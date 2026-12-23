// Tests of the Instruments tab with a real session: the list, its buttons, and the editor of one instrument.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { CATEGORIES, getPreset } from "../../src/instruments/catalogue.ts";
import { changeControls, createInstrument } from "../../src/instruments/instrument.ts";
import type { Instrument } from "../../src/instruments/model.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import { SONG_LIMITS, type Song } from "../../src/song/model.ts";
import { createSongStore } from "../../src/song/store.ts";
import { InstrumentsTab } from "../../src/studio/InstrumentsTab.tsx";
import { expectValidSong } from "../song/songRules.ts";

const IN_USE_TITLE = "A track uses this instrument";
const EMPTY_TEXT = "This song has no instruments yet.";

/** Three instruments with names that are not those of their presets. */
const LEAD: Instrument = {
  ...changeControls(createInstrument("lead", "flute"), { brightness: 0.5 }),
  name: "My lead",
};
const BEAT: Instrument = { ...createInstrument("beat", "kick"), name: "My beat" };
const SPARE: Instrument = { ...createInstrument("spare", "harp"), name: "My spare" };

const openSessions: Session[] = [];

afterEach(() => {
  cleanup();
  for (const session of openSessions.splice(0)) session.dispose();
});

function songWith(instruments: Instrument[], ...commands: SongCommand[]): Song {
  const adds = instruments.map((instrument): SongCommand => ({ type: "addInstrument", instrument }));
  return [...adds, ...commands].reduce(applyCommand, createSong({ bars: 16 }));
}

/** One track uses "lead", two use "beat" and none uses "spare". */
function usualSong(): Song {
  return songWith(
    [LEAD, BEAT, SPARE],
    { type: "addTrack", trackId: "t1", instrumentId: "lead" },
    { type: "addTrack", trackId: "t2", instrumentId: "beat" },
    { type: "addTrack", trackId: "t3", instrumentId: "beat" },
  );
}

/** Show the tab for a song, with an instrument selected. */
function setUp(song: Song = usualSong(), selectedId?: string) {
  const engine = createFakeEngine();
  const store = createSongStore(song);
  const player = createPlayer({ engine, store, every: () => () => {} });
  const session = createSession({ store, player, engine });
  openSessions.push(session);
  session.setTab("instruments");
  if (selectedId !== undefined) session.selectInstrument(selectedId);
  const onNew = mock(() => {});
  const onChangeSound = mock((_instrumentId: string) => {});
  const { container } = render(
    <EngineProvider engine={engine}>
      <InstrumentsTab session={session} onNew={onNew} onChangeSound={onChangeSound} />
    </EngineProvider>,
  );
  const instrument = (id: string) => session.getSong().instruments.find((one) => one.id === id)!;
  return { session, onNew, onChangeSound, container, instrument };
}

/** The buttons of the list. Only they tell how many tracks use an instrument. */
function listButtons(): HTMLButtonElement[] {
  return screen
    .queryAllByRole<HTMLButtonElement>("button")
    .filter((element) => /used by \d|not used/.test(element.textContent));
}

function pressedInList(): boolean[] {
  return listButtons().map((element) => element.getAttribute("aria-pressed") === "true");
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

function nameField(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });
}

function rename(text: string): void {
  fireEvent.change(nameField(), { target: { value: text } });
  fireEvent.keyDown(nameField(), { key: "Enter" });
}

/** The colour of the category of a preset. */
function colorOf(presetId: string): string {
  return CATEGORIES.find(({ id }) => id === getPreset(presetId).category)!.color;
}

describe("list", () => {
  test("shows each instrument in order, with its name, its preset and its use", () => {
    setUp();
    const rows = [
      ["My lead", getPreset("flute").name, /used by 1 track\b/],
      ["My beat", getPreset("kick").name, /used by 2 tracks\b/],
      ["My spare", getPreset("harp").name, /not used/],
    ] as const;
    const texts = listButtons().map((element) => element.textContent);
    expect(texts).toHaveLength(rows.length);
    rows.forEach(([name, preset, use], index) => {
      expect(texts[index]).toContain(name);
      expect(texts[index]).toContain(preset);
      expect(texts[index]).toMatch(use);
    });
  });

  test("gives each button the colour of its category", () => {
    setUp();
    const colors = listButtons().map((element) => element.style.getPropertyValue("--ss-category"));
    expect(colors).toEqual([colorOf("flute"), colorOf("kick"), colorOf("harp")]);
  });

  test("a press selects an instrument and shows it in the editor", () => {
    const { session } = setUp();
    expect(pressedInList()).toEqual([true, false, false]);
    expect(nameField().value).toBe("My lead");
    fireEvent.click(listButtons()[1]!);
    expect(session.getState().instrumentId).toBe("beat");
    expect(pressedInList()).toEqual([false, true, false]);
    expect(nameField().value).toBe("My beat");
  });
});

test("New calls onNew and does not change the song", () => {
  const { session, onNew } = setUp();
  const before = session.getSong();
  fireEvent.click(button("New"));
  expect(onNew).toHaveBeenCalledTimes(1);
  expect(session.getSong()).toBe(before);
});

describe("Duplicate", () => {
  test("adds a copy with a new id and a free name at the end, and selects it", () => {
    const { session } = setUp();
    fireEvent.click(button("Duplicate"));
    const { instruments } = session.getSong();
    expect(instruments.map(({ name }) => name)).toEqual(["My lead", "My beat", "My spare", "My lead 2"]);
    const copy = instruments[3]!;
    expect(copy).toEqual({ ...LEAD, id: copy.id, name: "My lead 2" });
    expectValidSong(session.getSong());
    expect(session.getState().instrumentId).toBe(copy.id);
    expect(pressedInList()).toEqual([false, false, false, true]);
  });

  test("is disabled only when the song has the most instruments", () => {
    const { max } = SONG_LIMITS.instruments;
    const many = Array.from({ length: max - 1 }, (_, index) => createInstrument(`i${index}`, "kick"));
    const { session } = setUp(songWith(many));
    expect(button("Duplicate").disabled).toBe(false);
    act(() => void session.send({ type: "addInstrument", instrument: SPARE }));
    expect(button("Duplicate").disabled).toBe(true);
  });
});

describe("Delete", () => {
  test("removes an instrument that no track uses", () => {
    const { session } = setUp(usualSong(), "spare");
    expect(button("Delete").disabled).toBe(false);
    expect(button("Delete").title).not.toBe(IN_USE_TITLE);
    fireEvent.click(button("Delete"));
    expect(session.getSong().instruments.map(({ id }) => id)).toEqual(["lead", "beat"]);
    expect(listButtons()).toHaveLength(2);
  });

  test("is disabled and tells why if a track uses the instrument", () => {
    setUp();
    expect(button("Delete").disabled).toBe(true);
    expect(button("Delete").title).toBe(IN_USE_TITLE);
  });
});

describe("Name", () => {
  test("changes the name, without the spaces at its ends", () => {
    const { instrument } = setUp();
    rename("  Deep  lead ");
    expect(instrument("lead")).toEqual({ ...LEAD, name: "Deep  lead" });
    expect(nameField().value).toBe("Deep  lead");
    expect(listButtons()[0]!.textContent).toContain("Deep  lead");
  });

  test.each(["", "   "])("the empty name %p changes nothing", (text) => {
    const { session } = setUp();
    const before = session.getSong();
    rename(text);
    expect(session.getSong()).toBe(before);
    expect(session.getState().message).toBeNull();
    expect(nameField().value).toBe("My lead");
  });
});

test("shows the base sound, and Change... reports the selected instrument", () => {
  const { session, onChangeSound, container } = setUp(usualSong(), "beat");
  const before = session.getSong();
  expect(container.textContent).toContain(`Base sound: ${getPreset("kick").name}`);
  fireEvent.click(button("Change..."));
  expect(onChangeSound.mock.calls).toEqual([["beat"]]);
  expect(session.getSong()).toBe(before);
});

describe("instrument applet", () => {
  test("shows the selected instrument without the picker", () => {
    setUp();
    expect(screen.getByRole("region", { name: "Instrument: My lead" })).toBeDefined();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  test("puts its changes in the song", () => {
    const { instrument } = setUp();
    fireEvent.change(screen.getByRole("slider", { name: "Brightness" }), { target: { value: "1000" } });
    expect(instrument("lead")).toEqual(changeControls(LEAD, { brightness: 1 }));
    expect(instrument("beat")).toEqual(BEAT);
  });

  test("starts again for another instrument, but not for a change of the same one", () => {
    setUp();
    const octaveUp = () => button("Octave up");
    // The applet disables the button at its highest octave.
    for (let presses = 0; presses < 10 && !octaveUp().disabled; presses++) fireEvent.click(octaveUp());
    expect(octaveUp().disabled).toBe(true);
    rename("Deep lead");
    expect(octaveUp().disabled).toBe(true);
    fireEvent.click(listButtons()[1]!);
    expect(octaveUp().disabled).toBe(false);
  });
});

describe("without instruments", () => {
  test("shows a text in place of the list and the editor", () => {
    setUp(createSong());
    expect(screen.getByText(EMPTY_TEXT)).toBeDefined();
    expect(listButtons()).toEqual([]);
    expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    expect(screen.queryByRole("region", { name: /^Instrument:/ })).toBeNull();
  });

  test("Delete is disabled, New is not", () => {
    setUp(createSong());
    expect([button("New").disabled, button("Delete").disabled]).toEqual([false, true]);
  });

  test("the text goes away with the first instrument", () => {
    const { session } = setUp(createSong());
    act(() => void session.send({ type: "addInstrument", instrument: LEAD }));
    expect(screen.queryByText(EMPTY_TEXT)).toBeNull();
    expect(listButtons()).toHaveLength(1);
  });
});
