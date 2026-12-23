// Tests Keyboard: keys and names, pressed state, and presses from one or more pointers.
import { afterEach, describe, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Keyboard, type KeyboardProps } from "../../src/applets/Keyboard.tsx";

afterEach(cleanup);

const C4 = 60;
const D4 = 62;
const E4 = 64;

/** One call of a callback: which one, and its pitch. */
type Call = ["press" | "release", number];

/** Render keys C4..C5 and record the callbacks, in order. */
function setup(changes: Partial<KeyboardProps> = {}) {
  const calls: Call[] = [];
  const props: KeyboardProps = {
    from: 60,
    to: 72,
    pressed: new Set(),
    onPress: (pitch) => calls.push(["press", pitch]),
    onRelease: (pitch) => calls.push(["release", pitch]),
    ...changes,
  };
  return { calls, props, ...render(<Keyboard {...props} />) };
}

function key(name: string): HTMLElement {
  return screen.getByLabelText(name, { selector: "button" });
}

function down(target: Element, pointerId = 1, pointerType = "mouse", button = 0): void {
  fireEvent.pointerDown(target, { pointerId, pointerType, button, buttons: 1 });
}

function over(target: Element, pointerId = 1, buttons = 1): void {
  fireEvent.pointerOver(target, { pointerId, button: -1, buttons });
}

function up(pointerId = 1, target: Element | Window = window): void {
  fireEvent.pointerUp(target, { pointerId, button: 0, buttons: 0 });
}

describe("Keyboard keys", () => {
  test("has one named button for each pitch, both ends included, in ascending order", () => {
    const { container } = setup({ from: 59, to: 62 });
    const names = [...container.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
    expect(names).toEqual(["B3", "C4", "C♯4", "D4"]);
  });

  test("has one key when from and to are equal", () => {
    const { container } = setup({ from: 61, to: 61 });
    expect(container.querySelectorAll("button")).toHaveLength(1);
    expect(key("C♯4")).toBeDefined();
  });

  test("keeps all keys out of the tab order", () => {
    const { container } = setup();
    const indexes = [...container.querySelectorAll("button")].map((b) => b.getAttribute("tabindex"));
    expect(indexes).toEqual(Array(13).fill("-1"));
  });

  test("gives the class is-black to the black keys only", () => {
    const { container } = setup();
    const black = [...container.querySelectorAll("button.is-black")].map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(black).toEqual(["C♯4", "D♯4", "F♯4", "G♯4", "A♯4"]);
  });

  test("shows the name on each C key", () => {
    setup();
    expect(key("C4").textContent).toContain("C4");
    expect(key("C5").textContent).toContain("C5");
  });
});

describe("Keyboard pressed state", () => {
  function pressedNames(container: HTMLElement): (string | null)[] {
    return [...container.querySelectorAll('button[aria-pressed="true"]')].map((b) =>
      b.getAttribute("aria-label"),
    );
  }

  test("sets aria-pressed from pressed, and follows its changes", () => {
    const { container, props, rerender } = setup({ pressed: new Set([C4, E4]) });
    expect(pressedNames(container)).toEqual(["C4", "E4"]);
    expect(key("D4").getAttribute("aria-pressed")).toBe("false");

    rerender(<Keyboard {...props} pressed={new Set([D4])} />);
    expect(pressedNames(container)).toEqual(["D4"]);
  });

  test("does not change aria-pressed itself when a pointer presses a key", () => {
    setup();
    down(key("C4"));
    expect(key("C4").getAttribute("aria-pressed")).toBe("false");
  });
});

describe("Keyboard with one pointer", () => {
  test("presses on pointer down and releases once on pointer up", () => {
    const { calls } = setup();
    down(key("C4"));
    expect(calls).toEqual([["press", C4]]);

    up(1, key("C4"));
    up();
    expect(calls).toEqual([["press", C4], ["release", C4]]);
  });

  test("releases on pointer cancel, and a later slide does not press", () => {
    const { calls } = setup();
    down(key("C4"), 1, "touch");
    fireEvent.pointerCancel(window, { pointerId: 1 });
    over(key("D4"));
    expect(calls).toEqual([["press", C4], ["release", C4]]);
  });

  test("slides: releases the first key, then presses the second", () => {
    const { calls } = setup();
    down(key("C4"));
    over(key("D4"));
    expect(calls).toEqual([["press", C4], ["release", C4], ["press", D4]]);

    up();
    expect(calls.slice(3)).toEqual([["release", D4]]);
  });

  test("does nothing when the pointer comes over the key that it holds", () => {
    const { calls } = setup();
    down(key("C4"));
    over(key("C4"));
    expect(calls).toEqual([["press", C4]]);
  });

  test("keeps the pitch when the pointer leaves the keys, until it goes up", () => {
    const { calls } = setup();
    down(key("C4"));
    fireEvent.pointerOut(key("C4"), { pointerId: 1, buttons: 1, relatedTarget: document.body });
    over(document.body);
    expect(calls).toEqual([["press", C4]]);

    up();
    expect(calls).toEqual([["press", C4], ["release", C4]]);
  });

  test("does not press when the pointer is not down", () => {
    const { calls } = setup();
    over(key("C4"), 1, 0);
    down(key("C4"));
    up();
    over(key("D4"), 1, 0);
    expect(calls).toEqual([["press", C4], ["release", C4]]);
  });

  test("does not press for a pointer that went down outside the keys", () => {
    const { calls } = setup();
    down(document.body);
    over(key("C4"));
    up();
    expect(calls).toEqual([]);
  });

  test.each([
    ["middle", 1],
    ["right", 2],
  ])("ignores the %s mouse button, also for a slide", (_name, button) => {
    const { calls } = setup();
    down(key("C4"), 1, "mouse", button);
    over(key("D4"));
    up();
    expect(calls).toEqual([]);
  });

  test("releases the implicit pointer capture of the pressed key", () => {
    setup();
    const c4 = key("C4");
    // The browser captures a touch pointer by itself; happy-dom does not.
    c4.setPointerCapture(5);
    expect(c4.hasPointerCapture(5)).toBe(true);

    down(c4, 5, "touch");
    expect(c4.hasPointerCapture(5)).toBe(false);
  });

  // The parent renders again after each press, usually with new callbacks.
  test("keeps the held pitch through a new render and calls the new onRelease", () => {
    const { calls, props, rerender } = setup();
    const released: number[] = [];
    down(key("C4"));
    rerender(
      <Keyboard {...props} pressed={new Set([C4])} onRelease={(pitch) => released.push(pitch)} />,
    );
    up();
    expect(released).toEqual([C4]);
    expect(calls).toEqual([["press", C4]]);
  });
});

describe("Keyboard with two pointers", () => {
  test("holds one pitch for each pointer, and each goes up alone", () => {
    const { calls } = setup();
    down(key("C4"), 1, "touch");
    down(key("E4"), 2, "touch");
    expect(calls).toEqual([["press", C4], ["press", E4]]);

    up(1);
    expect(calls.slice(2)).toEqual([["release", C4]]);
    up(2);
    expect(calls.slice(3)).toEqual([["release", E4]]);
  });

  test("slides one pointer and does not change the other", () => {
    const { calls } = setup();
    down(key("C4"), 1, "touch");
    down(key("E4"), 2, "touch");
    over(key("D4"), 1);
    expect(calls.slice(2)).toEqual([["release", C4], ["press", D4]]);

    up(2);
    up(1);
    expect(calls.slice(4)).toEqual([["release", E4], ["release", D4]]);
  });
});

describe("Keyboard after unmount", () => {
  test.each(["pointerUp", "pointerCancel"] as const)(
    "does not listen to %s on window",
    (eventName) => {
      const { calls, unmount } = setup();
      down(key("C4"));
      expect(calls).toEqual([["press", C4]]);
      unmount();
      // The contract does not say if unmount itself releases the held key.
      calls.length = 0;

      fireEvent[eventName](window, { pointerId: 1 });
      expect(calls).toEqual([]);
    },
  );
});
