// Light, dark or system theme. The choice lives in localStorage and as a
// `data-theme` attribute on <html>, which the CSS reads: "dark" is dark,
// "light" is light, and anything else follows the system setting. An inline
// script in the root layout sets the attribute before the first paint, so a
// page never flashes the wrong theme.

export const THEME_CHOICES = ["light", "dark", "system"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

/** Used until someone picks a theme. */
export const DEFAULT_THEME: ThemeChoice = "system";

/** The localStorage key, which the inline script reads too. */
export const THEME_STORAGE_KEY = "theme";

/** Fired on window when this tab changes the theme. */
const THEME_EVENT = "themechange";

export const isThemeChoice = (value: unknown): value is ThemeChoice =>
  THEME_CHOICES.includes(value as ThemeChoice);

/** The saved choice, or the default if there isn't one or storage is off. */
export function readTheme(): ThemeChoice {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Shows a theme without saving it. */
export function applyTheme(theme: ThemeChoice) {
  document.documentElement.dataset.theme = theme;
}

/** Saves and shows a theme, in this tab and, through storage events, others. */
export function setTheme(theme: ThemeChoice) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage is off (for example in some private windows). The theme still
    // changes, but only until the page reloads.
  }
  applyTheme(theme);
  window.dispatchEvent(new Event(THEME_EVENT));
}

/** Calls `onChange` when the theme changes here or in another tab. */
export function subscribeToTheme(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_STORAGE_KEY || event.key === null) onChange();
  };
  window.addEventListener(THEME_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * The inline script for the root layout's <head>: shows the saved theme while
 * the page is still loading. Kept small and self-contained, since it runs
 * before any of the app's code.
 */
export const themeScript = `(function(){try{var t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});if(${JSON.stringify(THEME_CHOICES)}.indexOf(t)>-1)document.documentElement.dataset.theme=t}catch(e){}})()`;
