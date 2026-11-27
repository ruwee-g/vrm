export const IDLE_MS = 5 * 60_000;
export const COOLDOWN_MS = 30 * 60_000;
export const GREETING_AWAY_MS = 5 * 60_000;
export const TICK_MS = 10_000;
export const PROACTIVE_STORAGE_KEY = "vrm.proactive.v1";

export type ProactiveGates = {
  now: number;
  enabled: boolean;
  ready: boolean;
  busy: boolean;
  hasPending: boolean;
  isGroupChat: boolean;
  lastInteractionAt: number;
  lastProactiveAt: number;
};

const canSpeak = (g: ProactiveGates): boolean =>
  g.enabled &&
  g.ready &&
  !g.busy &&
  !g.hasPending &&
  !g.isGroupChat &&
  g.now - g.lastProactiveAt >= COOLDOWN_MS;

export const shouldFireIdle = (g: ProactiveGates): boolean =>
  canSpeak(g) && g.now - g.lastInteractionAt >= IDLE_MS;

export const shouldGreetOnFocus = (g: ProactiveGates & { awayMs: number }): boolean =>
  canSpeak(g) && g.awayMs >= GREETING_AWAY_MS;

type ProactiveMap = Record<string, number>;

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
