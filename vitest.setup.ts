// Adds DOM matchers such as toBeInTheDocument() to expect().
import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { toast } from "sonner";
import { afterAll, afterEach } from "vitest";

// Unmount rendered components after each test. Testing Library only does this
// automatically when test globals are enabled, which they aren't here.
afterEach(() => {
  cleanup();
});

// Sonner finishes closing a toast on timers that outlive its toaster, the
// longest 200 ms. If one fires after the test file's jsdom is torn down, it
// throws "window is not defined" and fails the run. So once a file has shown
// toasts, let those timers run out first.
afterAll(async () => {
  if (toast.getHistory().length === 0) return;
  await new Promise((resolve) => setTimeout(resolve, 300));
});

// Browser stand-ins for jsdom. Some tests (such as route handlers) run in Node
// instead, with no window.
if (typeof window !== "undefined") {
  // jsdom has no matchMedia. Sonner's toaster reads it to follow the system
  // theme, so tests get one that never matches.
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList;
  }

  // jsdom has no pointer capture. Sonner captures the pointer when a toast is
  // pressed (to let you swipe it away), which clicking a toast's button does.
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;

  // jsdom doesn't lay anything out, so it has no scrollIntoView. The command
  // palette scrolls its highlighted result into view.
  Element.prototype.scrollIntoView ??= () => {};
}
