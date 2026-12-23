// Keyboard shortcuts as texts, such as "Ctrl+Shift+S". Menus show the same text.

/** The parts of a keyboard event that a shortcut needs. */
export interface KeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}

/** The elements that can take text or a choice from the keys. */
type FormField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** The types of `input` that do not block shortcuts. */
const NON_TYPING_INPUTS = new Set(["range", "checkbox", "radio", "button", "file"]);

/** Divide a shortcut text into its key, as in `KeyboardEvent.key`, and its modifiers. */
function parseShortcut(shortcut: string): { key: string; ctrl: boolean; shift: boolean } {
  // A "+" at the end is the key, not a separator.
  const keyStart = shortcut.endsWith("+") ? shortcut.length - 1 : shortcut.lastIndexOf("+") + 1;
  const name = shortcut.slice(keyStart);
  const modifiers = shortcut.slice(0, keyStart).split("+");
  return {
    key: name === "Space" ? " " : name,
    ctrl: modifiers.includes("Ctrl"),
    shift: modifiers.includes("Shift"),
  };
}

/**
 * Tell if a key event is a shortcut. All modifiers must agree. "Ctrl" also accepts
 * Cmd; letters match without regard to capitals.
 *
 * @param shortcut - Modifiers and one key, joined with "+": "Ctrl+Shift+S", "Delete",
 *   "Space", "F2", "Ctrl++".
 */
export function matchesShortcut(event: KeyEventLike, shortcut: string): boolean {
  const { key, ctrl, shift } = parseShortcut(shortcut);
  if (event.altKey || (event.ctrlKey || event.metaKey) !== ctrl) return false;
  // Many keyboards have "+" and "=" on one key, and Shift selects between them.
  if (key === "+") return event.key === "+" || event.key === "=";
  return event.shiftKey === shift && event.key.toLowerCase() === key.toLowerCase();
}

/** Tell if an element takes text or another choice from the keys, such as a text field. */
export function isTyping(target: EventTarget | null): boolean {
  // The window and the document can also be targets, but they have no `closest`.
  if (!target || !("closest" in target)) return false;
  const field = (target as Element).closest<FormField>("input, textarea, select");
  return field !== null && !NON_TYPING_INPUTS.has(field.type);
}
