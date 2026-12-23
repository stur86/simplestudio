// Tests of the row of menus at the top of the page.

import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MenuBar } from "../../src/ui/MenuBar.tsx";

afterEach(cleanup);

/** Send all the events of one mouse press. */
function press(element: Element) {
  fireEvent.pointerDown(element);
  fireEvent.mouseDown(element);
  fireEvent.pointerUp(element);
  fireEvent.mouseUp(element);
  fireEvent.click(element);
}

/** Send the events of a mouse that moves onto an element. */
function moveOver(element: Element) {
  fireEvent.pointerOver(element);
  fireEvent.mouseOver(element);
  fireEvent.pointerMove(element);
  fireEvent.mouseMove(element);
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

const NAMES = ["File", "Edit", "View"];

/** The button of a menu in the bar. */
const button = (name: string) => within(screen.getByRole("menubar")).getByRole("menuitem", { name });

/** Move the focus, and let React handle it before the next event. */
const focus = (element: HTMLElement) => act(() => element.focus());

/** Render three menus with one item each. `log` keeps the items that ran. */
function setUp() {
  const log: string[] = [];
  const menu = (label: string, item: string) => ({ label, items: [{ label: item, run: () => log.push(item) }] });
  render(<MenuBar menus={[menu("File", "Save"), menu("Edit", "Undo"), menu("View", "Zoom")]} />);
  return { log };
}

/** Check that only this menu is open, or none. */
function expectOpen(name: string | null) {
  expect(screen.queryAllByRole("menu")).toHaveLength(name === null ? 0 : 1);
  if (name !== null) expect(screen.queryByRole("menu", { name })).not.toBeNull();
  expect(NAMES.map((each) => button(each).getAttribute("aria-expanded"))).toEqual(
    NAMES.map((each) => String(each === name)),
  );
}

describe("MenuBar: with the mouse", () => {
  test("shows a closed button for each menu", () => {
    setUp();
    expect(NAMES.map((name) => button(name).getAttribute("aria-haspopup"))).toEqual(["menu", "menu", "menu"]);
    expectOpen(null);
  });

  test("a press opens the menu, and a second press closes it", () => {
    setUp();
    press(button("Edit"));
    expectOpen("Edit");
    expect(screen.getByRole("menuitem", { name: "Undo" })).toBeDefined();
    press(button("Edit"));
    expectOpen(null);
  });

  test("the menu is below its button", () => {
    // happy-dom has no layout: give a place to all that is in the bar but not in a menu.
    const fake = spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const inBar = this.closest("[role=menubar]") !== null && this.closest("[role=menu]") === null;
      return inBar ? new DOMRect(50, 5, 60, 25) : new DOMRect(0, 0, 0, 0);
    });
    try {
      setUp();
      press(button("File"));
      const { style } = screen.getByRole("menu", { name: "File" });
      expect(parseFloat(style.getPropertyValue("--ss-x"))).toBe(50);
      expect(parseFloat(style.getPropertyValue("--ss-y"))).toBeGreaterThanOrEqual(30);
    } finally {
      fake.mockRestore();
    }
  });

  test("moving over another button changes the open menu", () => {
    setUp();
    press(button("File"));
    moveOver(button("View"));
    expectOpen("View");
  });

  test("moving over a button opens nothing while no menu is open", () => {
    setUp();
    moveOver(button("View"));
    expectOpen(null);
  });

  test("a press on an item runs it and closes the menu", () => {
    const { log } = setUp();
    press(button("File"));
    press(screen.getByRole("menuitem", { name: "Save" }));
    expect(log).toEqual(["Save"]);
    expectOpen(null);
  });
});

describe("MenuBar: keys while a menu is open", () => {
  test.each([
    ["Right opens the next menu", "File", "ArrowRight", "Edit", "Undo"],
    ["Left opens the previous menu", "View", "ArrowLeft", "Edit", "Undo"],
    ["Right goes round from the last menu to the first", "View", "ArrowRight", "File", "Save"],
    ["Left goes round from the first menu to the last", "File", "ArrowLeft", "View", "Zoom"],
  ])("%s", (_name, from, key, to, item) => {
    setUp();
    press(button(from));
    pressKey(key);
    expectOpen(to);
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: item }));
  });

  test("Escape closes the menu and the focus returns to the button", () => {
    setUp();
    focus(button("Edit"));
    pressKey("ArrowDown");
    expectOpen("Edit");
    pressKey("Escape");
    expectOpen(null);
    expect(document.activeElement).toBe(button("Edit"));
  });

  test("the focus returns to the bar after a change of menu", () => {
    setUp();
    focus(button("File"));
    pressKey("ArrowDown");
    pressKey("ArrowRight");
    pressKey("Escape");
    expectOpen(null);
    expect(NAMES.map(button)).toContain(document.activeElement as HTMLElement);
  });
});

describe("MenuBar: keys while no menu is open", () => {
  test.each([
    ["Enter", "Enter"],
    ["Space", " "],
    ["Down", "ArrowDown"],
  ])("%s opens the menu of the button", (_name, key) => {
    setUp();
    focus(button("Edit"));
    pressKey(key);
    expectOpen("Edit");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Undo" }));
  });

  test("Right and Left move the focus and open nothing", () => {
    setUp();
    focus(button("File"));
    pressKey("ArrowRight");
    expect(document.activeElement).toBe(button("Edit"));
    pressKey("ArrowLeft");
    expect(document.activeElement).toBe(button("File"));
    expectOpen(null);
  });

  test("only one button is in the tab order, also after the focus moves", () => {
    setUp();
    const inTabOrder = () => NAMES.filter((name) => button(name).tabIndex >= 0);
    expect(inTabOrder()).toHaveLength(1);
    focus(button(inTabOrder()[0]!));
    pressKey("ArrowRight");
    expect(inTabOrder()).toHaveLength(1);
  });
});
