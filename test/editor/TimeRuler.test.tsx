// Tests TimeRuler: the bar numbers, the start marker, the loop, and the pointer actions that set both.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { BarRange } from "../../src/editor/geometry.ts";
import { TimeRuler, type TimeRulerProps } from "../../src/editor/TimeRuler.tsx";
import { createSong } from "../../src/song/commands.ts";

afterEach(cleanup);

const BEAT = 24;
const BAR = 4 * BEAT;

// The view starts neither at 0 px nor at the first bar, so code that ignores one of them fails.
const LEFT = 50;
const BAR_WIDTH = 100;
const RANGE: BarRange = { from: 2, to: 6 };
const SONG = createSong({ bars: 8 });

/** Render the ruler with a layout of 100 px for each bar, and record its calls. */
function setUp(changes: Partial<TimeRulerProps> = {}) {
  const onStart = mock((_tick: number) => {});
  const onLoop = mock((_loop: BarRange) => {});
  const props = { song: SONG, range: RANGE, startTick: 0, loop: null, onStart, onLoop, ...changes };
  render(<TimeRuler {...props} />);
  const ruler = screen.getByTestId("time-ruler");
  const width = (props.range.to - props.range.from) * BAR_WIDTH;
  ruler.getBoundingClientRect = () => new DOMRect(LEFT, 0, width, 30);
  return { ruler, onStart, onLoop };
}

/** Give a primary pointer at a place in bars of the song: 2.5 is the middle of bar index 2. */
function at(bar: number, extraPx = 0) {
  const clientX = LEFT + (bar - RANGE.from) * BAR_WIDTH + extraPx;
  return { pointerId: 1, button: 0, clientX, clientY: 15 };
}

/** Press at one place and move to another one, without a release. */
function startDrag(ruler: HTMLElement, from: number, to: number): void {
  fireEvent.pointerDown(ruler, at(from));
  fireEvent.pointerMove(ruler, at(to));
}

/** Read the place of the loop in percent, or null if it is not there. */
function loopBox(): [x: number, width: number] | null {
  const style = screen.queryByTestId("loop-marker")?.style;
  if (!style) return null;
  return [parseFloat(style.getPropertyValue("--ss-x")), parseFloat(style.getPropertyValue("--ss-w"))];
}

describe("TimeRuler content", () => {
  test.each([
    [1, 1],
    [16, 1],
    [17, 2],
    [64, 4],
  ])("%i bars have a number for each %i", (bars, step) => {
    const { ruler } = setUp({ song: createSong({ bars }), range: { from: 0, to: bars } });
    const numbers = [...ruler.querySelectorAll(".ss-time-ruler-number")].map(({ textContent }) => Number(textContent));
    expect(numbers).toEqual(Array.from({ length: Math.ceil(bars / step) }, (_, i) => 1 + i * step));
  });

  test("shows the given playhead", () => {
    const { ruler } = setUp({ playhead: <i data-testid="playhead" /> });
    expect(ruler.contains(screen.getByTestId("playhead"))).toBe(true);
  });
});

describe("TimeRuler start marker", () => {
  test.each([
    ["at the start of the range", 2 * BAR, 0],
    ["inside the range", 3 * BAR + 2 * BEAT, 37.5],
  ])("is in its place %s", (_name, startTick, x) => {
    setUp({ startTick });
    const marker = screen.getByTestId("start-marker");
    expect(marker.classList.contains("ss-time-ruler-start")).toBe(true);
    expect(marker.style.getPropertyValue("--ss-x")).toEndWith("%");
    expect(parseFloat(marker.style.getPropertyValue("--ss-x"))).toBeCloseTo(x, 6);
  });

  test.each([
    ["before the range", 2 * BAR - 1],
    ["at the end of the range", 6 * BAR],
  ])("is not there if the start is %s", (_name, startTick) => {
    setUp({ startTick });
    expect(screen.queryByTestId("start-marker")).toBeNull();
  });
});

describe("TimeRuler loop", () => {
  test.each<[string, BarRange, [number, number]]>([
    ["all of a loop in the range", { from: 3, to: 5 }, [25, 50]],
    ["the end of a loop that starts before the range", { from: 0, to: 3 }, [0, 25]],
    ["the start of a loop that ends after the range", { from: 5, to: 8 }, [75, 25]],
    ["the middle of a loop that is longer than the range", { from: 0, to: 8 }, [0, 100]],
  ])("shows %s", (_name, loop, box) => {
    setUp({ loop });
    const marker = screen.getByTestId("loop-marker");
    expect(marker.classList.contains("ss-time-ruler-loop")).toBe(true);
    expect(marker.style.getPropertyValue("--ss-x")).toEndWith("%");
    expect(marker.style.getPropertyValue("--ss-w")).toEndWith("%");
    expect(loopBox()).toEqual(box);
  });

  test.each<[string, BarRange | null]>([
    ["there is no loop", null],
    ["the loop ends where the range starts", { from: 0, to: 2 }],
    ["the loop starts where the range ends", { from: 6, to: 8 }],
  ])("shows nothing if %s", (_name, loop) => {
    setUp({ loop });
    expect(loopBox()).toBeNull();
  });
});

describe("TimeRuler press", () => {
  test.each([
    ["exactly on a beat", 3.25, 3 * BAR + BEAT],
    ["just before the next beat", 3.49, 3 * BAR + BEAT],
    ["at the left edge", 2, 2 * BAR],
  ])("%s calls onStart with the beat at or before it", (_name, bar, tick) => {
    const { ruler, onStart, onLoop } = setUp();
    fireEvent.pointerDown(ruler, at(bar));
    fireEvent.pointerUp(ruler, at(bar));
    expect(onStart.mock.calls).toEqual([[tick]]);
    expect(onLoop).not.toHaveBeenCalled();
  });

  test("uses the bar length of the song", () => {
    const { ruler, onStart } = setUp({ song: createSong({ bars: 8, beatsPerBar: 3 }) });
    fireEvent.pointerDown(ruler, at(3.5));
    fireEvent.pointerUp(ruler, at(3.5));
    // The middle of a bar of 3 beats is in its second beat.
    expect(onStart.mock.calls).toEqual([[3 * 3 * BEAT + BEAT]]);
  });

  test.each([3, -3])("a movement of %i px is not a drag", (px) => {
    const loop = { from: 4, to: 6 };
    const { ruler, onStart, onLoop } = setUp({ loop });
    fireEvent.pointerDown(ruler, at(3.4));
    fireEvent.pointerMove(ruler, at(3.4, px));
    expect(loopBox()).toEqual([50, 50]);
    fireEvent.pointerUp(ruler, at(3.4, px));
    expect(onStart.mock.calls).toEqual([[3 * BAR + BEAT]]);
    expect(onLoop).not.toHaveBeenCalled();
  });
});

describe("TimeRuler drag", () => {
  test.each([4, -4])("a movement of %i px in one bar marks this bar", (px) => {
    const { ruler, onStart, onLoop } = setUp();
    fireEvent.pointerDown(ruler, at(3.5));
    fireEvent.pointerMove(ruler, at(3.5, px));
    fireEvent.pointerUp(ruler, at(3.5, px));
    expect(onLoop.mock.calls).toEqual([[{ from: 3, to: 4 }]]);
    expect(onStart).not.toHaveBeenCalled();
  });

  test.each<[string, number, number, BarRange]>([
    ["to the right", 3.5, 5.5, { from: 3, to: 6 }],
    ["to the left", 5.5, 3.5, { from: 3, to: 6 }],
    ["past the right edge of the view", 4.5, 6.5, { from: 4, to: 7 }],
    ["past the left edge of the view", 3.5, 1.5, { from: 1, to: 4 }],
    ["past the end of the song", 4.5, 20.5, { from: 4, to: 8 }],
    ["past the start of the song", 3.5, -10.5, { from: 0, to: 4 }],
  ])("%s calls onLoop once, on release, with both end bars", (_name, from, to, expected) => {
    const { ruler, onStart, onLoop } = setUp();
    startDrag(ruler, from, to);
    expect(onLoop).not.toHaveBeenCalled();
    fireEvent.pointerUp(ruler, at(to));
    expect(onLoop.mock.calls).toEqual([[expected]]);
    expect(onStart).not.toHaveBeenCalled();
  });

  test("shows the new loop in place of the old one, and follows the pointer", () => {
    const { ruler } = setUp({ loop: { from: 2, to: 3 } });
    startDrag(ruler, 3.5, 4.5);
    // A second marker would make the query of loopBox fail.
    expect(loopBox()).toEqual([25, 50]);
    fireEvent.pointerMove(ruler, at(5.5));
    expect(loopBox()).toEqual([25, 75]);
  });

  test.each<[string, (ruler: HTMLElement) => void]>([
    ["Escape", (ruler) => void fireEvent.keyDown(ruler, { key: "Escape" })],
    ["pointer cancel", (ruler) => void fireEvent.pointerCancel(ruler, at(4.5))],
  ])("%s ends it without a call and shows the old loop", (_name, stop) => {
    const { ruler, onStart, onLoop } = setUp({ loop: { from: 2, to: 3 } });
    startDrag(ruler, 3.5, 4.5);
    expect(loopBox()).toEqual([25, 50]);
    stop(ruler);
    expect(loopBox()).toEqual([0, 25]);
    fireEvent.pointerMove(ruler, at(5.5));
    fireEvent.pointerUp(ruler, at(5.5));
    expect(loopBox()).toEqual([0, 25]);
    expect(onLoop).not.toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
  });
});

test.each([1, 2])("TimeRuler ignores a press and a drag with button %i", (button) => {
  const { ruler, onStart, onLoop } = setUp();
  for (const end of [3.5, 5.5]) {
    fireEvent.pointerDown(ruler, { ...at(3.5), button });
    fireEvent.pointerMove(ruler, { ...at(end), button: -1 });
    fireEvent.pointerUp(ruler, { ...at(end), button });
  }
  expect(onStart).not.toHaveBeenCalled();
  expect(onLoop).not.toHaveBeenCalled();
});
