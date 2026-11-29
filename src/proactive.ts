export const FOLLOW_UP_MS = 5 * 60_000;
export const RANDOM_IDLE_MS = 30 * 60_000;
export const GREETING_AWAY_MS = 30 * 60_000;
export const COOLDOWN_MS = 30 * 60_000;
export const UNANSWERED_FOLLOW_UP_EXTRA_MS = 60 * 60_000;
export const TICK_MS = 10_000;
export const PROACTIVE_STORAGE_KEY = "vrm.proactive.v1";
export const PROACTIVE_KIND_STORAGE_KEY = "vrm.proactive.kind.v1";

export type ProactiveReplyKind = "follow-up" | "random" | "greeting";

export type ProactiveGates = {
  now: number;
  enabled: boolean;
  ready: boolean;
  busy: boolean;
  hasPending: boolean;
  isGroupChat: boolean;
  lastInteractionAt: number;
  lastProactiveAt: number;
  lastBotMessageAt: number | null;
  lastUserMessageAt: number | null;
  lastProactiveKind: ProactiveReplyKind | null;
};

export const effectiveCooldownMs = (g: ProactiveGates): number =>
  g.lastProactiveKind === "follow-up" &&
  (g.lastUserMessageAt === null || g.lastUserMessageAt < g.lastProactiveAt)
    ? COOLDOWN_MS + UNANSWERED_FOLLOW_UP_EXTRA_MS
    : COOLDOWN_MS;

const canSpeak = (g: ProactiveGates): boolean =>
  g.enabled &&
  g.ready &&
  !g.busy &&
  !g.hasPending &&
  !g.isGroupChat &&
  g.now - g.lastProactiveAt >= effectiveCooldownMs(g);

export const shouldFollowUp = (g: ProactiveGates): boolean =>
  canSpeak(g) &&
  g.lastBotMessageAt !== null &&
  g.lastBotMessageAt > (g.lastUserMessageAt ?? 0) &&
  g.now - g.lastBotMessageAt >= FOLLOW_UP_MS;

export const shouldFireRandom = (g: ProactiveGates): boolean => {
  if (!canSpeak(g)) return false;
  const anchors = [g.lastBotMessageAt, g.lastUserMessageAt].filter(
    (value): value is number => value !== null,
  );
  if (!anchors.length) return false;
  const anchor = Math.max(...anchors);
  return anchor > 0 && g.now - anchor >= RANDOM_IDLE_MS;
};

export const shouldGreetOnFocus = (g: ProactiveGates & { awayMs: number }): boolean =>
  canSpeak(g) && g.awayMs >= GREETING_AWAY_MS;

type ProactiveMap = Record<string, number>;
type ProactiveKindMap = Record<string, ProactiveReplyKind>;

const PROACTIVE_KINDS: readonly ProactiveReplyKind[] = ["follow-up", "random", "greeting"];

const readMap = (): ProactiveMap => {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(PROACTIVE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const map: ProactiveMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value)) map[key] = value;
    }
    return map;
  } catch {
    return {};
  }
};

const readKindMap = (): ProactiveKindMap => {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(PROACTIVE_KIND_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const map: ProactiveKindMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (PROACTIVE_KINDS.includes(value as ProactiveReplyKind)) {
        map[key] = value as ProactiveReplyKind;
      }
    }
    return map;
  } catch {
    return {};
  }
};

export const loadLastProactiveAt = (characterId: string): number =>
  readMap()[characterId] ?? 0;

export const saveLastProactiveAt = (characterId: string, at: number): void => {
  if (typeof localStorage === "undefined") return;
  try {
    const map = readMap();
    map[characterId] = at;
    localStorage.setItem(PROACTIVE_STORAGE_KEY, JSON.stringify(map));
  } catch {}
};

export const loadLastProactiveKind = (characterId: string): ProactiveReplyKind | null =>
  readKindMap()[characterId] ?? null;

export const saveLastProactiveKind = (
  characterId: string,
  kind: ProactiveReplyKind,
): void => {
  if (typeof localStorage === "undefined") return;
  try {
    const map = readKindMap();
    map[characterId] = kind;
    localStorage.setItem(PROACTIVE_KIND_STORAGE_KEY, JSON.stringify(map));
  } catch {}
};
