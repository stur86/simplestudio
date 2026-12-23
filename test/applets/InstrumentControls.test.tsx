// Tests InstrumentControls: groups and their order, the value and report of each control, and the disabled rules.
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { InstrumentControls, type ControlGroup } from "../../src/applets/InstrumentControls.tsx";
import { CONTROL_LIMITS, type Controls } from "../../src/instruments/model.ts";

afterEach(cleanup);

/** Values that enable every control. No slider is at a position that a test moves it to. */
const CONTROLS: Readonly<Controls> = {
  attack: 0.5,
  decay: 1,
  sustain: 0.6,
  release: 1,
  brightness: 0.1,
  vibratoDepth: 0.5,
  vibratoRate: 5,
  vibratoDelay: 1,
  arpeggio: "major",
  arpeggioRate: 12,
};

/** Label, key and curve of each slider. */
const SLIDERS = [
  ["Attack", "attack", "cubic"],
  ["Decay", "decay", "cubic"],
  ["Sustain", "sustain", "linear"],
  ["Release", "release", "cubic"],
  ["Brightness", "brightness", "linear"],
  ["Vibrato depth", "vibratoDepth", "linear"],
  ["Vibrato rate", "vibratoRate", "linear"],
  ["Vibrato delay", "vibratoDelay", "linear"],
  ["Arpeggio speed", "arpeggioRate", "linear"],
] as const;

const ARPEGGIO_OPTIONS = [
  ["Off", "off"],
  ["Octave", "octave"],
  ["Fifth", "fifth"],
  ["Major", "major"],
  ["Minor", "minor"],
  ["Sus4", "sus4"],
] as const;

/** Render the controls and record the calls of onChange. */
function setup(changes: Partial<Controls> = {}, groups?: readonly ControlGroup[]) {
  const calls: Partial<Controls>[] = [];
  const element = (next: Partial<Controls>) => (
    <InstrumentControls
      controls={{ ...CONTROLS, ...next }}
      onChange={(change) => calls.push(change)}
      groups={groups}
    />
  );
  const { container, rerender } = render(element(changes));
  return { calls, container, update: (next: Partial<Controls>) => rerender(element(next)) };
}

function getSlider(label: string): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("slider", { name: label });
}

function getPattern(): HTMLSelectElement {
  return screen.getByRole<HTMLSelectElement>("combobox", { name: "Arpeggio pattern" });
}

/** The legend of each fieldset, in page order. */
function legends(container: Element): (string | undefined)[] {
  return [...container.querySelectorAll("fieldset")].map((fieldset) =>
    fieldset.querySelector("legend")?.textContent?.trim(),
  );
}

/** The labels of the disabled sliders, in alphabetical order. */
function disabledSliders(): (string | null)[] {
  return screen
    .getAllByRole<HTMLInputElement>("slider")
    .filter((slider) => slider.disabled)
    .map((slider) => slider.getAttribute("aria-label"))
    .sort();
}

describe("InstrumentControls groups", () => {
  test("shows all groups in order by default", () => {
    const { container } = setup();
    expect(legends(container)).toEqual(["Envelope", "Brightness", "Vibrato", "Arpeggio"]);
  });

  test("shows only the given groups, in the fixed order", () => {
    const { container } = setup({}, ["arpeggio", "envelope"]);
    expect(legends(container)).toEqual(["Envelope", "Arpeggio"]);
  });

  test("shows no group and no control for an empty list", () => {
    const { container } = setup({}, []);
    expect(container.querySelectorAll("fieldset, input, select")).toHaveLength(0);
  });

  test.each([
    ["envelope", ["Attack", "Decay", "Release", "Sustain"], 0],
    ["brightness", ["Brightness"], 0],
    ["vibrato", ["Vibrato delay", "Vibrato depth", "Vibrato rate"], 0],
    ["arpeggio", ["Arpeggio speed"], 1],
  ] as const)("group %p has the sliders %p and %p menus", (group, sliders, menus) => {
    const { container } = setup({}, [group]);
    const labels = [...container.querySelectorAll("fieldset input")].map((input) =>
      input.getAttribute("aria-label"),
    );
    expect(labels.sort()).toEqual([...sliders]);
    expect(container.querySelectorAll("fieldset select")).toHaveLength(menus);
  });
});

describe("InstrumentControls sliders", () => {
  /** The value of a control at a slider position of 0..1. */
  function valueAt(position: number, key: keyof typeof CONTROL_LIMITS, curve: string): number {
    const { min, max } = CONTROL_LIMITS[key];
    return min + (curve === "cubic" ? position ** 3 : position) * (max - min);
  }

  test.each(SLIDERS)("%s shows the value of %s on a %s curve", (label, key, curve) => {
    setup({ [key]: valueAt(0.3, key, curve) });
    expect(Number(getSlider(label).value)).toBeCloseTo(300, 6);
  });

  test.each(SLIDERS)("%s reports only %s on a %s curve", (label, key, curve) => {
    const { calls } = setup();
    fireEvent.change(getSlider(label), { target: { value: "200" } });
    expect(calls).toHaveLength(1);
    expect(Object.keys(calls[0]!)).toEqual([key]);
    expect(calls[0]![key]).toBeCloseTo(valueAt(0.2, key, curve), 10);
  });

  test.each(SLIDERS)("%s reports the exact limits of %s at its ends", (label, key) => {
    const { calls } = setup();
    fireEvent.change(getSlider(label), { target: { value: "0" } });
    fireEvent.change(getSlider(label), { target: { value: "1000" } });
    const { min, max } = CONTROL_LIMITS[key];
    expect(calls).toEqual([{ [key]: min }, { [key]: max }]);
  });
});

describe("InstrumentControls arpeggio pattern", () => {
  test("offers the patterns in order", () => {
    setup();
    const names = [...getPattern().options].map((option) => option.textContent);
    expect(names).toEqual(ARPEGGIO_OPTIONS.map(([name]) => name));
  });

  test.each(ARPEGGIO_OPTIONS)("shows %s for the value %p", (name, arpeggio) => {
    setup({ arpeggio });
    expect(getPattern().selectedOptions[0]?.textContent).toBe(name);
  });

  test.each(ARPEGGIO_OPTIONS)("reports only the pattern when the user selects %s", (name, arpeggio) => {
    // Start from a different pattern, so that the selection is a change.
    const { calls } = setup({ arpeggio: arpeggio === "major" ? "minor" : "major" });
    const option = [...getPattern().options].find(({ textContent }) => textContent === name);
    fireEvent.change(getPattern(), { target: { value: option!.value } });
    expect(calls).toEqual([{ arpeggio }]);
  });
});

describe("InstrumentControls disabled rules", () => {
  test("enables every control when vibrato and arpeggio are on", () => {
    // The smallest step above 0 is already "on".
    setup({ vibratoDepth: 0.002 });
    expect(disabledSliders()).toEqual([]);
    expect(getPattern().disabled).toBe(false);
  });

  test("disables only vibrato rate and delay at depth 0", () => {
    setup({ vibratoDepth: 0 });
    expect(disabledSliders()).toEqual(["Vibrato delay", "Vibrato rate"]);
    expect(getPattern().disabled).toBe(false);
  });

  test("disables only arpeggio speed when the pattern is off", () => {
    setup({ arpeggio: "off" });
    expect(disabledSliders()).toEqual(["Arpeggio speed"]);
    expect(getPattern().disabled).toBe(false);
  });

  test("follows new values from the parent", () => {
    const { update } = setup({ vibratoDepth: 0, arpeggio: "off" });
    update({ vibratoDepth: 1, arpeggio: "fifth" });
    expect(disabledSliders()).toEqual([]);
  });
});
