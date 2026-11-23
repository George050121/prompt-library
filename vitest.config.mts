import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Unit and component tests (src/**/*.test.ts[x]). Playwright end-to-end tests live
// in e2e/ and run separately with `npm run test:e2e`.
// Vitest can't render async Server Components; cover those with end-to-end tests.
export default defineConfig({
  plugins: [react()],
  // Resolve the `@/` import alias from tsconfig.json (built into Vite 8).
  resolve: { tsconfigPaths: true },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./vitest.setup.ts"],
  },
});
