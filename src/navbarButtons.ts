import type { TranslationKey } from "./i18n";

export const NAVBAR_BUTTONS = [
  { id: "chat", labelKey: "nav.chat", locked: true },
  { id: "group", labelKey: "nav.group" },
  { id: "screen", labelKey: "nav.screen" },
  { id: "bg", labelKey: "nav.bg" },
  { id: "scene", labelKey: "nav.scene" },
  { id: "reactions", labelKey: "nav.reactions" },
  { id: "mic", labelKey: "nav.mic" },
  { id: "view", labelKey: "nav.view" },
  { id: "display", labelKey: "nav.display" },
  { id: "user", labelKey: "nav.user" },
  { id: "outfit", labelKey: "nav.outfit" },
  { id: "settings", labelKey: "nav.settings", locked: true },
  { id: "power", labelKey: "nav.power", locked: true },
] as const satisfies readonly {
  id: string;
  labelKey: TranslationKey;
  locked?: boolean;
}[];

export type NavbarButtonId = (typeof NAVBAR_BUTTONS)[number]["id"];

const BUTTON_IDS = new Set<string>(NAVBAR_BUTTONS.map((button) => button.id));
const LOCKED_IDS = new Set<string>(
  NAVBAR_BUTTONS.filter((button) => "locked" in button && button.locked).map(
    (button) => button.id,
  ),
);

export function isLockedNavbarButton(id: string): boolean {
  return LOCKED_IDS.has(id);
}

/** Drop unknown and forced-visible ids so persisted settings stay clean. */
export function normalizeHiddenNavbarButtons(value: unknown): NavbarButtonId[] {
  if (!Array.isArray(value)) return [];
  const result: NavbarButtonId[] = [];
  for (const id of value) {
    if (
      typeof id === "string" &&
      BUTTON_IDS.has(id) &&
      !LOCKED_IDS.has(id) &&
      !result.includes(id as NavbarButtonId)
    ) {
      result.push(id as NavbarButtonId);
    }
  }
  return result;
}

export function isNavbarButtonVisible(
  id: string,
  hidden: readonly string[],
): boolean {
  return LOCKED_IDS.has(id) || !hidden.includes(id);
}
