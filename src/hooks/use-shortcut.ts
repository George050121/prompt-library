import { useEffect, useRef } from "react";

import { isKey, isPlainKeyPress } from "@/lib/shortcuts";

/**
 * Runs `handler` when `key` is pressed on its own (see isPlainKeyPress), while
 * the component is shown. A page kept in the background doesn't listen.
 */
export function useShortcut(
  key: string,
  handler: (event: KeyboardEvent) => void,
  enabled = true,
) {
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });

  useEffect(() => {
    if (!enabled) return;
    function onKeyDown(event: KeyboardEvent) {
      if (!isPlainKeyPress(event) || !isKey(event, key)) return;
      event.preventDefault();
      latest.current(event);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [key, enabled]);
}
