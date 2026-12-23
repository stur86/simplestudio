// Tests of the bar numbers above the tracks.

import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { BarRuler } from "../../src/editor/BarRuler.tsx";

afterEach(cleanup);

/** Render a ruler and read each number with its place. */
function readRuler(from: number, to: number): [text: string | null, x: string][] {
  const { container } = render(<BarRuler range={{ from, to }} />);
  return [...container.querySelectorAll<HTMLElement>(".ss-bar-ruler-number")].map((element) => [
    element.textContent,
    element.style.getPropertyValue("--ss-x"),
  ]);
}

test("shows the number of each visible bar, counted from 1, at its start", () => {
  expect(readRuler(2, 6)).toEqual([
    ["3", "0%"],
    ["4", "25%"],
    ["5", "50%"],
    ["6", "75%"],
  ]);
});

test.each([
  [16, 1],
  [17, 2],
  [32, 2],
  [33, 4],
  [64, 4],
])("shows few numbers for %i bars: one for each %i", (bars, step) => {
  const numbers = readRuler(0, bars).map(([text]) => Number(text));
  expect(numbers).toEqual(Array.from({ length: Math.ceil(bars / step) }, (_, i) => 1 + i * step));
});

test("the numbers stay on the same bars when the range moves", () => {
  // Bars 1, 5, 9 ... have a number, also if the range begins between them.
  expect(readRuler(2, 42).map(([text]) => text)?.slice(0, 2)).toEqual(["5", "9"]);
});
