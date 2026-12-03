import { describe, expect, it } from "vitest";
import {
  MEMORY_BLOCK_MAX_CHARS,
  MEMORY_ITEM_MAX_CHARS,
  MEMORY_MAX_CANDIDATES,
  MEMORY_MAX_ITEMS,
  MEMORY_MIN_CONFIDENCE,
  effectiveConfidence,
  formatMemoryBlock,
  memorySimilarity,
  mergeMemoryItems,
  normalizeMemoryText,
  parseMemoryCandidates,
  rankMemories,
  type MemoryItem,
} from "./memory";

const DAY_MS = 86_400_000;
const NOW = 1_700_000_000_000;

function item(overrides: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: "mem-1",
    scope: "user",
    kind: "fact",
    text: "Пользователь любит кофе",
    confidence: 0.8,
    createdAt: NOW,
    lastSeenAt: NOW,
    sourceMessageId: "msg-1",
    ...overrides,
  };
}

describe("normalizeMemoryText", () => {
  it("trims bullets, quotes and repeated whitespace", () => {
    expect(normalizeMemoryText("  - «  Любит   кофе  »  ")).toBe("Любит кофе");
  });

  it("caps the text at the item limit", () => {
    const text = "а".repeat(MEMORY_ITEM_MAX_CHARS + 40);
    expect(normalizeMemoryText(text)).toHaveLength(MEMORY_ITEM_MAX_CHARS);
  });
});

describe("parseMemoryCandidates", () => {
  it("parses a clean JSON array", () => {
    const raw = JSON.stringify([
      { scope: "user", kind: "fact", text: "Пользователя зовут Марк", confidence: 0.95 },
    ]);
    expect(parseMemoryCandidates(raw)).toEqual([
      {
        scope: "user",
        kind: "fact",
        text: "Пользователя зовут Марк",
        confidence: 0.95,
      },
    ]);
  });

  it("parses JSON wrapped in a markdown fence", () => {
    const raw = [
      "```json",
      '[{"scope":"relationship","kind":"event","text":"Договорились о встрече","confidence":0.7}]',
      "```",
    ].join("\n");
    expect(parseMemoryCandidates(raw)).toEqual([
      {
        scope: "relationship",
        kind: "event",
        text: "Договорились о встрече",
        confidence: 0.7,
      },
    ]);
  });

  it("returns an empty list for garbage and invalid JSON", () => {
    expect(parseMemoryCandidates("")).toEqual([]);
    expect(parseMemoryCandidates("sorry, no facts")).toEqual([]);
    expect(parseMemoryCandidates("[{broken")).toEqual([]);
  });

  it("drops invalid scopes, kinds and empty text", () => {
    const raw = JSON.stringify([
      { scope: "pet", kind: "fact", text: "Кот", confidence: 0.9 },
      { scope: "user", kind: "rumor", text: "Слух", confidence: 0.9 },
      { scope: "user", kind: "fact", text: "   ", confidence: 0.9 },
    ]);
    expect(parseMemoryCandidates(raw)).toEqual([]);
  });

  it("clamps confidence and drops values below the minimum", () => {
    const raw = JSON.stringify([
      { scope: "user", kind: "fact", text: "Любит чай", confidence: 1.8 },
      { scope: "user", kind: "fact", text: "Ненавидит чай", confidence: MEMORY_MIN_CONFIDENCE - 0.01 },
      { scope: "user", kind: "fact", text: "Пьёт воду", confidence: Number.NaN },
    ]);
    expect(parseMemoryCandidates(raw)).toEqual([
      { scope: "user", kind: "fact", text: "Любит чай", confidence: 1 },
    ]);
  });

  it("caps the number of candidates", () => {
    const raw = JSON.stringify(
      Array.from({ length: MEMORY_MAX_CANDIDATES + 4 }, (_, index) => ({
        scope: "user",
        kind: "fact",
        text: `Факт ${index}`,
        confidence: 0.9,
      })),
    );
    expect(parseMemoryCandidates(raw)).toHaveLength(MEMORY_MAX_CANDIDATES);
  });
});

describe("mergeMemoryItems", () => {
  it("does not duplicate similar facts", () => {
    const merged = mergeMemoryItems(
      [item()],
      [{ scope: "user", kind: "fact", text: "Любит кофе", confidence: 0.9 }],
      { now: NOW + 1, idFactory: () => "new" },
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].confidence).toBe(0.9);
    expect(merged[0].lastSeenAt).toBe(NOW + 1);
  });

  it("keeps different scopes even with identical text", () => {
    const merged = mergeMemoryItems(
      [item()],
      [
        { scope: "character", kind: "fact", text: "Любит кофе", confidence: 0.9 },
      ],
      { now: NOW + 1, idFactory: () => "new" },
    );
    expect(merged).toHaveLength(2);
  });

  it("adds new candidates and keeps pinned items", () => {
    const pinned = item({ id: "pinned", text: "Работает программистом", pinned: true });
    const merged = mergeMemoryItems(
      [pinned],
      [{ scope: "user", kind: "preference", text: "Любит тишину", confidence: 0.6 }],
      { now: NOW + 1, sourceMessageId: "msg-2", idFactory: () => "new" },
    );
    expect(merged).toHaveLength(2);
    expect(merged.find((entry) => entry.id === "pinned")?.pinned).toBe(true);
    expect(merged.find((entry) => entry.id === "new")?.sourceMessageId).toBe("msg-2");
  });

  it("drops candidates below the confidence threshold", () => {
    const merged = mergeMemoryItems(
      [],
      [
        {
          scope: "user",
          kind: "fact",
          text: "Слишком неуверенно",
          confidence: MEMORY_MIN_CONFIDENCE - 0.01,
        },
      ],
      { now: NOW },
    );
    expect(merged).toEqual([]);
  });

  it("enforces the item limit and evicts the weakest unpinned item", () => {
    const merged = mergeMemoryItems(
      [
        item({ id: "pinned", text: "Закреплённый факт", confidence: 0.1, pinned: true }),
        item({ id: "weak", text: "Слабый факт", confidence: 0.2 }),
        item({ id: "strong", text: "Сильный факт", confidence: 0.9 }),
      ],
      [],
      { now: NOW, maxItems: 2 },
    );
    expect(merged.map((entry) => entry.id).sort()).toEqual(["pinned", "strong"]);
  });

  it("respects the default limit", () => {
    const existing = Array.from({ length: MEMORY_MAX_ITEMS }, (_, index) =>
      item({ id: `mem-${index}`, text: `Факт номер ${index}`, confidence: 0.5 }),
    );
    const merged = mergeMemoryItems(
      existing,
      [{ scope: "user", kind: "fact", text: "Ещё один факт", confidence: 0.9 }],
      { now: NOW },
    );
    expect(merged).toHaveLength(MEMORY_MAX_ITEMS);
    expect(merged.some((entry) => entry.text === "Ещё один факт")).toBe(true);
  });
});

describe("memorySimilarity", () => {
  it("scores overlapping wording highly and unrelated text low", () => {
    expect(memorySimilarity("Любит кофе", "Пользователь любит кофе")).toBeGreaterThan(0.7);
    expect(memorySimilarity("Любит кофе", "Работает программистом")).toBe(0);
  });
});

describe("effectiveConfidence", () => {
  it("halves confidence after the decay half-life", () => {
    const decayed = item({ confidence: 0.8, lastSeenAt: NOW });
    expect(effectiveConfidence(decayed, NOW + 90 * DAY_MS)).toBeCloseTo(0.4, 5);
  });

  it("does not decay pinned items", () => {
    const pinned = item({ confidence: 0.8, lastSeenAt: NOW, pinned: true });
    expect(effectiveConfidence(pinned, NOW + 900 * DAY_MS)).toBe(0.8);
  });
});

describe("rankMemories", () => {
  it("prefers memories relevant to the query", () => {
    const ranked = rankMemories(
      [
        item({ id: "coffee", text: "Любит кофе" }),
        item({ id: "work", text: "Работает программистом" }),
      ],
      "Расскажи, какой кофе я люблю",
      NOW,
    );
    expect(ranked[0].id).toBe("coffee");
  });

  it("keeps pinned memories near the top", () => {
    const ranked = rankMemories(
      [
        item({ id: "relevant", text: "Любит кофе", confidence: 1 }),
        item({ id: "pinned", text: "Работает программистом", confidence: 0.1, pinned: true }),
      ],
      "Кофе",
      NOW,
    );
    expect(ranked[0].id).toBe("pinned");
  });

  it("limits the number of returned items", () => {
    const items = Array.from({ length: 5 }, (_, index) =>
      item({ id: `mem-${index}`, text: `Факт ${index}` }),
    );
    expect(rankMemories(items, "Факт", NOW, 2)).toHaveLength(2);
  });
});

describe("formatMemoryBlock", () => {
  it("returns an empty string for no memories", () => {
    expect(formatMemoryBlock([])).toBe("");
  });

  it("groups memories by scope with headers", () => {
    const block = formatMemoryBlock([
      item({ scope: "user", text: "Пользователя зовут Марк" }),
      item({ id: "mem-2", scope: "character", text: "Аня работает в книжном" }),
      item({ id: "mem-3", scope: "relationship", text: "Договорились о встрече" }),
    ]);
    expect(block).toContain("About the user:");
    expect(block).toContain("- Пользователя зовут Марк");
    expect(block).toContain("About you:");
    expect(block).toContain("- Аня работает в книжном");
    expect(block).toContain("Shared history:");
    expect(block).toContain("- Договорились о встрече");
  });

  it("never exceeds the block budget", () => {
    const items = Array.from({ length: 40 }, (_, index) =>
      item({ id: `mem-${index}`, text: `${index} ${"факт ".repeat(20)}`.trim() }),
    );
    const block = formatMemoryBlock(items);
    expect(block.length).toBeLessThanOrEqual(MEMORY_BLOCK_MAX_CHARS);
    expect(block).toContain("About the user:");
  });
});
