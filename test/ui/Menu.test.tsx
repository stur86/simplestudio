// Tests of the menu that opens at a place in the window.

import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { Menu, type MenuItem } from "../../src/ui/Menu.tsx";

afterEach(cleanup);

/** Send all the events of one mouse press. */
function press(element: Element) {
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
  fireEvent.pointerUp(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
}

/** Press a key where the focus is. As in a browser, Enter and Space click a button unless a handler prevents it. */
function pressKey(key: string) {
  const target = document.activeElement ?? document.body;
  const isButton = target instanceof HTMLButtonElement;
  const downAllowed = fireEvent.keyDown(target, { key });
  if (downAllowed && isButton && key === "Enter") fireEvent.click(target);
  const upAllowed = fireEvent.keyUp(target, { key });
  if (downAllowed && upAllowed && isButton && key === " ") fireEvent.click(target);
}

/** The item with this accessible name. */
const item = (name: string) => screen.getByRole<HTMLButtonElement>("menuitem", { name });

/** A page with a button that opens the menu, and a parent that removes it on close. */
function Page(props: { items: readonly MenuItem[]; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const close = () => {
    props.onClose();
    setOpen(false);
  };
  return (
    <div>
      <button onClick={() => setOpen(true)}>Opener</button>
      <p>Outside</p>
      {open && <Menu items={props.items} position={{ x: 40, y: 60 }} label="Actions" onClose={close} />}
    </div>
  );
}

/** Open the menu from a button that has the focus. `log` keeps the order of the calls. */
function openMenu(items?: readonly MenuItem[]) {
  const log: string[] = [];
  const entry = (label: string, disabled = false): MenuItem => ({ label, disabled, run: () => log.push(label) });
  const defaults = [
    entry("Off first", true),
    entry("Cut"),
    "separator" as const,
    entry("Off middle", true),
    entry("Copy"),
    entry("Paste"),
    entry("Off last", true),
  ];
  render(<Page items={items ?? defaults} onClose={() => log.push("close")} />);
  const opener = screen.getByText("Opener");
  opener.focus();
  fireEvent.click(opener);
  return { log, opener, menu: screen.getByRole("menu", { name: "Actions" }) };
}

describe("Menu: content", () => {
  test("shows the items and the separators in order", () => {
    const { menu } = openMenu();
    const lines = [...menu.querySelectorAll("[role=menuitem], [role=separator]")];
    const names = ["Off first", "Cut", "Off middle", "Copy", "Paste", "Off last"];
    const expected: Element[] = names.map(item);
    expected.splice(2, 0, screen.getByRole("separator"));
    expect(lines).toEqual(expected);
  });

  test("an item with a checked value is a checkbox item", () => {
    openMenu([
      { label: "Loop", checked: true, run: () => {} },
      { label: "Snap", checked: false, run: () => {} },
      { label: "Plain", run: () => {} },
    ]);
    const state = (name: string) => screen.getByRole("menuitemcheckbox", { name }).getAttribute("aria-checked");
    expect(state("Loop")).toBe("true");
    expect(state("Snap")).toBe("false");
    expect(screen.getAllByRole("menuitem")).toEqual([item("Plain")]);
  });

  test("shows the shortcut but keeps it out of the accessible name", () => {
    const { menu } = openMenu([{ label: "Duplicate", shortcut: "Shift+D", run: () => {} }]);
    expect(menu.textContent).toContain("Shift+D");
    expect(item("Duplicate").getAttribute("aria-keyshortcuts")).toBe("Shift+D");
  });

  test("only disabled items have the disabled attribute", () => {
    openMenu();
    expect(item("Off first").disabled).toBe(true);
    expect(item("Cut").disabled).toBe(false);
  });
});

describe("Menu: position", () => {
  test("puts the position in the CSS variables, in px", () => {
    const { menu } = openMenu();
    expect(menu.style.getPropertyValue("--ss-x")).toBe("40px");
    expect(menu.style.getPropertyValue("--ss-y")).toBe("60px");
  });

  test("moves into the window when it would go outside", () => {
    const size = { width: 200, height: 100 };
    const pixels = (element: HTMLElement, name: string) => parseFloat(element.style.getPropertyValue(name)) || 0;
    // happy-dom has no layout: give each element one size, at the place that its variables tell.
    const fakes = [
      spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        return new DOMRect(pixels(this, "--ss-x"), pixels(this, "--ss-y"), size.width, size.height);
      }),
      spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(size.width),
      spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(size.height),
    ];
    try {
      const position = { x: window.innerWidth - 10, y: window.innerHeight - 10 };
      render(<Menu items={[{ label: "Cut", run: () => {} }]} position={position} label="Corner" onClose={() => {}} />);
      const menu = screen.getByRole("menu", { name: "Corner" });
      const x = pixels(menu, "--ss-x");
      const y = pixels(menu, "--ss-y");
      expect(x).toBeGreaterThan(0);
      expect(x + size.width).toBeLessThanOrEqual(window.innerWidth);
      expect(y).toBeGreaterThan(0);
      expect(y + size.height).toBeLessThanOrEqual(window.innerHeight);
    } finally {
      for (const fake of fakes) fake.mockRestore();
    }
  });
});

describe("Menu: moving with the keys", () => {
  test("the first enabled item has the focus", () => {
    openMenu();
    expect(document.activeElement).toBe(item("Cut"));
  });

  test.each([
    ["Down skips separators and disabled items", ["ArrowDown"], "Copy"],
    ["Up skips separators and disabled items", ["ArrowDown", "ArrowUp"], "Cut"],
    ["Down goes round from the last item to the first", ["ArrowDown", "ArrowDown", "ArrowDown"], "Cut"],
    ["Up goes round from the first item to the last", ["ArrowUp"], "Paste"],
    ["End goes to the last enabled item", ["End"], "Paste"],
    ["Home goes to the first enabled item", ["End", "Home"], "Cut"],
  ])("%s", (_name, keys, expected) => {
    const { log } = openMenu();
    keys.forEach(pressKey);
    expect(document.activeElement).toBe(item(expected));
    expect(log).toEqual([]);
  });
});

describe("Menu: running an item", () => {
  test.each([
    ["a press", () => press(item("Cut"))],
    ["Enter", () => pressKey("Enter")],
    ["Space", () => pressKey(" ")],
  ])("%s closes the menu first and then runs the item, once", (_name, choose) => {
    const { log, opener } = openMenu();
    choose();
    expect(log).toEqual(["close", "Cut"]);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  test("a disabled item does not run", () => {
    const { log } = openMenu();
    press(item("Off middle"));
    expect(log).not.toContain("Off middle");
  });
});

describe("Menu: closing", () => {
  test.each([
    ["Escape", () => pressKey("Escape")],
    ["Tab", () => pressKey("Tab")],
    ["a press outside", () => press(screen.getByText("Outside"))],
    ["blur of the window", () => void fireEvent(window, new Event("blur"))],
  ])("%s closes it once and runs nothing", (_name, close) => {
    const { log } = openMenu();
    close();
    expect(log).toEqual(["close"]);
  });

  test.each(["Escape", "Tab"])("after %s the focus returns to where it was", (key) => {
    const { opener } = openMenu();
    expect(document.activeElement).not.toBe(opener);
    pressKey(key);
    expect(document.activeElement).toBe(opener);
  });

  test("a press on a separator does not close it", () => {
    const { log } = openMenu();
    press(screen.getByRole("separator"));
    expect(log).toEqual([]);
  });

  test("Escape closes a menu that has no enabled item", () => {
    const { log } = openMenu([{ label: "Nothing here", disabled: true, run: () => {} }]);
    pressKey("Escape");
    expect(log).toEqual(["close"]);
  });
});

describe("Menu: the page", () => {
  /** Call `act` with a page handler on the window, and give the number of its calls. */
  function callsOnPage(types: readonly string[], act: () => void): number {
    const onPage = mock((_event: Event) => {});
    for (const type of types) window.addEventListener(type, onPage);
    try {
      act();
    } finally {
      for (const type of types) window.removeEventListener(type, onPage);
    }
    return onPage.mock.calls.length;
  }

  test.each(["a", "ArrowDown", "Enter", "Escape"])("the key %s does not reach handlers of the page", (key) => {
    openMenu();
    const target = document.activeElement as HTMLElement;
    expect(callsOnPage(["keydown"], () => void fireEvent.keyDown(target, { key }))).toBe(0);
  });

  test.each(["menuitem", "separator"])("a press on a %s does not reach handlers of the page", (role) => {
    openMenu([{ label: "Cut", run: () => {} }, "separator"]);
    const target = screen.getByRole(role);
    expect(callsOnPage(["pointerdown", "mousedown", "click"], () => press(target))).toBe(0);
  });
});
