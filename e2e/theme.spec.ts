import { expect, type Page, test } from "@playwright/test";

// The theme comes from an inline script in <head>, before the first paint.
// These tests block the app's JavaScript, so the only thing that can set the
// theme is that script: if the page is dark here, it never flashes light.

async function blockAppScripts(page: Page) {
  await page.route("**/_next/static/**/*.js", (route) => route.abort());
}

async function saveTheme(page: Page, theme: string) {
  await page.addInitScript((value) => {
    localStorage.setItem("theme", value);
  }, theme);
}

/** "dark" or "light": the dark theme's colors set color-scheme along with them. */
const colorScheme = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test("a saved dark theme shows before the app's code loads", async ({
  page,
}) => {
  await blockAppScripts(page);
  await saveTheme(page, "dark");
  await page.goto("/sign-in");

  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await colorScheme(page)).toBe("dark");
});

test("with no saved theme, the page follows the system setting", async ({
  page,
}) => {
  await blockAppScripts(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/sign-in");
  expect(await colorScheme(page)).toBe("dark");
  const dark = await background(page);

  await page.emulateMedia({ colorScheme: "light" });
  expect(await colorScheme(page)).toBe("light");
  expect(await background(page)).not.toBe(dark);
});

test("a saved light theme wins over a dark system setting", async ({
  page,
}) => {
  await blockAppScripts(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await saveTheme(page, "light");
  await page.goto("/sign-in");

  expect(await colorScheme(page)).toBe("light");
});
