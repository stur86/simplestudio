import { useLayoutEffect, useState } from "react";
import type { MenuItem } from "../ui/Menu.tsx";

const KEY = "simplestudio.theme";
const THEMES = ["System", "Light", "Dark"] as const;
type Theme = (typeof THEMES)[number];

function readTheme(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    if (value === "Light" || value === "Dark") return value;
  } catch {
    // Storage may be unavailable in a private window.
  }
  return "System";
}

/** Apply the theme to the whole page, including dialogs, before the first paint. */
export function useTheme(): MenuItem[] {
  const [theme, setTheme] = useState(readTheme);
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
        localStorage.setItem(KEY, label);
      } catch {
        // The choice still applies until the page closes.
      }
    },
  }));
}
