// Tests the help: the mouse table, and the key table that comes from the menus of a real session.
import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createFakeEngine } from "../../src/engine/fake.ts";
import { createPlayer } from "../../src/player/player.ts";
import { createActions, type ActionHost, type ActionMenu } from "../../src/session/actions.ts";
import { createSession, type Session } from "../../src/session/session.ts";
import { createSong } from "../../src/song/commands.ts";
import { createSongStore } from "../../src/song/store.ts";
import { HelpDialog } from "../../src/studio/HelpDialog.tsx";

const sessions: Session[] = [];

afterEach(() => {
  cleanup();
  for (const session of sessions.splice(0)) session.dispose();
});

/** The menus of an empty song, in which many items are disabled. */
function realMenus(): ActionMenu[] {
  const engine = createFakeEngine();
  const store = createSongStore(createSong({ bars: 16 }));
  const player = createPlayer({ engine, store, every: () => () => {} });
  const session = createSession({ store, player, engine, newId: () => "new" });
  sessions.push(session);
  const nothing = () => {};
  const host: ActionHost = {
    newSong: nothing,
    openSong: nothing,
    saveSong: nothing,
    saveSongAs: nothing,
    openFile: nothing,
    downloadFile: nothing,
    exportAudio: nothing,
    importInstruments: nothing,
    newInstrument: nothing,
    addTrack: nothing,
    showOverlays: nothing,
    renameSection: nothing,
    harmony: { isOpen: false, toggle: nothing },
    melody: { isOpen: false, toggle: nothing },
    showHelp: nothing,
    showTheme: nothing,
    loadExample: nothing,
    showAgentHelp: nothing,
    goHome: nothing,
  };
  return createActions(session, host).menus;
}

function setUp(menus: readonly ActionMenu[] = realMenus()) {
  const onClose = mock(() => {});
  render(<HelpDialog menus={menus} onClose={onClose} />);
  return { onClose };
}

/** The mouse table, then the key table. */
function tables(): [mouse: HTMLElement, keys: HTMLElement] {
  const found = screen.getAllByRole("table");
  expect(found).toHaveLength(2);
  return [found[0]!, found[1]!];
}

/** The texts of the cells of each row, without empty rows. */
function rowsOf(table: HTMLElement): string[][] {
  return within(table)
    .getAllByRole("row")
    .map((row) => [...row.querySelectorAll("th, td")].map((cell) => cell.textContent.trim()));
}

/** The rows of the key table that have a cell with exactly this shortcut. */
function rowsWithKey(shortcut: string): string[][] {
  return rowsOf(tables()[1]).filter((cells) => cells.includes(shortcut));
}

/** What the mouse table says about a drag with a modifier key, up to the next such drag. */
function dragText(modifier: string): string {
  const text = rowsOf(tables()[0]).map((cells) => cells.join(" ")).join("\n");
  const parts = text.split(/(?=(?:Ctrl|Shift)\s*\+\s*drag)/i);
  return parts.filter((part) => part.toLowerCase().startsWith(modifier.toLowerCase())).join("\n");
}

describe("HelpDialog", () => {
  test("is an open dialog with the name Mouse and keys", () => {
    const { onClose } = setUp();
    const dialog = screen.getByRole<HTMLDialogElement>("dialog", { name: "Mouse and keys" });
    expect(dialog.open).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });

  test("has the tables Mouse and Keys, in this order", () => {
    setUp();
    expect(tables()).toHaveLength(2);
    const mouseTitle = screen.getByText("Mouse", { exact: true });
    const keysTitle = screen.getByText("Keys", { exact: true });
    const order = mouseTitle.compareDocumentPosition(keysTitle);
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test.each(["drag", "click", "right.click", "wheel"])("the mouse table tells about: %s", (action) => {
    setUp();
    expect(tables()[0].textContent).toMatch(new RegExp(action, "i"));
  });

  test.each(["lane", "ruler", "note", "map"])("the mouse table tells about the %s", (place) => {
    setUp();
    expect(tables()[0].textContent).toMatch(new RegExp(place, "i"));
  });

  test("Ctrl+drag makes an independent copy, and Shift+drag a linked copy", () => {
    setUp();
    expect(dragText("Ctrl")).toMatch(/independent copy/i);
    expect(dragText("Ctrl")).not.toMatch(/linked copy/i);
    expect(dragText("Shift")).toMatch(/linked copy/i);
    expect(dragText("Shift")).not.toMatch(/independent copy/i);
  });

  test("the key table has each shortcut of the menus with its action, also of disabled items", () => {
    const menus = realMenus();
    setUp(menus);
    const items = menus.flatMap((menu) => menu.items).filter((item) => item !== "separator");
    const withKeys = items.filter((item) => item.shortcut !== undefined);
    expect(withKeys.some((item) => item.disabled)).toBe(true);
    for (const { label, shortcut } of withKeys) {
      const rows = rowsWithKey(shortcut!);
      expect({ shortcut, count: rows.length }).toEqual({ shortcut, count: 1 });
      // The dots only tell that a dialog opens, so the help can omit them.
      expect(rows[0]!.join(" ")).toContain(label.replace("...", ""));
    }
  });

  test("the key table follows the given menus, and omits items without a shortcut", () => {
    const run = mock(() => {});
    setUp([
      { label: "One", items: [{ label: "Sing", shortcut: "Ctrl+J", run }, "separator"] },
      { label: "Two", items: [{ label: "Dance", run }, { label: "Jump", shortcut: "F9", run }] },
    ]);
    expect(rowsWithKey("Ctrl+J").join()).toContain("Sing");
    expect(rowsWithKey("F9").join()).toContain("Jump");
    const text = tables()[1].textContent;
    expect(text).not.toContain("Dance");
    expect(text).not.toContain("Ctrl+S");
    expect(run).not.toHaveBeenCalled();
  });

  test("the Close button calls onClose once", () => {
    const { onClose } = setUp();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
