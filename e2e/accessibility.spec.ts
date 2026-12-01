import { expect, type Page, test } from "@playwright/test";

import { expectNoViolations, SIZES, useTheme } from "./support/axe";

// Automated accessibility checks with axe, against WCAG 2.2 A and AA, on the
// pages a signed-out visitor can reach. Signed-in pages are checked in
// e2e/flows/accessibility.spec.ts.

const pages = [
  {
    name: "sign-in",
    path: "/sign-in",
    ready: (page: Page) =>
      expect(
        page.getByRole("button", { name: "Continue with GitHub" }),
      ).toBeEnabled(),
  },
  {
    // The error box after a failed sign-in: red text on a red tint.
    name: "sign-in error",
    path: "/sign-in?error=access_denied",
    ready: (page: Page) =>
      expect(page.getByText(/sign-in didn.t finish/)).toBeVisible(),
  },
  {
    name: "not found",
    // Under /sign-in, so the proxy lets a signed-out visitor through to it.
    path: "/sign-in/no-such-page",
    ready: (page: Page) =>
      expect(
        page.getByRole("heading", { name: "Page not found" }),
      ).toBeVisible(),
  },
];

for (const theme of ["light", "dark"] as const) {
  for (const size of SIZES) {
    for (const { name, path, ready } of pages) {
      test(`${name} page, ${theme} theme, ${size.name}`, async ({ page }) => {
        await useTheme(page, theme);
        await page.setViewportSize(size);
        await page.goto(path);
        await ready(page);

        await expectNoViolations(page);
      });
    }
  }
}
