// Tests of the shortcut texts and of the check for elements that take keys.

import { describe, expect, test } from "bun:test";
import { isTyping, matchesShortcut, type KeyEventLike } from "../../src/ui/shortcuts.ts";

/** Make a key event with no modifiers, except the given parts. */
function press(key: string, parts: Partial<KeyEventLike> = {}): KeyEventLike {
  return { key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, target: null, ...parts };
}

const ctrl = { ctrlKey: true };
const cmd = { metaKey: true };
const shift = { shiftKey: true };
const alt = { altKey: true };

/** Make elements from the HTML, and return the element that the selector finds. */
function find(html: string, selector: string): Element {
  const root = document.createElement("div");
  root.innerHTML = html;
  const found = root.querySelector(selector);
  if (!found) throw new Error(`No ${selector} in the test HTML`);
  return found;
}

describe("matchesShortcut", () => {
  test.each<[string, string, KeyEventLike]>([
    ["a letter with Ctrl", "Ctrl+S", press("s", ctrl)],
    ["a letter with Cmd in place of Ctrl", "Ctrl+S", press("s", cmd)],
    ["a capital letter from Caps Lock", "Ctrl+S", press("S", ctrl)],
    ["a letter with Ctrl and Shift", "Ctrl+Shift+S", press("S", { ...ctrl, ...shift })],
    ["a letter with Cmd and Shift", "Ctrl+Shift+S", press("s", { ...cmd, ...shift })],
    ["a named key", "Delete", press("Delete")],
    ["the space bar", "Space", press(" ")],
    ["a function key", "F2", press("F2")],
    ["the plus key with Ctrl", "Ctrl++", press("+", ctrl)],
    ["the plus key with Cmd", "Ctrl++", press("+", cmd)],
    ["the plus key with Shift", "Ctrl++", press("+", { ...ctrl, ...shift })],
    ["the equals key for plus", "Ctrl++", press("=", ctrl)],
    ["the equals key with Shift for plus", "Ctrl++", press("=", { ...ctrl, ...shift })],
    ["plus without modifiers", "+", press("+")],
  ])("accepts %s", (_name, shortcut, event) => {
    expect(matchesShortcut(event, shortcut)).toBe(true);
  });

  test.each<[string, string, KeyEventLike]>([
    ["a different letter", "Ctrl+S", press("a", ctrl)],
    ["a different named key", "Delete", press("Backspace")],
    ["a different function key", "F2", press("F3")],
    ["a letter when Space is necessary", "Space", press("s")],
    ["a different key when plus is necessary", "Ctrl++", press("-", ctrl)],
    ["a missing Ctrl", "Ctrl+S", press("s")],
    ["a missing Ctrl when Shift is down", "Ctrl+Shift+S", press("S", shift)],
    ["a missing Shift", "Ctrl+Shift+S", press("s", ctrl)],
    ["a missing Ctrl with plus", "Ctrl++", press("+")],
    ["an extra Ctrl", "Delete", press("Delete", ctrl)],
    ["an extra Cmd", "Delete", press("Delete", cmd)],
    ["an extra Shift", "Ctrl+S", press("S", { ...ctrl, ...shift })],
    ["an extra Shift with a named key", "Delete", press("Delete", shift)],
    ["an extra Alt", "Ctrl+S", press("s", { ...ctrl, ...alt })],
    ["an extra Alt without other modifiers", "Space", press(" ", alt)],
    ["an extra Alt with plus", "Ctrl++", press("+", { ...ctrl, ...alt })],
  ])("refuses %s", (_name, shortcut, event) => {
    expect(matchesShortcut(event, shortcut)).toBe(false);
  });
});

describe("isTyping", () => {
  test.each([
    ["an input without a type", "<input>", "input"],
    ["a text input", '<input type="text">', "input"],
    ["a number input", '<input type="number">', "input"],
    ["a textarea", "<textarea></textarea>", "textarea"],
    ["a select", "<select></select>", "select"],
    ["an option in a select", "<select><option>One</option></select>", "option"],
  ])("is true for %s", (_name, html, selector) => {
    expect(isTyping(find(html, selector))).toBe(true);
  });

  test.each(["range", "checkbox", "radio", "button", "file"])("is false for an input of type %s", (type) => {
    expect(isTyping(find(`<input type="${type}">`, "input"))).toBe(false);
  });

  test.each([
    ["a button", "<button>Play</button>", "button"],
    ["an element that contains a text input", "<label>Name <input></label>", "label"],
  ])("is false for %s", (_name, html, selector) => {
    expect(isTyping(find(html, selector))).toBe(false);
  });

  test("is false for null", () => {
    expect(isTyping(null)).toBe(false);
  });

  test("is false for a target that is not an element", () => {
    expect(isTyping(document)).toBe(false);
  });
});
