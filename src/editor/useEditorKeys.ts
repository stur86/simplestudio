// Keys that work everywhere in the editor: undo, redo and playback.

import type { KeyboardEvent as ReactKeyboardEvent } from "react";

/** What the keys do. */
export interface EditorKeyActions {
  undo: () => void;
  redo: () => void;
  /** Start the playback, or stop it. */
  togglePlay: () => void;
}

/** Fields that need the keys for themselves. A slider does not. */
const FIELDS = "input:not([type=range], [type=checkbox]), textarea, select";

/** Elements that the space key presses. */
const PRESSED_BY_SPACE = "button, input[type=checkbox]";

/** Make the key handler for the element around the editor. */
export function useEditorKeys(actions: EditorKeyActions): (event: ReactKeyboardEvent) => void {
  return (event) => {
    const target = event.target as Element;
    if (event.altKey || target.closest(FIELDS)) return;

    if (event.ctrlKey || event.metaKey) {
      const action = historyAction(event, actions);
      if (!action) return;
      // The browser has its own undo, for text.
      event.preventDefault();
      action();
    } else if (event.key === " " && !target.closest(PRESSED_BY_SPACE)) {
      // The space key would also scroll the page.
      event.preventDefault();
      // A held key repeats, but must not start and stop the playback again and again.
      if (!event.repeat) actions.togglePlay();
    }
  };
}

/** Find the action for a key that is pressed together with Ctrl or Cmd. */
function historyAction(
  { key, shiftKey, ctrlKey }: ReactKeyboardEvent,
  { undo, redo }: EditorKeyActions,
): (() => void) | null {
  // With Shift, the browser gives a capital letter.
  const letter = key.toLowerCase();
  if (letter === "z") return shiftKey ? redo : undo;
  // Cmd + Y has another task in browsers on a Mac.
  return letter === "y" && ctrlKey && !shiftKey ? redo : null;
}
