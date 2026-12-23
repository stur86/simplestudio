// Tests TrackHeader: select button, mix controls, order controls and the locked state.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { trackName } from "../../src/editor/labels.ts";
import { TrackHeader, type TrackHeaderProps } from "../../src/editor/TrackHeader.tsx";
import { PRESETS } from "../../src/instruments/catalogue.ts";
import { applyCommand, createSong, type SongCommand } from "../../src/song/commands.ts";
import type { Track } from "../../src/song/model.ts";
import { trackWith } from "../song/build.ts";

afterEach(cleanup);

const SONG = trackWith("lead", PRESETS[0]!.id).reduce(applyCommand, createSong());
const TRACK: Track = SONG.tracks[0]!;
const INSTRUMENT = SONG.instruments[0]!;
const NAME = trackName(SONG, TRACK);

/** Render the header of the middle one of three tracks, with changes. */
function setUp(changes: Partial<TrackHeaderProps> = {}) {
  const onSelect = mock(() => {});
  const onCommand = mock((_command: SongCommand) => {});
  const props = { track: TRACK, instrument: INSTRUMENT, index: 1, count: 3, selected: false, onSelect, onCommand };
  const { container } = render(<TrackHeader {...props} {...changes} />);
  return { container, onSelect, onCommand };
}

function getButton(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

function getVolume(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("slider", { name: `Volume ${NAME}` });
}

describe("TrackHeader select button", () => {
  test.each([true, false])("with selected = %p, aria-pressed has the same value", (selected) => {
    setUp({ selected });
    expect(getButton(NAME).getAttribute("aria-pressed")).toBe(String(selected));
  });

  test("a click calls onSelect and sends no command", () => {
    const { onSelect, onCommand } = setUp();
    fireEvent.click(getButton(NAME));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onCommand).not.toHaveBeenCalled();
  });
});

describe("TrackHeader mix", () => {
  describe.each([
    ["Mute", "muted"],
    ["Solo", "solo"],
  ] as const)("%s", (label, field) => {
    test.each([true, false])(`shows ${field} = %p, and a click sends the opposite`, (value) => {
      const { onCommand, onSelect } = setUp({ track: { ...TRACK, [field]: value } });
      const button = getButton(`${label} ${NAME}`);
      expect(button.getAttribute("aria-pressed")).toBe(String(value));
      fireEvent.click(button);
      expect(onCommand.mock.calls).toEqual([
        [{ type: "setMix", trackId: "lead", [field]: !value }],
      ]);
      expect(onSelect).not.toHaveBeenCalled();
    });
  });

  test.each([
    [0, /^0\s?%$/],
    [0.25, /^25\s?%$/],
    [1, /^100\s?%$/],
  ])("shows volume %p as percent", (volume, text) => {
    setUp({ track: { ...TRACK, volume } });
    expect(getVolume().getAttribute("aria-valuetext")).toMatch(text);
  });

  // The slider input has the positions 0..1000.
  test.each([
    ["0", 0],
    ["250", 0.25],
    ["1000", 1],
  ])("slider position %p sends volume %p", (position, volume) => {
    const { onCommand } = setUp({ track: { ...TRACK, volume: 0.5 } });
    fireEvent.change(getVolume(), { target: { value: position } });
    expect(onCommand.mock.calls).toEqual([[{ type: "setMix", trackId: "lead", volume }]]);
  });

  test("showMix = false hides only the mix controls", () => {
    setUp({ showMix: false });
    expect(screen.queryByRole("button", { name: `Mute ${NAME}` })).toBeNull();
    expect(screen.queryByRole("button", { name: `Solo ${NAME}` })).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();
    getButton(NAME);
    getButton(`Delete ${NAME}`);
  });
});

describe("TrackHeader order", () => {
  test.each<[string, SongCommand]>([
    [`Move ${NAME} up`, { type: "moveTrack", trackId: "lead", toIndex: 0 }],
    [`Move ${NAME} down`, { type: "moveTrack", trackId: "lead", toIndex: 2 }],
    [`Delete ${NAME}`, { type: "removeTrack", trackId: "lead" }],
  ])("%p sends its command", (name, command) => {
    const { onCommand, onSelect } = setUp();
    fireEvent.click(getButton(name));
    expect(onCommand.mock.calls).toEqual([[command]]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  test.each([
    ["first of 3", 0, 3, true, false],
    ["middle of 3", 1, 3, false, false],
    ["last of 3", 2, 3, false, true],
    ["only", 0, 1, true, true],
  ])("the %s track has the correct disabled buttons", (_name, index, count, up, down) => {
    setUp({ index, count });
    expect(getButton(`Move ${NAME} up`).disabled).toBe(up);
    expect(getButton(`Move ${NAME} down`).disabled).toBe(down);
  });

  test("showOrder = false hides only the order controls", () => {
    setUp({ showOrder: false });
    expect(screen.queryByRole("button", { name: `Move ${NAME} up` })).toBeNull();
    expect(screen.queryByRole("button", { name: `Move ${NAME} down` })).toBeNull();
    expect(screen.queryByRole("button", { name: `Delete ${NAME}` })).toBeNull();
    getButton(NAME);
    getButton(`Mute ${NAME}`);
  });
});

describe("TrackHeader lock", () => {
  test("a locked track shows Locked and has no Delete", () => {
    const { container } = setUp({ locked: true });
    expect(container.textContent).toContain("Locked");
    expect(screen.queryByRole("button", { name: `Delete ${NAME}` })).toBeNull();
  });

  test("a track is not locked by default", () => {
    const { container } = setUp();
    expect(container.textContent).not.toContain("Locked");
  });
});
