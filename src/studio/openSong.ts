// What all the ways to save or to replace the open song have in common.

import type { Song } from "../song/model.ts";
import { isTyping } from "../ui/shortcuts.ts";

/** Ask the user before a song with content goes away. */
export function canReplace({ title, tracks }: Song): boolean {
  if (tracks.length === 0) return true;
  return confirm(`This replaces "${title}". Changes that you did not save are lost.`);
}

/**
 * Finish the text field that has the focus. Ctrl+S also works while the user types a
 * title, and the saved song must have that title.
 */
export function commitTypedText(): void {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || !isTyping(field)) return;
  field.blur();
  field.focus({ preventScroll: true });
}
