import { describe, expect, it } from "vitest";
import {
  isUiLanguage,
  normalizeUiLanguage,
  translate,
  UI_LANGUAGES,
} from "./i18n";
import { en, type TranslationKey } from "./i18n/en";
import { ru } from "./i18n/ru";

const enKeys = Object.keys(en) as TranslationKey[];
const ruKeys = Object.keys(ru);

function placeholders(value: string): string[] {
  return [...value.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1])
    .sort();
}

describe("i18n dictionaries", () => {
  it("has the same keys in English and Russian", () => {
    expect(enKeys.filter((key) => !(key in ru))).toEqual([]);
    expect(ruKeys.filter((key) => !(key in en))).toEqual([]);
  });

  it("has non-empty values for every key", () => {
    for (const key of enKeys) {
      expect(en[key].trim(), `en.${key}`).not.toBe("");
      expect(ru[key].trim(), `ru.${key}`).not.toBe("");
    }
  });

  it("keeps interpolation placeholders in sync", () => {
    for (const key of enKeys) {
      expect(placeholders(ru[key]), `ru.${key}`).toEqual(placeholders(en[key]));
    }
  });

  it("lists supported languages", () => {
    expect(UI_LANGUAGES).toEqual(["en", "ru"]);
  });
});

describe("translate", () => {
  it("returns the requested language", () => {
    expect(translate("en", "nav.chat")).toBe(en["nav.chat"]);
    expect(translate("ru", "nav.chat")).toBe(ru["nav.chat"]);
  });

  it("interpolates variables", () => {
    expect(translate("en", "chat.replyFailed", { detail: "timeout" })).toBe(
      "Couldn't get a reply: timeout",
    );
    expect(translate("ru", "settings.version", { version: "1.2.3" })).toBe(
      "Версия 1.2.3",
    );
  });

  it("keeps unknown placeholders untouched", () => {
    expect(translate("en", "chat.replyFailed", { other: "x" })).toBe(
      "Couldn't get a reply: {detail}",
    );
  });

  it("falls back to English for a missing Russian value", () => {
    const original = ru["nav.chat"];
    (ru as Record<string, string>)["nav.chat"] = "";
    try {
      expect(translate("ru", "nav.chat")).toBe(en["nav.chat"]);
    } finally {
      (ru as Record<string, string>)["nav.chat"] = original;
    }
  });
});

describe("language normalization", () => {
  it("accepts supported languages", () => {
    expect(isUiLanguage("en")).toBe(true);
    expect(isUiLanguage("ru")).toBe(true);
  });

  it("rejects everything else", () => {
    expect(isUiLanguage("de")).toBe(false);
    expect(isUiLanguage(undefined)).toBe(false);
    expect(isUiLanguage(null)).toBe(false);
    expect(isUiLanguage(42)).toBe(false);
  });

  it("normalizes unknown values to English", () => {
    const cases: unknown[] = [undefined, null, "", "de", 42, {}];
    for (const value of cases) {
      expect(normalizeUiLanguage(value)).toBe("en");
    }
    expect(normalizeUiLanguage("ru")).toBe("ru");
  });
});
