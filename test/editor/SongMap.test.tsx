// Tests SongMap: the range buttons, the text, the strip, and the choice of bars with a pointer.
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { BarRange } from "../../src/editor/geometry.ts";
import { SongMap } from "../../src/editor/SongMap.tsx";
import { applyCommand, createSong } from "../../src/song/commands.ts";
import type { SongCommand } from "../../src/song/commands.ts";

afterEach(cleanup);

const BARS = 8;
const BAR_TICKS = 96;

// The strip does not start at 0, so a position that ignores its left edge is wrong.
const LEFT = 50;
const BAR_WIDTH = 100;
const WIDTH = BARS * BAR_WIDTH;

const emptySong = createSong({ bars: BARS });

/** Render the map with a layout for the strip, and record the calls of onRange. */
function setup(range: BarRange, song = emptySong) {
  const calls: BarRange[] = [];
  render(
    <SongMap
      song={song}
      range={range}
      onRange={(next) => calls.push(next)}
      playhead={<i data-testid="playhead" />}
    />,
  );
  const strip = screen.getByTestId("song-map");
  strip.getBoundingClientRect = () => new DOMRect(LEFT, 0, WIDTH, 40);
  return { calls, strip };
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

/** Give the clientX of a position in bars: 2.5 is the middle of the third bar. */
function xOf(bars: number): number {
  return LEFT + bars * BAR_WIDTH;
}

function pointerAt(bars: number) {
  return { pointerId: 1, button: 0, clientX: xOf(bars), clientY: 20 };
}

/** Give the position and width, in percent, of each element that has both. */
function boxes(strip: HTMLElement): [number, number][] {
  return [...strip.querySelectorAll<HTMLElement>("*")]
    .map(({ style }): [number, number] => [
      parseFloat(style.getPropertyValue("--ss-x")),
      parseFloat(style.getPropertyValue("--ss-w")),
    ])
    .filter(([x, width]) => !Number.isNaN(x) && !Number.isNaN(width));
}

describe("SongMap buttons", () => {
  test.each<[string, BarRange, BarRange]>([
    ["Whole song", { from: 2, to: 4 }, { from: 0, to: 8 }],
    ["Zoom in", { from: 2, to: 5 }, { from: 2, to: 4 }],
    ["Zoom out", { from: 3, to: 5 }, { from: 2, to: 6 }],
    ["Earlier", { from: 4, to: 6 }, { from: 2, to: 4 }],
    ["Later", { from: 2, to: 4 }, { from: 4, to: 6 }],
    // Less than one page is left: the range stops at the edge of the song.
    ["Earlier", { from: 1, to: 3 }, { from: 0, to: 2 }],
    ["Later", { from: 5, to: 7 }, { from: 6, to: 8 }],
  ])("%s changes %j to %j", (name, range, expected) => {
    const { calls } = setup(range);
    fireEvent.click(button(name));
    expect(calls).toEqual([expected]);
  });

  test.each<[string, BarRange, string[]]>([
    ["in the middle", { from: 2, to: 4 }, []],
    ["at the start", { from: 0, to: 2 }, ["Earlier"]],
    ["at the end", { from: 6, to: 8 }, ["Later"]],
    ["of one bar", { from: 3, to: 4 }, ["Zoom in"]],
    ["of the whole song", { from: 0, to: 8 }, ["Whole song", "Zoom out", "Earlier", "Later"]],
  ])("a range %s disables only the buttons that change nothing", (_name, range, expected) => {
    setup(range);
    const names = ["Whole song", "Zoom out", "Zoom in", "Earlier", "Later"];
    expect(names.filter((name) => button(name).disabled)).toEqual(expected);
  });

  test("a song of one bar disables all buttons", () => {
    setup({ from: 0, to: 1 }, createSong({ bars: 1 }));
    const all = screen.getAllByRole<HTMLButtonElement>("button");
    expect(all.map(({ disabled }) => disabled)).toEqual([true, true, true, true, true]);
  });
});

describe("SongMap text", () => {
  test.each<[string, BarRange]>([
    ["Bars 3 to 4", { from: 2, to: 4 }],
    ["Bar 3", { from: 2, to: 3 }],
  ])("shows %j for %j", (text, range) => {
    setup(range);
    expect(screen.getByText(text)).toBeDefined();
  });
});

describe("SongMap strip", () => {
  test("marks the visible bars", () => {
    const { strip } = setup({ from: 2, to: 6 });
    expect(boxes(strip)).toContainEqual([25, 50]);
  });

  test("shows the notes of all tracks and of each copy of a section", () => {
    const note = { pitch: 60, start: 0, length: BAR_TICKS, velocity: 1 };
    const commands: SongCommand[] = [
      { type: "addTrack", trackId: "t", presetId: "electric-piano" },
      { type: "addTrack", trackId: "u", presetId: "electric-piano" },
      { type: "addNotes", trackId: "t", notes: [{ ...note, id: "a" }] },
      { type: "createSection", sectionId: "s", placementId: "p", trackIds: ["t"], bar: 0, bars: 1 },
      { type: "placeSection", sectionId: "s", placementId: "q", bar: 4 },
      { type: "addNotes", trackId: "u", notes: [{ ...note, id: "b", start: 6 * BAR_TICKS }] },
    ];
    const { strip } = setup({ from: 2, to: 4 }, commands.reduce(applyCommand, emptySong));
    const found = boxes(strip);
    for (const bar of [0, 4, 6]) expect(found).toContainEqual([bar * 12.5, 12.5]);
  });

  test("shows the playhead", () => {
    const { strip } = setup({ from: 0, to: 8 });
    expect(strip.contains(screen.getByTestId("playhead"))).toBe(true);
  });
});

describe("SongMap pointer", () => {
  test.each<[string, number, number, BarRange]>([
    ["to the right", 2.6, 4.3, { from: 2, to: 5 }],
    ["to the left", 4.3, 2.6, { from: 2, to: 5 }],
    ["past the right end", 6.5, 9.5, { from: 6, to: 8 }],
    ["past the left end", 1.5, -1.5, { from: 0, to: 2 }],
  ])("a drag %s gives whole bars, once, on release", (_name, start, end, expected) => {
    const { calls, strip } = setup({ from: 0, to: 8 });
    fireEvent.pointerDown(strip, pointerAt(start));
    fireEvent.pointerMove(strip, pointerAt((start + end) / 2));
    fireEvent.pointerMove(strip, pointerAt(end));
    expect(calls).toEqual([]);

    fireEvent.pointerUp(strip, pointerAt(end));
    expect(calls).toEqual([expected]);
  });

  test("a release outside the strip ends the drag", () => {
    const { calls, strip } = setup({ from: 0, to: 8 });
    fireEvent.pointerDown(strip, pointerAt(1.5));
    fireEvent.pointerMove(window, pointerAt(3.5));
    fireEvent.pointerUp(window, pointerAt(3.5));
    expect(calls).toEqual([{ from: 1, to: 4 }]);
  });

  test.each<[string, number, number]>([
    ["first", 0, 0],
    ["fourth", 3.5, 3],
    ["last", 7.9, 7],
  ])("a click on the %s bar gives that bar", (_name, position, bar) => {
    const { calls, strip } = setup({ from: 0, to: 8 });
    fireEvent.pointerDown(strip, pointerAt(position));
    fireEvent.pointerUp(strip, pointerAt(position));
    expect(calls).toEqual([{ from: bar, to: bar + 1 }]);
  });

  test("a cancelled drag gives no call, also at a later release", () => {
    const { calls, strip } = setup({ from: 0, to: 8 });
    fireEvent.pointerDown(strip, pointerAt(2.5));
    fireEvent.pointerMove(strip, pointerAt(4.5));
    fireEvent.pointerCancel(strip, pointerAt(4.5));
    fireEvent.pointerUp(strip, pointerAt(4.5));
    expect(calls).toEqual([]);
  });
});
