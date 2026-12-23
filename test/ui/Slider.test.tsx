// Tests Slider: position from value, value from position, exact ends, visible text, format and disabled.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Slider, type SliderProps } from "../../src/ui/Slider.tsx";

afterEach(cleanup);

const CURVES = ["linear", "cubic"] as const;

function makeProps(changes: Partial<SliderProps> = {}): SliderProps {
  return { label: "Attack", min: 0, max: 1, value: 0.5, onChange: () => {}, ...changes };
}

function getInput(): HTMLInputElement {
  return screen.getByLabelText<HTMLInputElement>("Attack", { selector: "input" });
}

/** Render a slider, move it to `position`, and return the value that it reports. */
function valueAfterMove(position: number, changes: Partial<SliderProps>): number {
  const onChange = mock((_value: number) => {});
  render(<Slider {...makeProps({ ...changes, onChange })} />);
  fireEvent.change(getInput(), { target: { value: String(position) } });
  expect(onChange).toHaveBeenCalledTimes(1);
  return onChange.mock.calls[0]![0];
}

describe("Slider input", () => {
  test("is a native range input from 0 to 1000 in steps of 1, with the label as its name", () => {
    render(<Slider {...makeProps()} />);
    const input = getInput();
    expect(input.type).toBe("range");
    expect(input.min).toBe("0");
    expect(input.max).toBe("1000");
    expect(input.step).toBe("1");
    expect(input.getAttribute("aria-label")).toBe("Attack");
  });

  test.each([
    [true, true],
    [false, false],
    [undefined, false],
  ])("with disabled = %p, the input has disabled = %p", (disabled, expected) => {
    render(<Slider {...makeProps({ disabled })} />);
    expect(getInput().disabled).toBe(expected);
  });
});

describe("Slider position from value", () => {
  // The range -1..3 shows that min is subtracted and that the span is used.
  test.each([
    [undefined, 0, 250],
    ["linear", -1, 0],
    ["linear", 0, 250],
    ["linear", 3, 1000],
    ["cubic", -1, 0],
    ["cubic", -0.968, 200],
    ["cubic", -0.5, 500],
    ["cubic", 3, 1000],
  ] as const)("curve %p puts value %p of -1..3 at position %p", (curve, value, position) => {
    render(<Slider {...makeProps({ min: -1, max: 3, value, curve })} />);
    expect(Number(getInput().value)).toBeCloseTo(position, 6);
  });

  test("follows a new value from the parent", () => {
    const { rerender } = render(<Slider {...makeProps({ value: 0.25 })} />);
    rerender(<Slider {...makeProps({ value: 0.75 })} />);
    expect(Number(getInput().value)).toBeCloseTo(750, 6);
    expect(getInput().getAttribute("aria-valuetext")).toBe("0.75");
  });
});

describe("Slider value from position", () => {
  test.each([
    [undefined, 250, 0],
    ["linear", 250, 0],
    ["linear", 750, 2],
    ["cubic", 200, -0.968],
    ["cubic", 500, -0.5],
  ] as const)("curve %p changes position %p to value %p of -1..3", (curve, position, value) => {
    expect(valueAfterMove(position, { min: -1, max: 3, value: 1, curve })).toBeCloseTo(value, 10);
  });

  // MIN + (MAX - MIN) is not equal to MAX in floating point, so the plain formula misses the end.
  const MIN = 0.2;
  const MAX = 0.9;

  test.each(CURVES)("curve %p gives exactly min at position 0", (curve) => {
    expect(valueAfterMove(0, { min: MIN, max: MAX, value: 0.5, curve })).toBe(MIN);
  });

  test.each(CURVES)("curve %p gives exactly max at position 1000", (curve) => {
    expect(valueAfterMove(1000, { min: MIN, max: MAX, value: 0.5, curve })).toBe(MAX);
  });
});

describe("Slider text", () => {
  test("shows the label and the value with 2 decimals by default", () => {
    const { container } = render(<Slider {...makeProps({ value: 0.5 })} />);
    expect(container.textContent).toContain("Attack");
    expect(container.textContent).toContain("0.50");
    expect(getInput().getAttribute("aria-valuetext")).toBe("0.50");
  });

  test("uses the given format for the visible text and for aria-valuetext", () => {
    const format = (value: number) => `${value * 1000} ms`;
    const { container } = render(<Slider {...makeProps({ value: 0.25, format })} />);
    expect(container.textContent).toContain("250 ms");
    expect(getInput().getAttribute("aria-valuetext")).toBe("250 ms");
  });
});
