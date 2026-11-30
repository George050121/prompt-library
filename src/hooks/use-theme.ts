"use client";

import { useSyncExternalStore } from "react";

import {
  DEFAULT_THEME,
  readTheme,
  setTheme,
  subscribeToTheme,
  type ThemeChoice,
} from "@/lib/theme";

/**
 * The theme choice and a function to change it. The server doesn't know the
 * choice, so the first render after loading uses the default, then updates.
 * Fine for menus and toasts; the page's colors come from CSS and never wait.
 */
export function useTheme(): {
  theme: ThemeChoice;
  setTheme: (theme: ThemeChoice) => void;
} {
  const theme = useSyncExternalStore(
    subscribeToTheme,
    readTheme,
    () => DEFAULT_THEME,
  );
  return { theme, setTheme };
}
