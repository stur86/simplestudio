// Tests SongMap: the strip, the buttons, the ruler, and the choice of bars with a pointer.
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { BarRange } from "../../src/editor/geometry.ts";
import { SongMap } from "../../src/editor/SongMap.tsx";
import { applyCommand, createSong } from "../../src/song/commands.ts";
import type { SongCommand } from "../../src/song/commands.ts";
import { trackWith } from "../song/build.ts";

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

describe("SongMap strip", () => {
  test("marks the visible bars", () => {
    const { strip } = setup({ from: 2, to: 6 });
    expect(boxes(strip)).toContainEqual([25, 50]);
  });

  test("shows the notes of all tracks and of each copy of a section", () => {
    const note = { pitch: 60, start: 0, length: BAR_TICKS, velocity: 1 };
    const commands: SongCommand[] = [
      ...trackWith("t", "electric-piano"),
      ...trackWith("u", "electric-piano"),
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

  test.each<[string, number, BarRange, BarRange]>([
    ["puts the middle of the view there", 5.5, { from: 0, to: 2 }, { from: 5, to: 7 }],
    ["stops at the end of the song", 7.9, { from: 0, to: 4 }, { from: 4, to: 8 }],
    ["stops at the start of the song", 0.1, { from: 4, to: 7 }, { from: 0, to: 3 }],
  ])("a click outside the marked bars %s", (_name, position, range, expected) => {
    const { calls, strip } = setup(range);
    fireEvent.pointerDown(strip, pointerAt(position));
    fireEvent.pointerUp(strip, pointerAt(position + 0.02));
    expect(calls).toEqual([expected]);
  });

  test("a drag of the marked bars moves them, at each bar", () => {
    const { calls, strip } = setup({ from: 2, to: 5 });
    fireEvent.pointerDown(strip, pointerAt(3));
    for (const bar of [3.2, 3.9, 4.1, 5, 9]) fireEvent.pointerMove(window, pointerAt(bar));
    fireEvent.pointerUp(window, pointerAt(9));
    expect(calls).toEqual([{ from: 3, to: 6 }, { from: 4, to: 7 }, { from: 5, to: 8 }]);
  });

  test("a click on the marked bars does nothing", () => {
    const { calls, strip } = setup({ from: 2, to: 5 });
    fireEvent.pointerDown(strip, pointerAt(3));
    fireEvent.pointerUp(strip, pointerAt(3));
    expect(calls).toEqual([]);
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

describe("SongMap buttons", () => {
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

  test.each<[string, BarRange, BarRange]>([
    ["Later bars", { from: 0, to: 4 }, { from: 2, to: 6 }],
    ["Earlier bars", { from: 4, to: 8 }, { from: 2, to: 6 }],
    ["Later bars", { from: 3, to: 4 }, { from: 4, to: 5 }],
    ["Later bars", { from: 3, to: 7 }, { from: 4, to: 8 }],
  ])("%s moves %j to %j", (name, range, expected) => {
    const { calls } = setup(range);
    fireEvent.click(button(name));
    expect(calls).toEqual([expected]);
  });

  test.each<[BarRange, boolean, boolean]>([
    [{ from: 0, to: 4 }, true, false],
    [{ from: 2, to: 6 }, false, false],
    [{ from: 4, to: 8 }, false, true],
    [{ from: 0, to: 8 }, true, true],
  ])("at %j the ends are disabled correctly", (range, earlier, later) => {
    setup(range);
    expect([button("Earlier bars").disabled, button("Later bars").disabled]).toEqual([earlier, later]);
  });
});

describe("SongMap ruler", () => {
  const marks = () =>
    [...document.querySelectorAll<HTMLElement>(".ss-song-map-mark")].map(
      (mark) => `${mark.textContent} @ ${mark.style.getPropertyValue("--ss-x")}`,
    );

  test("shows the bar number and the time of each bar of a short song", () => {
    setup({ from: 0, to: 2 }, createSong({ bars: 4, tempo: 120, beatsPerBar: 4 }));
    expect(marks()).toEqual(["1 0:00 @ 0%", "2 0:02 @ 25%", "3 0:04 @ 50%", "4 0:06 @ 75%"]);
  });

  test("shows fewer marks in a long song, and minutes", () => {
    setup({ from: 0, to: 8 }, createSong({ bars: 64, tempo: 60, beatsPerBar: 4 }));
    expect(marks()).toHaveLength(16);
    expect(marks()[5]).toBe("21 1:20 @ 31.25%");
  });
});
