// Tests InstrumentPicker with the real catalogue: sections, selection, search, index and the short form.
import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { InstrumentPicker, type InstrumentPickerProps } from "../../src/applets/InstrumentPicker.tsx";
import { CATEGORIES, PRESETS } from "../../src/instruments/catalogue.ts";
import { groupPresets } from "../../src/instruments/search.ts";

const NO_MATCH = "No instruments found";
const BASS = ["Round Bass", "Sub Bass", "Synth Bass", "Plucked Bass", "FM Bass"];
const ORGAN = ["Drawbar Organ", "Church Organ", "Reed Organ"];
const ALL_HEADERS = groupPresets().map((g) => `${g.category.name} (${g.presets.length})`);
const PRESET_NAMES = new Set(PRESETS.map((preset) => preset.name));

// happy-dom may not have scrollIntoView. Scrolling is not tested here.
beforeAll(() => {
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

/** Render the picker with "sub-bass" selected, and record the calls of onSelect. */
function setup(changes: Partial<InstrumentPickerProps> = {}) {
  const calls: string[] = [];
  const props: InstrumentPickerProps = {
    selected: "sub-bass",
    onSelect: (id) => calls.push(id),
    ...changes,
  };
  const view = render(<InstrumentPicker {...props} />);
  /** Render again with changed properties. */
  const update = (next: Partial<InstrumentPickerProps>) =>
    view.rerender(<InstrumentPicker {...props} {...next} />);
  return { calls, update, container: view.container };
}

/** The accessible name of a button that has no aria-labelledby. */
function nameOf(element: Element): string {
  const name = element.getAttribute("aria-label") ?? element.textContent ?? "";
  return name.replace(/\s+/g, " ").trim();
}

/** Names of the preset buttons, in document order. */
function shownPresets(): string[] {
  return screen.queryAllByRole("button").map(nameOf).filter((name) => PRESET_NAMES.has(name));
}

/** Header buttons, in document order. */
function headers(): HTMLElement[] {
  return screen.queryAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));
}

/** Category names of the open sections. */
function openSections(): string[] {
  return headers()
    .filter((h) => h.getAttribute("aria-expanded") === "true")
    .map((h) => nameOf(h).replace(/ \(\d+\)$/, ""));
}

/** The header button of a category, for any count. */
function header(category: string): HTMLElement {
  const found = headers().find((h) => nameOf(h).startsWith(`${category} (`));
  if (!found) throw new Error(`No header button for "${category}"`);
  return found;
}

function preset(name: string): HTMLElement {
  return screen.getByRole("button", { name });
}

function pressedPresets(): string[] {
  return screen.queryAllByRole("button", { pressed: true }).map(nameOf);
}

function index(): HTMLElement {
  return screen.getByRole("navigation", { name: "Categories" });
}

function searchField(): HTMLInputElement {
  return screen.getByLabelText("Search instruments", { selector: "input" });
}

function search(value: string): void {
  fireEvent.change(searchField(), { target: { value } });
}

/** Names of the presets that a query must show. */
function matches(query: string): string[] {
  return groupPresets(query).flatMap((g) => g.presets.map((p) => p.name));
}

/** The value of --ss-category that applies to an element: its own or inherited. */
function categoryColor(element: Element): string {
  for (let e: Element | null = element; e; e = e.parentElement) {
    const color = (e as HTMLElement).style.getPropertyValue("--ss-category").trim();
    if (color) return color;
  }
  return "";
}

/** The innermost elements with exactly this text. */
function elementsWithText(container: HTMLElement, text: string): Element[] {
  const same = [...container.querySelectorAll("*")].filter((e) => nameOf(e) === text);
  return same.filter((e) => !same.some((other) => other !== e && e.contains(other)));
}

describe("InstrumentPicker sections", () => {
  test("has a header button with name and count for each category, in order", () => {
    setup();
    expect(headers().map(nameOf)).toEqual(ALL_HEADERS);
    expect(ALL_HEADERS).toContain("Bass (5)");
  });

  test("opens only the section of the selected preset at first", () => {
    setup();
    expect(openSections()).toEqual(["Bass"]);
    expect(shownPresets()).toEqual(BASS);
  });

  test("opens and closes a section with its header, and does not change the others", () => {
    setup();
    fireEvent.click(header("Organ"));
    expect(openSections()).toEqual(["Organ", "Bass"]);
    expect(shownPresets()).toEqual([...ORGAN, ...BASS]);

    fireEvent.click(header("Bass"));
    expect(openSections()).toEqual(["Organ"]);
    expect(shownPresets()).toEqual(ORGAN);
  });

  test("opens the section of a new selected preset and keeps the others as they are", () => {
    const { update } = setup();
    fireEvent.click(header("Drums"));
    update({ selected: "church-organ" });
    expect(openSections()).toEqual(["Organ", "Bass", "Drums"]);
  });

  test("opens a closed section when the selection changes in that section", () => {
    const { update } = setup();
    fireEvent.click(header("Bass"));
    update({ selected: "fm-bass" });
    expect(openSections()).toEqual(["Bass"]);
  });

  test("keeps the section of the selected preset closed when the selection does not change", () => {
    const { update } = setup();
    fireEvent.click(header("Bass"));
    update({ onSelect: () => {} });
    expect(openSections()).toEqual([]);
  });

  test("gives each header the colour of its category", () => {
    setup();
    expect(headers().map(categoryColor)).toEqual(CATEGORIES.map((c) => c.color));
  });
});

describe("InstrumentPicker selection", () => {
  test("sets aria-pressed on the selected preset only, and follows its changes", () => {
    const { update } = setup();
    expect(pressedPresets()).toEqual(["Sub Bass"]);
    update({ selected: "fm-bass" });
    expect(pressedPresets()).toEqual(["FM Bass"]);
  });

  test("calls onSelect for each click, also on the selected preset", () => {
    const { calls } = setup();
    fireEvent.click(preset("FM Bass"));
    fireEvent.click(preset("Sub Bass"));
    fireEvent.click(preset("Sub Bass"));
    expect(calls).toEqual(["fm-bass", "sub-bass", "sub-bass"]);
  });

  test("does not change the selection itself after a click", () => {
    setup();
    fireEvent.click(preset("FM Bass"));
    expect(pressedPresets()).toEqual(["Sub Bass"]);
  });
});

describe("InstrumentPicker search", () => {
  test("has a field of the type search", () => {
    setup();
    expect(searchField().type).toBe("search");
  });

  test("shows only the matches, with all their sections open", () => {
    setup();
    search("GUITAR");
    expect(openSections()).toEqual(groupPresets("guitar").map((g) => g.category.name));
    expect(shownPresets()).toEqual(matches("guitar"));
    expect(shownPresets()).toContain("Nylon Guitar");
  });

  test("ignores header clicks during a search, also after the search", () => {
    setup();
    search("organ");
    fireEvent.click(header("Organ"));
    expect(openSections()).toContain("Organ");
    expect(shownPresets()).toEqual(matches("organ"));

    search("");
    expect(openSections()).toEqual(["Bass"]);
  });

  test.each([
    ["empty", ""],
    ["only spaces", "   "],
  ])("returns to the earlier open sections when the query becomes %s", (_name, blank) => {
    setup();
    fireEvent.click(header("Bass"));
    fireEvent.click(header("Drums"));
    search("guitar");
    search(blank);
    expect(headers().map(nameOf)).toEqual(ALL_HEADERS);
    expect(openSections()).toEqual(["Drums"]);
  });

  test("opens the section of a preset that was selected during the search", () => {
    const { update } = setup();
    search("church");
    update({ selected: "church-organ" });
    search("");
    expect(openSections()).toEqual(["Organ", "Bass"]);
  });

  test("shows a text when there is no match, and only then", () => {
    setup();
    expect(screen.queryByText(NO_MATCH)).toBeNull();
    search("zzz");
    expect(screen.getByText(NO_MATCH)).toBeDefined();
    expect(headers()).toEqual([]);
    expect(shownPresets()).toEqual([]);
  });
});

describe("InstrumentPicker index", () => {
  function indexNames(): string[] {
    return within(index()).getAllByRole("button").map(nameOf);
  }

  test("has one button for each category, with its colour", () => {
    setup();
    expect(indexNames()).toEqual(CATEGORIES.map((c) => c.name));
    expect(within(index()).getAllByRole("button").map(categoryColor)).toEqual(
      CATEGORIES.map((c) => c.color),
    );
  });

  test("keeps all its buttons during a search", () => {
    setup();
    search("zzz");
    expect(indexNames()).toEqual(CATEGORIES.map((c) => c.name));
  });

  test("opens the section of the category, and does not close it on a second click", () => {
    setup();
    const organ = within(index()).getByRole("button", { name: "Organ" });
    fireEvent.click(organ);
    expect(openSections()).toEqual(["Organ", "Bass"]);
    fireEvent.click(organ);
    expect(openSections()).toEqual(["Organ", "Bass"]);
  });

  test("clears the search and opens the section on a click", () => {
    setup();
    search("guitar");
    fireEvent.click(within(index()).getByRole("button", { name: "Organ" }));
    expect(searchField().value).toBe("");
    expect(headers().map(nameOf)).toEqual(ALL_HEADERS);
    expect(openSections()).toEqual(["Organ", "Bass"]);
  });
});

describe("InstrumentPicker with allowed presets", () => {
  const BASS_IDS = ["round-bass", "sub-bass", "synth-bass", "plucked-bass", "fm-bass"];
  const ORGAN_IDS = ["drawbar-organ", "church-organ", "reed-organ"];
  const EIGHT = [...BASS_IDS, ...ORGAN_IDS];
  const NINE = [...EIGHT, "kick"];

  test("with 9 presets, has search, index and header buttons for these presets only", () => {
    setup({ allowed: NINE });
    expect(searchField()).toBeDefined();
    expect(within(index()).getAllByRole("button").map(nameOf)).toEqual(["Organ", "Bass", "Drums"]);
    expect(headers().map(nameOf)).toEqual(["Organ (3)", "Bass (5)", "Drums (1)"]);
    expect(openSections()).toEqual(["Bass"]);
  });

  test("searches only in the allowed presets, and keeps the search when few match", () => {
    setup({ allowed: NINE });
    search("church");
    expect(shownPresets()).toEqual(["Church Organ"]);
    expect(searchField().value).toBe("church");
    search("flute");
    expect(screen.getByText(NO_MATCH)).toBeDefined();
  });

  test.each([
    ["8 presets", EIGHT],
    ["8 presets and an unknown id", [...EIGHT, "no-such-preset"]],
  ])("with %s, shows all of them without search and index", (_name, allowed) => {
    setup({ allowed });
    expect(shownPresets()).toEqual([...ORGAN, ...BASS]);
    expect(screen.queryByLabelText("Search instruments")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  test("in the short form, headers are coloured plain text and presets are the only buttons", () => {
    const { container } = setup({ allowed: EIGHT });
    expect(screen.getAllByRole("button")).toHaveLength(8);
    for (const [text, id] of [["Organ (3)", "organ"], ["Bass (5)", "bass"]] as const) {
      const found = elementsWithText(container, text);
      expect(found).toHaveLength(1);
      expect(categoryColor(found[0]!)).toBe(CATEGORIES.find((c) => c.id === id)!.color);
    }
  });

  test("in the short form, shows the selected preset and calls onSelect", () => {
    const { calls } = setup({ allowed: EIGHT });
    expect(pressedPresets()).toEqual(["Sub Bass"]);
    fireEvent.click(preset("Reed Organ"));
    expect(calls).toEqual(["reed-organ"]);
  });

  test("with an empty list, shows only the text for no match", () => {
    setup({ allowed: [] });
    expect(screen.getByText(NO_MATCH)).toBeDefined();
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.queryByLabelText("Search instruments")).toBeNull();
  });
});
