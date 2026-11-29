import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COOLDOWN_MS,
  FOLLOW_UP_MS,
  GREETING_AWAY_MS,
  PROACTIVE_KIND_STORAGE_KEY,
  PROACTIVE_STORAGE_KEY,
  RANDOM_IDLE_MS,
  TICK_MS,
  UNANSWERED_FOLLOW_UP_EXTRA_MS,
  effectiveCooldownMs,
  loadLastProactiveAt,
  loadLastProactiveKind,
  saveLastProactiveAt,
  saveLastProactiveKind,
  shouldFireRandom,
  shouldFollowUp,
  shouldGreetOnFocus,
  type ProactiveGates,
} from "./proactive";

const NOW = 20_000_000;

const gates = (overrides: Partial<ProactiveGates> = {}): ProactiveGates => ({
  now: NOW,
  enabled: true,
  ready: true,
  busy: false,
  hasPending: false,
  isGroupChat: false,
  lastInteractionAt: NOW - FOLLOW_UP_MS,
  lastProactiveAt: NOW - COOLDOWN_MS,
  lastBotMessageAt: NOW - FOLLOW_UP_MS,
  lastUserMessageAt: null,
  lastProactiveKind: null,
  ...overrides,
});

const storage = (entries: Record<string, string> = {}) => {
  const data = new Map(Object.entries(entries));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    raw: (key: string) => data.get(key),
  };
};

const unansweredFollowUp = (overrides: Partial<ProactiveGates> = {}): ProactiveGates =>
  gates({
    lastProactiveAt: NOW - COOLDOWN_MS,
    lastProactiveKind: "follow-up",
    lastUserMessageAt: null,
    ...overrides,
  });

afterEach(() => vi.unstubAllGlobals());

describe("proactive constants", () => {
  it("exposes the expected timing constants and storage keys", () => {
    expect({
      FOLLOW_UP_MS,
      RANDOM_IDLE_MS,
      GREETING_AWAY_MS,
      COOLDOWN_MS,
      UNANSWERED_FOLLOW_UP_EXTRA_MS,
      TICK_MS,
      PROACTIVE_STORAGE_KEY,
      PROACTIVE_KIND_STORAGE_KEY,
    }).toEqual({
      FOLLOW_UP_MS: 300_000,
      RANDOM_IDLE_MS: 1_800_000,
      GREETING_AWAY_MS: 1_800_000,
      COOLDOWN_MS: 1_800_000,
      UNANSWERED_FOLLOW_UP_EXTRA_MS: 3_600_000,
      TICK_MS: 10_000,
      PROACTIVE_STORAGE_KEY: "vrm.proactive.v1",
      PROACTIVE_KIND_STORAGE_KEY: "vrm.proactive.kind.v1",
    });
  });
});

describe("shouldFollowUp", () => {
  it("does not fire when proactive replies are disabled", () => {
    expect(shouldFollowUp(gates({ enabled: false }))).toBe(false);
  });

  it("does not fire when the model is not ready", () => {
    expect(shouldFollowUp(gates({ ready: false }))).toBe(false);
  });

  it("does not fire while the avatar is busy", () => {
    expect(shouldFollowUp(gates({ busy: true }))).toBe(false);
  });

  it("does not fire during the cooldown after a proactive message", () => {
    expect(shouldFollowUp(gates({ lastProactiveAt: NOW - COOLDOWN_MS + 1 }))).toBe(false);
  });

  it("does not fire when messages are pending", () => {
    expect(shouldFollowUp(gates({ hasPending: true }))).toBe(false);
  });

  it("does not fire in a group chat", () => {
    expect(shouldFollowUp(gates({ isGroupChat: true }))).toBe(false);
  });

  it("does not fire if the user spoke last", () => {
    expect(
      shouldFollowUp(gates({ lastUserMessageAt: NOW - FOLLOW_UP_MS + 1 })),
    ).toBe(false);
  });

  it("does not fire before five minutes have passed", () => {
    expect(shouldFollowUp(gates({ lastBotMessageAt: NOW - FOLLOW_UP_MS + 1 }))).toBe(false);
  });

  it("fires exactly at five minutes", () => {
    expect(shouldFollowUp(gates())).toBe(true);
  });

  it("fires after five minutes", () => {
    expect(shouldFollowUp(gates({ lastBotMessageAt: NOW - FOLLOW_UP_MS - 1 }))).toBe(true);
  });

  it("does not fire at all without a bot message", () => {
    expect(shouldFollowUp(gates({ lastBotMessageAt: null }))).toBe(false);
  });
});

describe("shouldFireRandom", () => {
  it("does not fire before thirty minutes have passed", () => {
    expect(
      shouldFireRandom(gates({ lastBotMessageAt: NOW - RANDOM_IDLE_MS + 1 })),
    ).toBe(false);
  });

  it("fires exactly at thirty minutes after the last bot message", () => {
    expect(shouldFireRandom(gates({ lastBotMessageAt: NOW - RANDOM_IDLE_MS }))).toBe(true);
  });

  it("counts the last user message as the anchor too", () => {
    expect(
      shouldFireRandom(
        gates({
          lastBotMessageAt: null,
          lastUserMessageAt: NOW - RANDOM_IDLE_MS,
        }),
      ),
    ).toBe(true);
  });

  it("does not fire without any messages", () => {
    expect(
      shouldFireRandom(gates({ lastBotMessageAt: null, lastUserMessageAt: null })),
    ).toBe(false);
  });

  it("respects the other gates", () => {
    const anchored = gates({ lastBotMessageAt: NOW - RANDOM_IDLE_MS });
    expect(shouldFireRandom({ ...anchored, isGroupChat: true })).toBe(false);
    expect(shouldFireRandom({ ...anchored, hasPending: true })).toBe(false);
    expect(shouldFireRandom({ ...anchored, lastProactiveAt: NOW - COOLDOWN_MS + 1 })).toBe(false);
  });
});

describe("unanswered follow-up escalation", () => {
  it("extends the cooldown to ninety minutes", () => {
    expect(effectiveCooldownMs(gates())).toBe(COOLDOWN_MS);
    expect(effectiveCooldownMs(unansweredFollowUp())).toBe(
      COOLDOWN_MS + UNANSWERED_FOLLOW_UP_EXTRA_MS,
    );
  });

  it("blocks follow-up until ninety minutes pass", () => {
    expect(shouldFollowUp(unansweredFollowUp())).toBe(false);
    expect(
      shouldFollowUp(
        unansweredFollowUp({
          lastProactiveAt: NOW - COOLDOWN_MS - UNANSWERED_FOLLOW_UP_EXTRA_MS + 1,
        }),
      ),
    ).toBe(false);
    expect(
      shouldFollowUp(
        unansweredFollowUp({
          lastProactiveAt: NOW - COOLDOWN_MS - UNANSWERED_FOLLOW_UP_EXTRA_MS,
        }),
      ),
    ).toBe(true);
  });

  it("blocks random replies during the extended cooldown", () => {
    const anchored = { lastBotMessageAt: NOW - RANDOM_IDLE_MS };
    expect(shouldFireRandom(unansweredFollowUp(anchored))).toBe(false);
    expect(
      shouldFireRandom(
        unansweredFollowUp({
          ...anchored,
          lastProactiveAt: NOW - COOLDOWN_MS - UNANSWERED_FOLLOW_UP_EXTRA_MS,
        }),
      ),
    ).toBe(true);
  });

  it("resets the extra cooldown once the user answers", () => {
    expect(
      shouldFollowUp(
        unansweredFollowUp({ lastUserMessageAt: NOW - COOLDOWN_MS + 1 }),
      ),
    ).toBe(true);
    expect(effectiveCooldownMs(unansweredFollowUp({ lastUserMessageAt: NOW }))).toBe(
      COOLDOWN_MS,
    );
  });
});

describe("shouldGreetOnFocus", () => {
  it("does not greet when away time is below thirty minutes", () => {
    expect(shouldGreetOnFocus({ ...gates(), awayMs: GREETING_AWAY_MS - 1 })).toBe(false);
  });

  it("greets once away time reaches thirty minutes", () => {
    expect(shouldGreetOnFocus({ ...gates(), awayMs: GREETING_AWAY_MS })).toBe(true);
  });

  it("respects the unanswered follow-up escalation", () => {
    expect(
      shouldGreetOnFocus({ ...unansweredFollowUp(), awayMs: GREETING_AWAY_MS }),
    ).toBe(false);
    expect(
      shouldGreetOnFocus({
        ...unansweredFollowUp({
          lastProactiveAt: NOW - COOLDOWN_MS - UNANSWERED_FOLLOW_UP_EXTRA_MS,
        }),
        awayMs: GREETING_AWAY_MS,
      }),
    ).toBe(true);
  });

  it("respects the other gates when greeting", () => {
    expect(shouldGreetOnFocus({ ...gates({ busy: true }), awayMs: GREETING_AWAY_MS })).toBe(false);
  });
});

describe("proactive timestamp storage", () => {
  it("returns 0 and ignores writes when localStorage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(loadLastProactiveAt("char-1")).toBe(0);
    expect(() => saveLastProactiveAt("char-1", NOW)).not.toThrow();
  });

  it("saves and loads timestamps as a per-character map", () => {
    const store = storage();
    vi.stubGlobal("localStorage", store);
    saveLastProactiveAt("char-1", 12_000);
    saveLastProactiveAt("char-2", 34_000);
    expect(loadLastProactiveAt("char-1")).toBe(12_000);
    expect(loadLastProactiveAt("char-2")).toBe(34_000);
    expect(loadLastProactiveAt("missing")).toBe(0);
    expect(store.raw(PROACTIVE_STORAGE_KEY)).toBe(
      JSON.stringify({ "char-1": 12_000, "char-2": 34_000 }),
    );
  });

  it("overwrites the timestamp for the same character", () => {
    vi.stubGlobal("localStorage", storage());
    saveLastProactiveAt("char-1", 12_000);
    saveLastProactiveAt("char-1", 56_000);
    expect(loadLastProactiveAt("char-1")).toBe(56_000);
  });

  it("ignores malformed stored data", () => {
    vi.stubGlobal(
      "localStorage",
      storage({ [PROACTIVE_STORAGE_KEY]: "not json" }),
    );
    expect(loadLastProactiveAt("char-1")).toBe(0);
  });

  it("ignores storage access errors", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    expect(loadLastProactiveAt("char-1")).toBe(0);
    expect(() => saveLastProactiveAt("char-1", NOW)).not.toThrow();
  });
});

describe("proactive kind storage", () => {
  it("returns null and ignores writes when localStorage is unavailable", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(loadLastProactiveKind("char-1")).toBeNull();
    expect(() => saveLastProactiveKind("char-1", "random")).not.toThrow();
  });

  it("saves and loads kinds as a per-character map", () => {
    const store = storage();
    vi.stubGlobal("localStorage", store);
    saveLastProactiveKind("char-1", "follow-up");
    saveLastProactiveKind("char-2", "greeting");
    expect(loadLastProactiveKind("char-1")).toBe("follow-up");
    expect(loadLastProactiveKind("char-2")).toBe("greeting");
    expect(loadLastProactiveKind("missing")).toBeNull();
    expect(store.raw(PROACTIVE_KIND_STORAGE_KEY)).toBe(
      JSON.stringify({ "char-1": "follow-up", "char-2": "greeting" }),
    );
  });

  it("overwrites the kind for the same character", () => {
    vi.stubGlobal("localStorage", storage());
    saveLastProactiveKind("char-1", "random");
    saveLastProactiveKind("char-1", "follow-up");
    expect(loadLastProactiveKind("char-1")).toBe("follow-up");
  });

  it("ignores malformed and unknown kinds", () => {
    vi.stubGlobal(
      "localStorage",
      storage({
        [PROACTIVE_KIND_STORAGE_KEY]: '{"broken":42,"idle":"idle","char-1":"random","bad":[1]}',
      }),
    );
    expect(loadLastProactiveKind("broken")).toBeNull();
    expect(loadLastProactiveKind("idle")).toBeNull();
    expect(loadLastProactiveKind("char-1")).toBe("random");
    expect(loadLastProactiveKind("bad")).toBeNull();
    vi.stubGlobal("localStorage", storage({ [PROACTIVE_KIND_STORAGE_KEY]: "not json" }));
    expect(loadLastProactiveKind("char-1")).toBeNull();
  });

  it("ignores storage access errors", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    expect(loadLastProactiveKind("char-1")).toBeNull();
    expect(() => saveLastProactiveKind("char-1", "random")).not.toThrow();
  });
});
