// Tests the choice of instruments from another song file: the checkboxes and what is imported.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { changeControls, createInstrument } from "../../src/instruments/instrument.ts";
import type { Instrument } from "../../src/instruments/model.ts";
import { ImportDialog } from "../../src/studio/ImportDialog.tsx";

/** Three instruments with user names; the last one also has a changed control. */
const LEAD: Instrument = { ...createInstrument("a", "sub-bass"), name: "My lead" };
const LOW: Instrument = { ...createInstrument("b", "round-bass"), name: "Low" };
const CHURCH: Instrument = changeControls(
  { ...createInstrument("c", "church-organ"), name: "Church" },
  { arpeggio: "major" },
);
const ALL = [LEAD, LOW, CHURCH];

afterEach(cleanup);

function setUp(instruments: readonly Instrument[] = ALL) {
  const onImport = mock((_chosen: Instrument[]) => {});
  const onClose = mock(() => {});
  render(<ImportDialog instruments={instruments} onImport={onImport} onClose={onClose} />);
  return { onImport, onClose };
}

function button(name: string): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>("button", { name });
}

function checkbox(name: string): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("checkbox", { name });
}

/** Expect one call of onImport, with exactly these objects in this order. */
function expectImported(onImport: ReturnType<typeof setUp>["onImport"], expected: Instrument[]) {
  expect(onImport).toHaveBeenCalledTimes(1);
  const chosen = onImport.mock.calls[0]![0];
  expect(chosen.map(({ id }) => id)).toEqual(expected.map(({ id }) => id));
  chosen.forEach((instrument, index) => expect(instrument).toBe(expected[index]!));
}

describe("ImportDialog", () => {
  test("is an open dialog with the name Import instruments", () => {
    const { onImport, onClose } = setUp();
    const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Import instruments" });
    expect(dialog.open).toBe(true);
    expect(onImport).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test("has a checkbox with name and preset for each instrument, all on", () => {
    setUp();
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    for (const name of ["My lead (Sub Bass)", "Low (Round Bass)", "Church (Church Organ)"]) {
      expect(checkbox(name).checked).toBe(true);
    }
  });

  test("imports all instruments, in order and unchanged, if the user changes nothing", () => {
    const { onImport, onClose } = setUp();
    fireEvent.click(button("Import"));
    expectImported(onImport, ALL);
    // The parent closes the dialog.
    expect(onClose).not.toHaveBeenCalled();
  });

  test("does not import an instrument that is off", () => {
    const { onImport } = setUp();
    fireEvent.click(checkbox("Low (Round Bass)"));
    expect(checkbox("Low (Round Bass)").checked).toBe(false);
    fireEvent.click(button("Import"));
    expectImported(onImport, [LEAD, CHURCH]);
  });

  test("keeps the order of the file when the user puts instruments on in another order", () => {
    const { onImport } = setUp();
    const names = ["My lead (Sub Bass)", "Low (Round Bass)", "Church (Church Organ)"];
    for (const name of names) fireEvent.click(checkbox(name));
    for (const name of names.toReversed()) fireEvent.click(checkbox(name));
    fireEvent.click(button("Import"));
    expectImported(onImport, ALL);
  });

  test("Import is disabled only while no instrument is on", () => {
    const { onImport } = setUp([LEAD]);
    expect(button("Import").disabled).toBe(false);
    fireEvent.click(checkbox("My lead (Sub Bass)"));
    expect(button("Import").disabled).toBe(true);
    fireEvent.click(button("Import"));
    expect(onImport).not.toHaveBeenCalled();
    fireEvent.click(checkbox("My lead (Sub Bass)"));
    expect(button("Import").disabled).toBe(false);
  });

  test("two instruments with equal names have independent checkboxes", () => {
    const twin: Instrument = { ...LEAD, id: "twin" };
    const { onImport } = setUp([LEAD, twin]);
    const boxes = screen.getAllByRole<HTMLInputElement>("checkbox", { name: "My lead (Sub Bass)" });
    expect(boxes).toHaveLength(2);
    fireEvent.click(boxes[0]!);
    expect(boxes.map(({ checked }) => checked)).toEqual([false, true]);
    fireEvent.click(button("Import"));
    expectImported(onImport, [twin]);
  });

  test("Cancel calls onClose once and imports nothing", () => {
    const { onImport, onClose } = setUp();
    fireEvent.click(button("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onImport).not.toHaveBeenCalled();
  });

  test("Escape calls onClose once and imports nothing", () => {
    const { onImport, onClose } = setUp();
    fireEvent.keyDown(button("Import"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onImport).not.toHaveBeenCalled();
  });
});
