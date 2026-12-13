import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { type Theme } from "./store";

const THEME_STORAGE_KEY = "vrm-theme";

// The light theme is temporarily unavailable, so the app always runs dark.
const FORCED_THEME: Theme = "dark";

export function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

export function applyTheme(_theme: Theme): void {
  document.documentElement.dataset.theme = FORCED_THEME;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, FORCED_THEME);
  } catch {
    // Storage can be unavailable in restricted webviews; the DOM theme still applies.
  }
}

export function initialTheme(): Theme {
  return FORCED_THEME;
}

export async function syncThemeFromSettings(): Promise<void> {
  applyTheme(FORCED_THEME);
}

export async function writeTheme(_theme: Theme): Promise<void> {
  applyTheme(FORCED_THEME);
  await invoke("write_theme", { theme: FORCED_THEME });
}

export async function listenThemeChanges(
  onChange?: (theme: Theme) => void,
): Promise<() => void> {
  return listen<Theme>("theme-changed", ({ payload }) => {
    if (!isTheme(payload)) return;
    applyTheme(payload);
    onChange?.(FORCED_THEME);
  });
}
