"use client";

import { useLayoutEffect } from "react";

import { applyTheme, readTheme, subscribeToTheme } from "@/lib/theme";

/**
 * Keeps <html>'s theme attribute in step with the saved choice. The inline
 * script sets it while the page loads; this sets it again when another tab
 * changes the theme, and after React's development-only remount clears it.
 */
export function ThemeSync() {
  useLayoutEffect(() => {
    const sync = () => applyTheme(readTheme());
    sync();
    return subscribeToTheme(sync);
  }, []);
  return null;
}
