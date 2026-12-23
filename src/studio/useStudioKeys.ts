// The shortcuts of the menus, for the whole window.

import { useEffect, useEffectEvent, useRef } from "react";
import { createActions } from "../session/actions.ts";
import type { ActionHost } from "../session/actions.ts";
import type { Session } from "../session/session.ts";
import { isTyping, matchesShortcut } from "../ui/shortcuts.ts";

/**
 * Run the actions of the menus from the keys.
 *
 * @param isBlocked - A dialog is open. It keeps its keys from the window, but not if
 *   nothing in it has the focus.
 */
export function useStudioKeys(session: Session, host: ActionHost, isBlocked: boolean): void {
  /** Space went down for the playback and is not up yet. */
  const isSpaceTaken = useRef(false);

  /** Run the action of a key, if there is one. */
  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isBlocked) return;
    const isSpace = matchesShortcut(event, "Space");
    if (isSpace && event.repeat && !isTyping(event.target)) {
      // A held Space must not start and stop again and again, and must not scroll.
      event.preventDefault();
      return;
    }
    // Made here, because the session can change before the next render.
    if (!createActions(session, host).handleKey(event)) return;
    event.preventDefault();
    if (isSpace) isSpaceTaken.current = true;
  });

  /** Prevent the click that some browsers make on a button when Space goes up. */
  const handleKeyUp = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== " " || !isSpaceTaken.current) return;
    isSpaceTaken.current = false;
    event.preventDefault();
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);
    const onKeyUp = (event: KeyboardEvent) => handleKeyUp(event);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);
}
