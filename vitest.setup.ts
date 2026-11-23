// Adds DOM matchers such as toBeInTheDocument() to expect().
import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Unmount rendered components after each test. Testing Library only does this
// automatically when test globals are enabled, which they aren't here.
afterEach(() => {
  cleanup();
});
