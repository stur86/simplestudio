import { useLayoutEffect, useState } from "react";
import type { MenuItem } from "../ui/Menu.tsx";

const KEY = "simplestudio.theme";
const THEMES = ["System", "Light", "Dark"] as const;
type Theme = (typeof THEMES)[number];

export type ThemeStorage = Pick<Storage, "getItem" | "setItem">;

function readTheme(storage?: ThemeStorage): Theme {
  try {
    const value = storage?.getItem(KEY);
    if (value === "Light" || value === "Dark") return value;
  } catch {
    // Storage may be unavailable in a private window.
  }
  return "System";
}

/** Apply the theme to the whole page, including dialogs, before the first paint. */
export function useTheme(storage?: ThemeStorage): MenuItem[] {
  const [theme, setTheme] = useState(() => readTheme(storage));
  useLayoutEffect(() => {
    const style = document.documentElement.style;
    if (theme === "System") style.removeProperty("color-scheme");
    else style.setProperty("color-scheme", theme.toLowerCase());
    return () => { style.removeProperty("color-scheme"); };
  }, [theme]);

  return THEMES.map((label) => ({
    label,
    checked: label === theme,
    run() {
      setTheme(label);
      try {
        storage?.setItem(KEY, label);
      } catch {
        // The choice still applies until the page closes.
      }
    },
  }));
}
