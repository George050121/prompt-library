import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { THEME_STORAGE_KEY } from "@/lib/theme";

import { ThemeSync } from "./theme-sync";

const html = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  delete html.dataset.theme;
});

describe("ThemeSync", () => {
  it("shows the saved theme when it mounts", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "dark");
    render(<ThemeSync />);
    expect(html.dataset.theme).toBe("dark");
  });

  it("shows the system theme when none is saved", () => {
    render(<ThemeSync />);
    expect(html.dataset.theme).toBe("system");
  });

  it("follows a theme picked in another tab", () => {
    render(<ThemeSync />);
    act(() => {
      localStorage.setItem(THEME_STORAGE_KEY, "light");
      window.dispatchEvent(
        new StorageEvent("storage", { key: THEME_STORAGE_KEY }),
      );
    });
    expect(html.dataset.theme).toBe("light");
  });
});
