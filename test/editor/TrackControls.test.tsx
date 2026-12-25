// Tests TrackControls: the name, the choice of instrument, the mix, the selection and the menu.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { trackColor } from "../../src/editor/colors.ts";
import { TrackControls, type TrackControlsProps } from "../../src/editor/TrackControls.tsx";
import { createInstrument } from "../../src/instruments/instrument.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { MelodyTrack } from "../../src/song/model.ts";

afterEach(cleanup);

/** Make the command that adds an instrument with a name of our own. */
function instrument(id: string, presetId: string, name: string): SongCommand {
  return { type: "addInstrument", instrument: { ...createInstrument(id, presetId), name } };
}

// The second and third instruments have the same name. The track under test is the second one.
const COMMANDS: SongCommand[] = [
  instrument("i-flute", "flute", "Wind"),
  instrument("i-piano", "electric-piano", "Piano"),
  instrument("i-piano-2", "harp", "Piano"),
  { type: "addTrack", trackId: "first", instrumentId: "i-flute" },
  { type: "addTrack", trackId: "second", instrumentId: "i-piano" },
];
const SONG = COMMANDS.reduce(applyCommand, createSong());
const TRACK = SONG.tracks[1] as MelodyTrack;

/** Render the controls of track 2, with changes of the track, and record all calls. */
function setUp(trackChanges: Partial<MelodyTrack> = {}, selected = false, open = selected) {
  const track = { ...TRACK, ...trackChanges };
  const song = { ...SONG, tracks: [SONG.tracks[0]!, track] };
  const calls = {
    onSelect: mock(() => {}),
    onOpen: mock(() => {}),
    onClose: mock(() => {}),
    onGrip: mock(() => {}),
    onCommand: mock((_command: SongCommand) => {}),
    onEditInstrument: mock(() => {}),
    onNewInstrument: mock(() => {}),
    onMenu: mock((_position: { x: number; y: number }) => {}),
  } satisfies Partial<TrackControlsProps>;
  render(<TrackControls song={song} track={track} selected={selected} open={open} {...calls} />);
  return { song, track, ...calls };
}

const getGroup = () => screen.getByRole("group", { name: /^Track 2: / });
const getSelect = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Instrument of track 2" });
const getButton = (name: string) => screen.getByRole("button", { name });
const getVolume = () => screen.getByRole<HTMLInputElement>("slider", { name: "Volume of track 2" });

/** Choose an option by its place, because names can be equal. */
function choose(index: number): void {
  fireEvent.change(getSelect(), { target: { selectedIndex: index } });
}

/** The parts of the controls in which a press or the focus can be. */
const PARTS: [name: string, get: () => HTMLElement][] = [
  ["the instrument", getSelect],
  ["the mute button", () => getButton("Mute track 2")],
  ["the volume", getVolume],
];

describe("TrackControls delete button", () => {
  test("deletes the track, on the selected track", () => {
    const { onCommand } = setUp({}, true);
    fireEvent.click(getButton("Delete track 2"));
    expect(onCommand.mock.calls).toEqual([[{ type: "removeTrack", trackId: "second" }]]);
  });

  test("is not on the other tracks", () => {
    setUp({}, false);
    expect(screen.queryByRole("button", { name: "Delete track 2" })).toBeNull();
  });
});

describe("TrackControls group", () => {
  test("has the number of the track, from 1, and its instrument as its name", () => {
    setUp();
    expect(screen.getByRole("group", { name: "Track 2: Piano" })).toBeDefined();
  });

  test.each([true, false])("with selected = %p, is-selected agrees", (selected) => {
    setUp({}, selected);
    expect(getGroup().classList.contains("is-selected")).toBe(selected);
  });

  test("has the colour of the track", () => {
    const { song, track } = setUp();
    expect(getGroup().style.getPropertyValue("--ss-category")).toBe(trackColor(song, track));
  });
});

describe("TrackControls instrument", () => {
  test("lists the instruments in order, then the two actions", () => {
    setUp();
    const texts = [...getSelect().options].map(({ textContent }) => textContent);
    expect(texts).toEqual(["Wind", "Piano", "Piano", "Edit instrument...", "New instrument..."]);
  });

  test.each([
    ["i-piano", 1],
    ["i-piano-2", 2],
  ])("shows %s as the present one, also if another has the same name", (instrumentId, index) => {
    setUp({ instrumentId });
    expect(getSelect().selectedIndex).toBe(index);
  });

  test.each([
    [0, "i-flute"],
    [2, "i-piano-2"],
  ])("the choice of option %i sends setTrackInstrument with %s", (index, instrumentId) => {
    const { onCommand, onEditInstrument, onNewInstrument } = setUp();
    choose(index);
    expect(onCommand.mock.calls).toStrictEqual([
      [{ type: "setTrackInstrument", trackId: "second", instrumentId }],
    ]);
    expect(onEditInstrument).not.toHaveBeenCalled();
    expect(onNewInstrument).not.toHaveBeenCalled();
  });

  test.each([
    ["Edit instrument...", 3, 1, 0],
    ["New instrument...", 4, 0, 1],
  ])("%s calls only its function, and the present instrument shows again", (_name, index, edits, news) => {
    const { onCommand, onEditInstrument, onNewInstrument } = setUp();
    choose(index);
    expect(onEditInstrument).toHaveBeenCalledTimes(edits);
    expect(onNewInstrument).toHaveBeenCalledTimes(news);
    expect(onCommand).not.toHaveBeenCalled();
    expect(getSelect().selectedIndex).toBe(1);
  });
});

describe("TrackControls mix", () => {
  describe.each([
    ["Mute track 2", "M", "muted"],
    ["Solo track 2", "S", "solo"],
  ] as const)("%s", (name, text, field) => {
    test.each([true, false])(`shows ${field} = %p, and a click sends only the opposite`, (value) => {
      const { onCommand } = setUp({ [field]: value });
      const button = getButton(name);
      expect(button.textContent).toBe(text);
      expect(button.getAttribute("aria-pressed")).toBe(String(value));
      fireEvent.click(button);
      expect(onCommand.mock.calls as unknown[]).toStrictEqual([
        [{ type: "setMix", trackId: "second", [field]: !value }],
      ]);
    });
  });

  test.each([
    [0, /^0\s?%$/],
    [0.25, /^25\s?%$/],
    [1, /^100\s?%$/],
  ])("shows volume %p as percent", (volume, text) => {
    setUp({ volume });
    expect(getVolume().getAttribute("aria-valuetext")).toMatch(text);
  });

  // The slider input has the positions 0..1000.
  test.each([
    ["0", 0],
    ["250", 0.25],
    ["1000", 1],
  ])("slider position %p sends only volume %p", (position, volume) => {
    const { onCommand } = setUp({ volume: 0.5 });
    fireEvent.change(getVolume(), { target: { value: position } });
    expect(onCommand.mock.calls).toStrictEqual([[{ type: "setMix", trackId: "second", volume }]]);
  });
});

/** Focus a control. happy-dom does not know which focus is visible. */
function focusIn(element: HTMLElement, isVisible: boolean): void {
  // An own copy, because a spy has no effect on a select element of happy-dom.
  Object.assign(element, { matches: () => isVisible });
  fireEvent.focus(element);
  Reflect.deleteProperty(element, "matches");
}

describe("TrackControls selection", () => {
  test.each([true, false])("a press beside the controls opens a closed track, with selected = %p", (selected) => {
    const { onOpen } = setUp({}, selected, false);
    fireEvent.pointerDown(getGroup(), { button: 2 });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.pointerDown(getGroup(), { button: 0 });
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  test.each(PARTS)("a press on %s does not select the track, because the layout would move", (_name, get) => {
    const { onSelect } = setUp();
    fireEvent.pointerDown(get(), { button: 0 });
    // The focus of a mouse is not visible.
    focusIn(get(), false);
    expect(onSelect).not.toHaveBeenCalled();
  });

  test.each(PARTS)("focus from the keyboard in %s selects the track", (_name, get) => {
    const { onSelect } = setUp();
    focusIn(get(), true);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  test("a press and focus do not call onSelect if the track is selected", () => {
    const { onSelect } = setUp({}, true);
    fireEvent.pointerDown(getSelect(), { button: 0 });
    fireEvent.focus(getSelect());
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe("TrackControls head", () => {
  const getName = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Name of track 2" });
  /** Type a name and leave the field. */
  function type(text: string): void {
    fireEvent.change(getName(), { target: { value: text } });
    fireEvent.blur(getName());
  }

  test("the arrow opens a closed track and closes an open one", () => {
    const closed = setUp({}, true, false);
    expect(screen.queryByRole("button", { name: "Delete track 2" })).toBeNull();
    fireEvent.click(getButton("Open track 2"));
    expect(closed.onOpen).toHaveBeenCalledTimes(1);
    cleanup();
    const opened = setUp({}, true, true);
    fireEvent.click(getButton("Close track 2"));
    expect(opened.onClose).toHaveBeenCalledTimes(1);
    expect(opened.onOpen).not.toHaveBeenCalled();
  });

  test("a new name goes to the track, without the spaces around it", () => {
    const { onCommand } = setUp();
    type("  Melody ");
    expect(onCommand.mock.calls).toEqual([[{ type: "renameTrack", trackId: "second", name: "Melody" }]]);
  });

  test("the name shows, and an empty field removes it", () => {
    const { onCommand } = setUp({ name: "Lead" });
    expect(screen.getByRole("group", { name: "Track 2: Lead" })).toBeDefined();
    expect(getName().value).toBe("Lead");
    type(" Lead ");
    expect(onCommand).not.toHaveBeenCalled();
    type("");
    expect(onCommand.mock.calls).toEqual([[{ type: "renameTrack", trackId: "second", name: "" }]]);
  });

  test("the focus in the name does not open the track, because the layout would move", () => {
    const { onSelect, onOpen } = setUp();
    fireEvent.pointerDown(getName(), { button: 0 });
    focusIn(getName(), true);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe("TrackControls menu", () => {
  test.each([
    ["the group", getGroup],
    ["the mute button", () => getButton("Mute track 2")],
  ] as typeof PARTS)("a right click on %s selects the track and opens only our menu", (_name, get) => {
    const { onSelect, onMenu } = setUp();
    // fireEvent returns false if the default action, the menu of the browser, is prevented.
    const isBrowserMenuOpen = fireEvent.contextMenu(get(), { button: 2, clientX: 120, clientY: 80 });
    expect(isBrowserMenuOpen).toBe(false);
    expect(onSelect).toHaveBeenCalled();
    expect(onMenu.mock.calls).toEqual([[{ x: 120, y: 80 }]]);
  });

  test("a right click opens the menu also if the track is selected", () => {
    const { onMenu } = setUp({}, true);
    fireEvent.contextMenu(getGroup(), { button: 2, clientX: 5, clientY: 6 });
    expect(onMenu.mock.calls).toEqual([[{ x: 5, y: 6 }]]);
  });
});
