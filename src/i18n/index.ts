import { en, type TranslationKey } from "./en";
import { ru } from "./ru";

export type { TranslationKey } from "./en";

export type UiLanguage = "en" | "ru";

export type TranslationVars = Record<string, string | number>;

export const UI_LANGUAGES: readonly UiLanguage[] = ["en", "ru"];

export function isUiLanguage(value: unknown): value is UiLanguage {
  return value === "en" || value === "ru";
}

export function normalizeUiLanguage(value: unknown): UiLanguage {
  return isUiLanguage(value) ? value : "en";
}

export function translate(
  language: UiLanguage,
  key: TranslationKey,
  vars?: TranslationVars,
): string {
  const template = (language === "ru" && ru[key]) || en[key] || key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}
