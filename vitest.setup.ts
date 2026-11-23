// Adds DOM matchers such as toBeInTheDocument() to expect().
import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Unmount rendered components after each test. Testing Library only does this
// automatically when test globals are enabled, which they aren't here.
afterEach(() => {
  cleanup();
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
}
