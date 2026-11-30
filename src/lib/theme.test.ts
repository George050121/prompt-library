import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_THEME,
  isThemeChoice,
  readTheme,
  setTheme,
  subscribeToTheme,
  THEME_STORAGE_KEY,
  themeScript,
} from "./theme";

const html = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  delete html.dataset.theme;
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** Runs the inline script the way the browser does while loading a page. */
const runThemeScript = () => new Function(themeScript)();

describe("isThemeChoice", () => {
  it("accepts the three themes and nothing else", () => {
    expect(isThemeChoice("light")).toBe(true);
    expect(isThemeChoice("dark")).toBe(true);
    expect(isThemeChoice("system")).toBe(true);
    expect(isThemeChoice("Dark")).toBe(false);
    expect(isThemeChoice("")).toBe(false);
    expect(isThemeChoice(null)).toBe(false);
  });
});

describe("readTheme", () => {
  it("is the default until a theme is saved", () => {
    expect(readTheme()).toBe(DEFAULT_THEME);
    expect(DEFAULT_THEME).toBe("system");
  });

  it("reads the saved theme", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    expect(readTheme()).toBe("dark");
  });

  it("ignores a value that isn't a theme", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "sepia");
    expect(readTheme()).toBe("system");
  });

  it("falls back to the default when storage is off", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(readTheme()).toBe("system");
  });
});

describe("setTheme", () => {
  it("saves the theme and shows it", () => {
    setTheme("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(html.dataset.theme).toBe("dark");
  });

  it("still shows the theme when storage is off", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    setTheme("light");
    expect(html.dataset.theme).toBe("light");
  });
});

describe("subscribeToTheme", () => {
  it("hears changes made in this tab", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeToTheme(onChange);
    setTheme("dark");
    expect(onChange).toHaveBeenCalledTimes(1);

    unsubscribe();
    setTheme("light");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("hears changes made in other tabs, and only to the theme", () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeToTheme(onChange);
    window.dispatchEvent(
      new StorageEvent("storage", { key: "something-else" }),
    );
    expect(onChange).not.toHaveBeenCalled();

    window.dispatchEvent(
      new StorageEvent("storage", { key: THEME_STORAGE_KEY }),
    );
    // Clearing all of storage in another tab sends a null key.
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(onChange).toHaveBeenCalledTimes(2);
    unsubscribe();
  });
});

describe("themeScript", () => {
  it("shows the saved theme", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    runThemeScript();
    expect(html.dataset.theme).toBe("dark");
  });

  it("leaves the page alone when nothing valid is saved", () => {
    runThemeScript();
    expect(html.dataset.theme).toBeUndefined();

    localStorage.setItem(THEME_STORAGE_KEY, '"><img src=x>');
    runThemeScript();
    expect(html.dataset.theme).toBeUndefined();
  });

  it("doesn't throw when storage is off", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(runThemeScript).not.toThrow();
    expect(html.dataset.theme).toBeUndefined();
  });
});
