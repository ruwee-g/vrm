import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COOLDOWN_MS,
  GREETING_AWAY_MS,
  IDLE_MS,
  PROACTIVE_STORAGE_KEY,
  TICK_MS,
  loadLastProactiveAt,
  saveLastProactiveAt,
  shouldFireIdle,
  shouldGreetOnFocus,
  type ProactiveGates,
} from "./proactive";

const NOW = 1_000_000;

const gates = (overrides: Partial<ProactiveGates> = {}): ProactiveGates => ({
  now: NOW,
  enabled: true,
  ready: true,
  busy: false,
  hasPending: false,
  isGroupChat: false,
  lastInteractionAt: NOW - IDLE_MS,
  lastProactiveAt: NOW - COOLDOWN_MS,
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

afterEach(() => vi.unstubAllGlobals());

describe("proactive constants", () => {
  it("exposes the expected timing constants and storage key", () => {
    expect({
      IDLE_MS,
      COOLDOWN_MS,
      GREETING_AWAY_MS,
      TICK_MS,
      PROACTIVE_STORAGE_KEY,
    }).toEqual({
      IDLE_MS: 300_000,
      COOLDOWN_MS: 1_800_000,
      GREETING_AWAY_MS: 300_000,
      TICK_MS: 10_000,
      PROACTIVE_STORAGE_KEY: "vrm.proactive.v1",
    });
  });
});

describe("shouldFireIdle", () => {
  it("does not fire when proactive replies are disabled", () => {
    expect(shouldFireIdle(gates({ enabled: false }))).toBe(false);
  });

  it("does not fire when the model is not ready", () => {
    expect(shouldFireIdle(gates({ ready: false }))).toBe(false);
  });

  it("does not fire while the avatar is busy", () => {
    expect(shouldFireIdle(gates({ busy: true }))).toBe(false);
  });

  it("does not fire during the cooldown after a proactive message", () => {
    expect(shouldFireIdle(gates({ lastProactiveAt: NOW - COOLDOWN_MS + 1 }))).toBe(false);
  });

  it("does not fire when messages are pending", () => {
    expect(shouldFireIdle(gates({ hasPending: true }))).toBe(false);
  });

  it("does not fire in a group chat", () => {
    expect(shouldFireIdle(gates({ isGroupChat: true }))).toBe(false);
  });

  it("does not fire before the idle threshold", () => {
    expect(shouldFireIdle(gates({ lastInteractionAt: NOW - IDLE_MS + 1 }))).toBe(false);
  });

  it("fires exactly at the idle threshold", () => {
    expect(shouldFireIdle(gates())).toBe(true);
  });

  it("fires after the idle threshold", () => {
    expect(shouldFireIdle(gates({ lastInteractionAt: NOW - IDLE_MS - 1 }))).toBe(true);
  });
});

describe("shouldGreetOnFocus", () => {
  it("does not greet when away time is below the greeting threshold", () => {
    expect(shouldGreetOnFocus({ ...gates(), awayMs: GREETING_AWAY_MS - 1 })).toBe(false);
  });

  it("greets once away time reaches the threshold", () => {
    expect(shouldGreetOnFocus({ ...gates(), awayMs: GREETING_AWAY_MS })).toBe(true);
  });

  it("does not greet again during the cooldown", () => {
    const withRecentProactive = gates({ lastProactiveAt: NOW - COOLDOWN_MS + 1 });
    expect(shouldGreetOnFocus({ ...withRecentProactive, awayMs: GREETING_AWAY_MS })).toBe(false);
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
