// A row of menus, as at the top of a desktop program.

import { useRef, useState } from "react";
import type { JSX, KeyboardEvent } from "react";
import { Menu } from "./Menu.tsx";
import type { MenuItem } from "./Menu.tsx";

/** Properties of `MenuBar`. */
export interface MenuBarProps {
  menus: readonly { label: string; items: readonly MenuItem[] }[];
}

/** The menu that is open, and its place in the window. */
interface OpenMenu {
  index: number;
  position: { x: number; y: number };
}

/** The step to the next menu for a key: -1, 1, or 0 for other keys. */
function stepFromKey(key: string): number {
  if (key === "ArrowLeft") return -1;
  if (key === "ArrowRight") return 1;
  return 0;
}

/** Show a button for each menu, and the menu that is open. */
export function MenuBar(props: MenuBarProps): JSX.Element {
  const { menus } = props;
  const [open, setOpen] = useState<OpenMenu | null>(null);
  /** The button that Tab goes to: the last one that had the focus. */
  const [tabStop, setTabStop] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const openMenu = open && menus[open.index];

  /** The index `step` places away. It goes round at the ends. */
  function neighbour(index: number, step: number): number {
    return (index + step + menus.length) % menus.length;
  }

  /** Open one menu below its button, in place of the one that is open. */
  function show(index: number): void {
    const button = buttons.current[index];
    if (!button) return;
    // The menu gives the focus back to the element that has it now. Not all browsers
    // focus a button on a press, and after a change of menu it is on the old one.
    button.focus();
    const { left, bottom } = button.getBoundingClientRect();
    setOpen({ index, position: { x: left, y: bottom } });
  }

  /** While a menu is open, change to the one at its side. */
  function handleKeyWhileOpen(event: KeyboardEvent): void {
    const step = stepFromKey(event.key);
    if (!open || step === 0) return;
    event.preventDefault();
    event.stopPropagation();
    show(neighbour(open.index, step));
  }

  /** While no menu is open, open one or move the focus. */
  function handleButtonKey(event: KeyboardEvent, index: number): void {
    if (open) return;
    const step = stepFromKey(event.key);
    const opens = event.key === "Enter" || event.key === " " || event.key === "ArrowDown";
    if (step === 0 && !opens) return;
    // Also prevents the click of the browser, which would close the menu again.
    event.preventDefault();
    event.stopPropagation();
    if (step !== 0) buttons.current[neighbour(index, step)]?.focus();
    // A key that ran an item can still be down; its repeats must not open the menu.
    else if (!event.repeat) show(index);
  }

  // The keys are taken in the capture phase, because `Menu` stops all keys.
  return (
    <div className="ss-menubar" onKeyDownCapture={handleKeyWhileOpen}>
      <div className="ss-menubar-buttons" role="menubar">
        {menus.map((menu, index) => {
          const isOpen = open?.index === index;
          return (
            <button
              key={index}
              ref={(element) => {
                buttons.current[index] = element;
              }}
              type="button"
              className={isOpen ? "ss-menubar-button is-open" : "ss-menubar-button"}
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              tabIndex={index === Math.min(tabStop, menus.length - 1) ? 0 : -1}
              onFocus={() => setTabStop(index)}
              onClick={() => (isOpen ? setOpen(null) : show(index))}
              onPointerEnter={(event) => {
                // A finger "enters" just before its press, and that click would close the menu.
                if (open && !isOpen && event.pointerType !== "touch") show(index);
              }}
              onKeyDown={(event) => handleButtonKey(event, index)}
              onKeyUp={(event) => {
                // Space can go up here after it ran an item. That must not make a click.
                if (event.key === " ") event.preventDefault();
              }}
            >
              {menu.label}
            </button>
          );
        })}
      </div>
      {open && openMenu && (
        <Menu
          // A new menu for each button, so that it takes the focus again.
          key={open.index}
          items={openMenu.items}
          position={open.position}
          label={openMenu.label}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
