import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  normalizeUiLanguage,
  translate,
  type TranslationKey,
  type TranslationVars,
  type UiLanguage,
} from "./i18n";
import { readSettings } from "./store";

export const UI_LANGUAGE_STORAGE_KEY = "vrm-ui-language";

const listeners = new Set<() => void>();
let currentLanguage: UiLanguage = readStoredLanguage();

function readStoredLanguage(): UiLanguage {
  try {
    return normalizeUiLanguage(localStorage.getItem(UI_LANGUAGE_STORAGE_KEY));
  } catch {
    return "en";
  }
}

export function initialUiLanguage(): UiLanguage {
  return readStoredLanguage();
}

export function currentUiLanguage(): UiLanguage {
  return currentLanguage;
}

export function applyUiLanguage(language: UiLanguage): void {
  const next = normalizeUiLanguage(language);
  currentLanguage = next;
  try {
    localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, next);
  } catch {
    // Storage can be unavailable in restricted webviews; the in-memory language still applies.
  }
  if (typeof document !== "undefined") {
    document.documentElement.lang = next;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUiLanguage(): UiLanguage {
  return useSyncExternalStore(subscribe, currentUiLanguage, () => "en");
}

export function useT(): (key: TranslationKey, vars?: TranslationVars) => string {
  const language = useUiLanguage();
  return (key, vars) => translate(language, key, vars);
}

export async function writeUiLanguage(language: UiLanguage): Promise<void> {
  applyUiLanguage(language);
  await invoke("write_ui_language", { language });
}

export async function listenUiLanguageChanges(
  onChange?: (language: UiLanguage) => void,
): Promise<() => void> {
  return listen<UiLanguage>("ui-language-changed", ({ payload }) => {
    if (payload !== "en" && payload !== "ru") return;
    applyUiLanguage(payload);
    onChange?.(payload);
  });
}

/**
 * Applies the locally cached language synchronously (so the first render is
 * already localized), then syncs with persisted settings and other windows.
 */
export function initUiLanguage(): void {
  applyUiLanguage(initialUiLanguage());
  void readSettings()
    .then((settings) => applyUiLanguage(normalizeUiLanguage(settings.uiLanguage)))
    .catch(() => {});
  void listenUiLanguageChanges().catch(() => {});
}
