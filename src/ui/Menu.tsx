// A menu that opens at a place on the screen, for the menu bar and for right clicks.

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from "react";
import type { JSX, KeyboardEvent, SyntheticEvent } from "react";
import { flushSync } from "react-dom";

/** One line of a menu. */
export type MenuItem =
  | "separator"
  | {
      label: string;
      /** Only shown; the page handles the keys. For example "Ctrl+S". */
      shortcut?: string;
      disabled?: boolean;
      /** Given for an item that is on or off. */
      checked?: boolean;
      run: () => void;
    };

/** Properties of `Menu`. */
export interface MenuProps {
  items: readonly MenuItem[];
  /** The top left corner, in pixels of the window. */
  position: { x: number; y: number };
  /** The accessible name. */
  label: string;
  /** The parent must then remove the menu. */
  onClose: () => void;
}

/** A `MenuItem` that is not a separator. */
type ActionItem = Exclude<MenuItem, "separator">;

/** Finds the button that opened a menu, while that menu is open. */
const OPEN_MENU_BUTTON = '[aria-haspopup="menu"][aria-expanded="true"]';

/** Put a menu at `position`, or as near as possible with all of it in the window. */
export function placeInWindow(menu: HTMLElement, position: { x: number; y: number }): void {
  // Measure at the corner: near the right edge, the browser can make the menu narrower.
  menu.style.setProperty("--ss-x", "0px");
  menu.style.setProperty("--ss-y", "0px");
  const { width, height } = menu.getBoundingClientRect();
  const x = Math.max(0, Math.min(position.x, window.innerWidth - width));
  const y = Math.max(0, Math.min(position.y, window.innerHeight - height));
  menu.style.setProperty("--ss-x", `${x}px`);
  menu.style.setProperty("--ss-y", `${y}px`);
}

/** The items that can have the focus, from top to bottom. */
function enabledButtons(menu: HTMLElement): HTMLButtonElement[] {
  return [...menu.querySelectorAll<HTMLButtonElement>("button:not([disabled])")];
}

/** The index that a key moves the focus to, or null if the key does not move it. */
function indexAfterKey(key: string, index: number, count: number): number | null {
  switch (key) {
    case "ArrowDown":
      return (index + 1) % count;
    case "ArrowUp":
      // The index is -1 if no item has the focus; then too, go to the last item.
      return index <= 0 ? count - 1 : index - 1;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** Keep an event from the handlers of the page. */
function stopEvent(event: SyntheticEvent): void {
  event.stopPropagation();
}

/** Show one item as a button. */
function MenuButton({ item, onPress }: { item: ActionItem; onPress: () => void }): JSX.Element {
  const isCheckable = item.checked !== undefined;
  return (
    <button
      type="button"
      className={item.checked ? "ss-menu-item is-checked" : "ss-menu-item"}
      role={isCheckable ? "menuitemcheckbox" : "menuitem"}
      aria-checked={item.checked}
      aria-keyshortcuts={item.shortcut}
      disabled={item.disabled}
      tabIndex={-1}
      onClick={onPress}
    >
      <span className="ss-menu-item-label">{item.label}</span>
      {item.shortcut !== undefined && (
        <span className="ss-menu-item-shortcut" aria-hidden="true">
          {item.shortcut}
        </span>
      )}
    </button>
  );
}

/** Show an open menu. It takes the focus and gives it back. */
export function Menu(props: MenuProps): JSX.Element {
  const { items, position, label, onClose } = props;
  const menuRef = useRef<HTMLDivElement>(null);
  /** The element that had the focus before the menu. */
  const returnTarget = useRef<Element | null>(null);

  /** Give the focus back, but only if the menu still has it. */
  function returnFocus(menu: HTMLElement | null): void {
    if (!menu?.contains(document.activeElement)) return;
    (returnTarget.current as HTMLElement | null)?.focus({ preventScroll: true });
  }

  /** Close the menu now, so that the next statement runs without it on the page. */
  function close(): void {
    flushSync(onClose);
    // Usually the unmount did this; a parent can also remove the menu later.
    returnFocus(menuRef.current);
  }

  /** Close the menu, then do the work of an item. The work can then open a dialog. */
  function runItem(item: ActionItem): void {
    close();
    item.run();
  }

  /** Close for a press that is not in the menu. */
  const handleWindowPress = useEffectEvent((event: PointerEvent) => {
    const target = event.target;
    if (target instanceof Node && menuRef.current?.contains(target)) return;
    // The click of this button closes the menu. If the menu closed now, the click
    // would open it again.
    if (target instanceof Element && target.closest(OPEN_MENU_BUTTON)) return;
    close();
  });
  const handleWindowBlur = useEffectEvent(close);

  /** Move between the items, run one, or close. */
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    event.stopPropagation();
    const buttons = enabledButtons(event.currentTarget);
    const index = buttons.findIndex((button) => button === document.activeElement);

    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      close();
    } else if (event.key === "Enter" || event.key === " ") {
      // Without this, the browser makes a second click.
      event.preventDefault();
      // The key that opened the menu can still be down; its repeats must not run an item.
      if (!event.repeat) buttons[index]?.click();
    } else {
      const next = indexAfterKey(event.key, index, buttons.length);
      if (next === null) return;
      event.preventDefault();
      buttons[next]?.focus();
    }
  }

  /** Prevent the click that some browsers make when Space goes up. */
  function handleKeyUp(event: KeyboardEvent<HTMLDivElement>): void {
    event.stopPropagation();
    if (event.key === " ") event.preventDefault();
  }

  useLayoutEffect(() => {
    if (menuRef.current) placeInWindow(menuRef.current, position);
  }, [position.x, position.y, items]);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    // Strict mode runs this twice. The second time, an item can have the focus already.
    returnTarget.current ??= document.activeElement;
    // Without an enabled item the menu itself takes the focus, to get Escape.
    (enabledButtons(menu)[0] ?? menu).focus();
    return () => returnFocus(menu);
  }, []);

  useEffect(() => {
    const onPress = (event: PointerEvent) => handleWindowPress(event);
    const onBlur = () => handleWindowBlur();
    // Capture, because parts of the page can stop their own presses.
    window.addEventListener("pointerdown", onPress, true);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pointerdown", onPress, true);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // The "up" events of the pointer continue to the page, which can need them to end a drag.
  return (
    <div
      ref={menuRef}
      className="ss-menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      onPointerDown={stopEvent}
      onMouseDown={stopEvent}
      onClick={stopEvent}
      onDoubleClick={stopEvent}
      onContextMenu={(event) => {
        event.stopPropagation();
        event.preventDefault();
      }}
    >
      {items.map((item, index) =>
        item === "separator" ? (
          <div key={index} className="ss-menu-separator" role="separator" />
        ) : (
          <MenuButton key={index} item={item} onPress={() => runItem(item)} />
        ),
      )}
    </div>
  );
}
