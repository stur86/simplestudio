// Tests the choice of a sound: the marked preset, the example note, the search and the ways to finish.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EngineProvider } from "../../src/applets/EngineContext.tsx";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { getPreset } from "../../src/instruments/catalogue.ts";
import { createInstrument, resolvePatch } from "../../src/instruments/instrument.ts";
import { SoundDialog } from "../../src/studio/SoundDialog.tsx";

// Two presets of one category, so that both are visible when one is marked.
const FIRST = getPreset("sub-bass");
const OTHER = getPreset("round-bass");

afterEach(cleanup);

/** Show the dialog with a silent engine. */
function setUp(presetId: string | null = FIRST.id) {
  const engine = createFakeEngine();
  const onUse = mock((_presetId: string) => {});
  const onClose = mock(() => {});
  render(
    <EngineProvider engine={engine}>
      <SoundDialog title="Change sound" presetId={presetId} onUse={onUse} onClose={onClose} />
    </EngineProvider>,
  );
  return { engine, onUse, onClose };
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

function useButton(): HTMLButtonElement {
  return button("Use this sound");
}

function searchField(): HTMLElement {
  return screen.getByRole("searchbox", { name: "Search instruments" });
}

function search(value: string): void {
  fireEvent.change(searchField(), { target: { value } });
}

/** The names of the marked presets. */
function marked(): (string | null)[] {
  return screen.queryAllByRole("button", { pressed: true }).map((found) => found.textContent);
}

/** Send all the click events that a browser sends for a double click. */
function doubleClick(element: Element): void {
  fireEvent.click(element, { detail: 1 });
  fireEvent.click(element, { detail: 2 });
  fireEvent.doubleClick(element, { detail: 2 });
}

describe("SoundDialog at first", () => {
  test("is an open dialog with the title as its name", () => {
    setUp();
    expect(screen.getByRole<HTMLDialogElement>("dialog", { name: "Change sound" }).open).toBe(true);
  });

  test("marks the given preset, and the user can use it", () => {
    const { onUse } = setUp();
    expect(marked()).toEqual([FIRST.name]);
    expect(useButton().disabled).toBe(false);
    fireEvent.click(useButton());
    expect(onUse.mock.calls).toEqual([[FIRST.id]]);
  });

  test("marks nothing for null, and the use button is disabled", () => {
    const { onUse } = setUp(null);
    expect(marked()).toEqual([]);
    expect(useButton().disabled).toBe(true);
    fireEvent.click(useButton());
    expect(onUse).not.toHaveBeenCalled();
  });

  test("plays nothing and calls nothing", () => {
    const { engine, onUse, onClose } = setUp();
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(engine.notes).toEqual([]);
    expect(onUse).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("SoundDialog when the user clicks a preset", () => {
  test("marks only that preset, and does not use it yet", () => {
    const { onUse, onClose } = setUp();
    fireEvent.click(button(OTHER.name));
    expect(marked()).toEqual([OTHER.name]);
    expect(onUse).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test("plays the example note of that preset, with the controls of the preset", () => {
    const { engine } = setUp();
    fireEvent.click(button(OTHER.name));
    expect(engine.notes).toHaveLength(1);
    const played = engine.notes[0]!;
    expect(played.patch).toEqual(resolvePatch(createInstrument("any", OTHER.id)));
    expect(played.note.pitch).toBe(OTHER.auditionPitch);
    expect(played.released).not.toBeNull();
  });

  test("plays also the preset that is already marked", () => {
    const { engine } = setUp();
    fireEvent.click(button(FIRST.name));
    expect(engine.notes).toHaveLength(1);
    expect(marked()).toEqual([FIRST.name]);
  });

  test("the use button then gives the clicked preset, once", () => {
    const { onUse, onClose } = setUp();
    fireEvent.click(button(OTHER.name));
    fireEvent.click(useButton());
    expect(onUse.mock.calls).toEqual([[OTHER.id]]);
    // The parent closes the dialog.
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLDialogElement>("dialog").open).toBe(true);
  });
});

describe("SoundDialog search", () => {
  test("finds a preset, which the user can then mark and use", () => {
    const { engine, onUse } = setUp(null);
    search(OTHER.name);
    expect(screen.queryByRole("button", { name: FIRST.name })).toBeNull();
    expect(engine.notes).toEqual([]);
    fireEvent.click(button(OTHER.name));
    expect(marked()).toEqual([OTHER.name]);
    expect(useButton().disabled).toBe(false);
    fireEvent.click(useButton());
    expect(onUse.mock.calls).toEqual([[OTHER.id]]);
  });
});

describe("SoundDialog double click", () => {
  test.each([
    ["a marked", FIRST.id],
    ["another", OTHER.id],
  ])("on %s preset uses it once", (_name, presetId) => {
    const { onUse, onClose } = setUp();
    doubleClick(button(getPreset(presetId).name));
    expect(onUse.mock.calls).toEqual([[presetId]]);
    expect(onClose).not.toHaveBeenCalled();
  });

  test("uses a preset also when none was marked", () => {
    const { onUse } = setUp(null);
    search(OTHER.name);
    doubleClick(button(OTHER.name));
    expect(onUse.mock.calls).toEqual([[OTHER.id]]);
  });

  test("on a section header, a category or the search field uses nothing", () => {
    const { onUse } = setUp();
    doubleClick(screen.getByRole("button", { name: /^Organ \(\d+\)$/ }));
    doubleClick(button("Organ"));
    doubleClick(searchField());
    expect(onUse).not.toHaveBeenCalled();
  });
});

describe("SoundDialog without a choice", () => {
  test("Cancel calls onClose once and does not use the marked preset", () => {
    const { onUse, onClose } = setUp();
    fireEvent.click(button("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onUse).not.toHaveBeenCalled();
  });

  test("Escape calls onClose once", () => {
    const { onUse, onClose } = setUp();
    fireEvent.keyDown(searchField(), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onUse).not.toHaveBeenCalled();
  });
});
