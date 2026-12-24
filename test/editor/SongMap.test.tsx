// Tests SongMap: the strip, the buttons, the ruler, and the choice of bars with a pointer.
import { afterEach, describe, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import type { BarRange } from "../../src/editor/geometry.ts";
import { SongMap } from "../../src/editor/SongMap.tsx";
import { createSong } from "../../src/song/commands.ts";

afterEach(cleanup);

const BARS = 8;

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
      renderPlayhead={(shown) => <i data-testid="playhead">{`${shown.from}-${shown.to}`}</i>}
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

  test("shows the playhead", () => {
    const { strip } = setup({ from: 0, to: 8 });
    expect(strip.contains(screen.getByTestId("playhead"))).toBe(true);
    expect(screen.getByTestId("playhead").textContent).toBe("0-8");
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

describe("SongMap of a long song", () => {
  const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
  const disabled = () => [button("Earlier bars").disabled, button("Later bars").disabled];
  /** The bars on the map, as "from-to". */
  const shown = () => screen.getByTestId("playhead").textContent;

  /** Show the map in a parent that keeps the visible bars. */
  function setupLong(first: BarRange, bars = 72) {
    const song = createSong({ bars });
    let range = first;
    let show: (next: BarRange) => void = () => {};
    function Parent() {
      const [current, setCurrent] = useState(first);
      range = current;
      show = setCurrent;
      return (
        <SongMap
          song={song}
          range={current}
          onRange={setCurrent}
          renderPlayhead={(on) => <i data-testid="playhead">{`${on.from}-${on.to}`}</i>}
        />
      );
    }
    render(<Parent />);
    const strip = screen.getByTestId("song-map");
    // 10 pixels for each of the 32 bars.
    strip.getBoundingClientRect = () => new DOMRect(LEFT, 0, 320, 40);
    return { strip, range: () => range, show: (next: BarRange) => act(() => show(next)) };
  }

  test("a song that fits on the map has no use for the buttons", () => {
    setup({ from: 2, to: 4 });
    expect(shown()).toBe("0-8");
    expect(disabled()).toEqual([true, true]);
  });

  test("the buttons move the map and the visible bars together, up to the ends", () => {
    const { range } = setupLong({ from: 4, to: 8 });
    expect(shown()).toBe("0-32");
    expect(disabled()).toEqual([true, false]);
    fireEvent.click(button("Later bars"));
    expect([shown(), range()]).toEqual(["16-48", { from: 20, to: 24 }]);
    expect(disabled()).toEqual([false, false]);
    fireEvent.click(button("Later bars"));
    fireEvent.click(button("Later bars"));
    expect([shown(), range()]).toEqual(["40-72", { from: 44, to: 48 }]);
    expect(disabled()).toEqual([false, true]);
    fireEvent.click(button("Earlier bars"));
    expect([shown(), range()]).toEqual(["24-56", { from: 28, to: 32 }]);
  });

  test("the map moves only as far as necessary to show the visible bars", () => {
    const { show } = setupLong({ from: 0, to: 8 });
    show({ from: 20, to: 28 });
    expect(shown()).toBe("0-32");
    show({ from: 28, to: 36 });
    expect(shown()).toBe("4-36");
    show({ from: 2, to: 10 });
    expect(shown()).toBe("2-34");
  });

  test("the pointer works on the bars that the map shows, and does not move the map", () => {
    const { strip, range } = setupLong({ from: 40, to: 44 });
    expect(shown()).toBe("12-44");
    const at = (x: number) => ({ pointerId: 1, button: 0, clientX: LEFT + x });
    fireEvent.pointerDown(strip, at(5));
    fireEvent.pointerUp(strip, at(5));
    expect([shown(), range()]).toEqual(["12-44", { from: 12, to: 16 }]);
    fireEvent.pointerDown(strip, at(20));
    fireEvent.pointerMove(window, at(900));
    fireEvent.pointerUp(window, at(900));
    expect([shown(), range()]).toEqual(["12-44", { from: 40, to: 44 }]);
    fireEvent.pointerDown(strip, at(105));
    fireEvent.pointerMove(window, at(125));
    fireEvent.pointerUp(window, at(125));
    expect(range()).toEqual({ from: 22, to: 25 });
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

  test("shows fewer marks for 32 bars, from the first even place, and minutes", () => {
    setup({ from: 37, to: 41 }, createSong({ bars: 64, tempo: 60, beatsPerBar: 4 }));
    // The map shows the bars from 9 to 41.
    expect(marks()).toHaveLength(16);
    expect(marks()[0]).toBe("11 0:40 @ 3.125%");
    expect(marks()[5]).toBe("21 1:20 @ 34.375%");
  });
});
