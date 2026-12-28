// Tests the window that does not block the page.
import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FloatingPanel } from "../../src/ui/FloatingPanel.tsx";

beforeEach(() => {
  // happy-dom has no layout. The panel is 200 x 100 at the place of its variables.
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    return new DOMRect(parseFloat(this.style.getPropertyValue("--ss-x")), parseFloat(this.style.getPropertyValue("--ss-y")), 200, 100);
  };
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, "getBoundingClientRect");
});

const panel = () => screen.getByRole("dialog", { name: "Tool" });
const place = () => ["--ss-x", "--ss-y"].map((name) => panel().style.getPropertyValue(name));

function show(isDragging = false) {
  const onClose = mock(() => {});
  const ui = (isShown: boolean) => (
    <>
      <button type="button">Outside</button>
      {isShown && (
        <FloatingPanel title="Tool" position={{ x: 50, y: 60 }} isDragging={isDragging} onClose={onClose}>
          <button type="button">Inside</button>
        </FloatingPanel>
      )}
    </>
  );
  const { rerender } = render(ui(false));
  screen.getByRole("button", { name: "Outside" }).focus();
  rerender(ui(true));
  return { onClose, hide: () => rerender(ui(false)) };
}

test("the title moves the panel, but not out of the window", () => {
  show();
  expect(place()).toEqual(["50px", "60px"]);
  fireEvent.pointerDown(screen.getByRole("heading", { name: "Tool" }), { clientX: 60, clientY: 65, pointerId: 1, button: 0 });
  fireEvent.pointerMove(window, { clientX: 160, clientY: 85, pointerId: 1 });
  expect(place()).toEqual(["150px", "80px"]);
  fireEvent.pointerMove(window, { clientX: -500, clientY: 99999, pointerId: 1 });
  expect(place()).toEqual(["0px", `${window.innerHeight - 100}px`]);
  fireEvent.pointerUp(window, { pointerId: 1 });
  fireEvent.pointerMove(window, { clientX: 300, clientY: 300, pointerId: 1 });
  expect(place()[0]).toBe("0px");
});

test("the panel takes the focus, and gives it back if it still has it", () => {
  const { hide } = show();
  expect(document.activeElement).toBe(panel());
  hide();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Outside" }));
});

test("Escape closes only from inside, and the button closes too", () => {
  const { onClose } = show();
  fireEvent.keyDown(screen.getByRole("button", { name: "Outside" }), { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(0);
  fireEvent.keyDown(screen.getByRole("button", { name: "Inside" }), { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalledTimes(2);
});

test("Escape does not close the panel during a drag out of it", () => {
  const { onClose } = show(true);
  fireEvent.keyDown(panel(), { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(0);
});
