import { useSyncExternalStore } from "react";

const noSubscription = () => () => {};

/**
 * How to write a keyboard shortcut with Cmd or Ctrl: "⌘S" and "⌘↩" on Apple
 * devices, "Ctrl+S" and "Ctrl+Enter" elsewhere. Null during server rendering,
 * which can't tell.
 */
export function useShortcutLabel(key: string): string | null {
  return useSyncExternalStore(
    noSubscription,
    () =>
      /Mac|iPhone|iPad/.test(navigator.userAgent)
        ? `⌘${key === "Enter" ? "↩" : key}`
        : `Ctrl+${key}`,
    () => null,
  );
}

/**
 * The key that goes with letters in shortcuts: "⌘" on Apple devices, "Ctrl"
 * elsewhere. Null during server rendering.
 */
export function useModifierKey(): "⌘" | "Ctrl" | null {
  return useSyncExternalStore(
    noSubscription,
    () => (/Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘" : "Ctrl"),
    () => null,
  );
}
