import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Automated accessibility checks with axe, against WCAG 2.2 A and AA. These
// cover the pages a signed-out visitor can reach; signed-in pages come with
// the end-to-end suite in PRO-41.

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Fails with a readable list of what axe found on the page. */
async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG)
    .analyze();
  expect(
    violations.map(
      (violation) =>
        `${violation.id} (${violation.impact}): ${violation.help} — ${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")}`,
    ),
  ).toEqual([]);
}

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

const sizes = [
  { name: "phone", width: 375, height: 812 },
  { name: "desktop", width: 1280, height: 800 },
];

for (const theme of ["light", "dark"] as const) {
  for (const size of sizes) {
    for (const { name, path, ready } of pages) {
      test(`${name} page, ${theme} theme, ${size.name}`, async ({ page }) => {
        await page.addInitScript((value) => {
          localStorage.setItem("theme", value);
        }, theme);
        await page.setViewportSize(size);
        await page.goto(path);
        await ready(page);

        await expectNoViolations(page);
      });
    }
  }
}
