// Tests of the dialog that the user must close before going on.

import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Dialog } from "../../src/ui/Dialog.tsx";

afterEach(cleanup);

/** Send all the events of one mouse press at a place in the window. */
function press(element: Element, x: number, y: number) {
  const at = { clientX: x, clientY: y };
  fireEvent.pointerDown(element, at);
  fireEvent.mouseDown(element, at);
  fireEvent.pointerUp(element, at);
  fireEvent.mouseUp(element, at);
  fireEvent.click(element, at);
}

/** Press Escape as a browser does: the key, then "cancel", then the dialog closes, unless a handler prevents it. */
function pressEscape(from: Element, dialog: HTMLDialogElement) {
  if (!fireEvent.keyDown(from, { key: "Escape" })) return;
  if (fireEvent(dialog, new Event("cancel", { cancelable: true }))) dialog.close();
}

/** Render a dialog with one field, at 100 to 300 pixels in both directions. */
function setUp() {
  const onClose = mock(() => {});
  render(
    <Dialog title="Song settings" onClose={onClose}>
      <input aria-label="Tempo" />
    </Dialog>,
  );
  const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Song settings" });
  dialog.getBoundingClientRect = () => new DOMRect(100, 100, 200, 200);
  return { onClose, dialog, field: screen.getByLabelText("Tempo") };
}

describe("Dialog", () => {
  test("is an open modal <dialog> with its title and its content", () => {
    const showModal = spyOn(HTMLDialogElement.prototype, "showModal");
    try {
      const { onClose, dialog, field } = setUp();
      expect(dialog.tagName).toBe("DIALOG");
      expect(dialog.open).toBe(true);
      expect(showModal).toHaveBeenCalledTimes(1);
      expect(dialog.textContent).toContain("Song settings");
      expect(dialog.contains(field)).toBe(true);
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      showModal.mockRestore();
    }
  });

  test("the Close button calls onClose once", () => {
    const { onClose } = setUp();
    press(screen.getByRole("button", { name: "Close" }), 290, 110);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("Escape calls onClose once", () => {
    const { onClose, dialog, field } = setUp();
    pressEscape(field, dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a press on the backdrop calls onClose once", () => {
    const { onClose, dialog } = setUp();
    // A browser sends a press on the backdrop to the dialog element.
    press(dialog, 10, 10);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("a press inside does not call onClose", () => {
    const { onClose, field } = setUp();
    press(field, 200, 200);
    press(screen.getByText("Song settings"), 150, 110);
    expect(onClose).not.toHaveBeenCalled();
  });

  test.each(["a", " ", "Escape"])("the key %p does not reach handlers of the page", (key) => {
    const { field } = setUp();
    const onPage = mock((_event: Event) => {});
    window.addEventListener("keydown", onPage);
    try {
      fireEvent.keyDown(field, { key });
    } finally {
      window.removeEventListener("keydown", onPage);
    }
    expect(onPage).not.toHaveBeenCalled();
  });
});
