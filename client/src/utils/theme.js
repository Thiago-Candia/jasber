const STORAGE_KEY = "theme";

const readStoredTheme = () => {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "dark" || value === "light" ? value : null;
  } catch {
    return null;
  }
};

const prefersDark = () => Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches);

export const prefersReducedMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

export const getInitialTheme = () => readStoredTheme() ?? (prefersDark() ? "dark" : "light");

export const storeTheme = (theme) => {
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
};

export const THEME_COLORS = { light: "#fffdf9", dark: "#25231f" };

export const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme] ?? THEME_COLORS.light);
};
