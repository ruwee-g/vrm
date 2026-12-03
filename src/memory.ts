export type MemoryScope = "user" | "character" | "relationship";
export type MemoryKind = "fact" | "preference" | "event";

export type MemoryItem = {
  id: string;
  scope: MemoryScope;
  kind: MemoryKind;
  text: string;
  confidence: number;
  createdAt: number;
  lastSeenAt: number;
  sourceMessageId: string;
  pinned?: boolean;
};

export type MemoryCandidate = Omit<
  MemoryItem,
  "id" | "createdAt" | "lastSeenAt" | "sourceMessageId" | "pinned"
>;

export const MEMORY_ITEM_MAX_CHARS = 280;
export const MEMORY_BLOCK_MAX_CHARS = 800;
export const MEMORY_CONTEXT_ITEMS = 20;
export const MEMORY_MAX_ITEMS = 120;
export const MEMORY_MIN_CONFIDENCE = 0.45;
export const MEMORY_DECAY_HALF_LIFE_DAYS = 90;
export const MEMORY_DEDUPE_SIMILARITY = 0.72;
export const MEMORY_MAX_CANDIDATES = 6;

export const MEMORY_SOURCE_MESSAGES = 16;
export const MEMORY_SOURCE_CHARS = 6000;
export const MEMORY_MAX_TOKENS = 400;

export const MEMORY_EXTRACT_MIN_USER_MESSAGES = 6;
export const MEMORY_EXTRACT_MIN_INTERVAL_MS = 90_000;
export const MEMORY_EXTRACT_DELAY_MS = 4_000;

const DAY_MS = 86_400_000;

const SCOPES: readonly MemoryScope[] = ["user", "character", "relationship"];
const KINDS: readonly MemoryKind[] = ["fact", "preference", "event"];

const SCOPE_HEADERS: ReadonlyArray<readonly [MemoryScope, string]> = [
  ["user", "About the user:"],
  ["character", "About you:"],
  ["relationship", "Shared history:"],
];

const STOP_WORDS = new Set([
  "это", "как", "что", "был", "была", "были", "быть", "есть", "для", "при",
  "про", "без", "если", "тогда", "чтобы", "когда", "очень", "ещё", "уже",
  "бы", "же", "ли", "не", "ни", "ну", "вот", "так", "там", "тут", "меня",
  "тебя", "его", "её", "нас", "вас", "них", "мне", "тебе", "ему", "ей",
  "нам", "вам", "им", "себя", "свой", "своя", "свои", "все", "всё", "этот",
  "эта", "эти", "тот", "та", "те", "один", "одна", "одно", "много", "мало",
  "больше", "меньше", "может", "можно", "нужно", "хоть", "пусть", "давай",
  "давайте", "пользователь", "пользователя", "персонаж", "персонажа",
  "the", "and", "for", "with", "that", "this", "have", "just", "from",
  "were", "was", "are", "but", "not", "you", "your", "ours", "their",
  "what", "when", "where", "which", "while", "about", "into", "then",
  "than", "very", "much", "user", "character",
]);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function isMemoryScope(value: unknown): value is MemoryScope {
  return typeof value === "string" && (SCOPES as readonly string[]).includes(value);
}

export function isMemoryKind(value: unknown): value is MemoryKind {
  return typeof value === "string" && (KINDS as readonly string[]).includes(value);
}

export function normalizeMemoryText(raw: string): string {
  const text = raw
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/^[\s>*•\-–—]+/u, "")
    .replace(/^["'«“]+|["'»”]+$/gu, "")
    .trim();
  return text.length > MEMORY_ITEM_MAX_CHARS
    ? text.slice(0, MEMORY_ITEM_MAX_CHARS).trimEnd()
    : text;
}

export function memoryTokens(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return Array.from(
    new Set(words.filter((word) => word.length >= 3 && !STOP_WORDS.has(word))),
  );
}

function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const value of a) {
    if (b.has(value)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union ? intersection / union : 0;
}

export function memorySimilarity(left: string, right: string): number {
  const a = memoryTokens(left);
  const b = memoryTokens(right);
  if (!a.length || !b.length) {
    return normalizeMemoryText(left).toLowerCase() ===
      normalizeMemoryText(right).toLowerCase()
      ? 1
      : 0;
  }
  return jaccard(new Set(a), new Set(b));
}

export function effectiveConfidence(item: MemoryItem, now: number): number {
  const confidence = clamp(item.confidence, 0, 1);
  if (item.pinned) return confidence;
  const seenAt = item.lastSeenAt || item.createdAt;
  const ageDays = Math.max(0, (now - seenAt) / DAY_MS);
  return confidence * Math.pow(0.5, ageDays / MEMORY_DECAY_HALF_LIFE_DAYS);
}

export type MergeMemoryOptions = {
  now: number;
  sourceMessageId?: string;
  maxItems?: number;
  idFactory?: () => string;
};

function defaultMemoryId(now: number): string {
  return `mem-${now}-${Math.random().toString(36).slice(2, 8)}`;
}

function enforceMemoryLimit(
  items: MemoryItem[],
  maxItems: number,
  now: number,
): MemoryItem[] {
  const limit = Math.max(1, Math.floor(maxItems));
  if (items.length <= limit) return items;
  return [...items]
    .sort((left, right) => {
      if (Boolean(left.pinned) !== Boolean(right.pinned)) {
        return left.pinned ? -1 : 1;
      }
      return (
        effectiveConfidence(right, now) - effectiveConfidence(left, now) ||
        right.lastSeenAt - left.lastSeenAt ||
        right.createdAt - left.createdAt
      );
    })
    .slice(0, limit);
}

export function mergeMemoryItems(
  existing: MemoryItem[],
  candidates: MemoryCandidate[],
  {
    now,
    sourceMessageId = "",
    maxItems = MEMORY_MAX_ITEMS,
    idFactory,
  }: MergeMemoryOptions,
): MemoryItem[] {
  const items = existing
    .map((item) => ({
      ...item,
      text: normalizeMemoryText(item.text),
      confidence: clamp(item.confidence, 0, 1),
      pinned: Boolean(item.pinned),
    }))
    .filter((item) => item.text.length > 0);

  for (const candidate of candidates) {
    const text = normalizeMemoryText(candidate.text);
    const confidence = clamp(candidate.confidence, 0, 1);
    if (!text || confidence < MEMORY_MIN_CONFIDENCE) continue;

    const match = items.find(
      (item) =>
        item.scope === candidate.scope &&
        memorySimilarity(item.text, text) >= MEMORY_DEDUPE_SIMILARITY,
    );
    if (match) {
      match.lastSeenAt = Math.max(match.lastSeenAt, now);
      match.confidence = Math.max(match.confidence, confidence);
      continue;
    }

    items.push({
      id: idFactory ? idFactory() : defaultMemoryId(now),
      scope: candidate.scope,
      kind: candidate.kind,
      text,
      confidence,
      createdAt: now,
      lastSeenAt: now,
      sourceMessageId,
      pinned: false,
    });
  }

  return enforceMemoryLimit(items, maxItems, now);
}

export function rankMemories(
  items: MemoryItem[],
  query: string,
  now: number,
  limit = MEMORY_CONTEXT_ITEMS,
): MemoryItem[] {
  const queryTokens = new Set(memoryTokens(query));
  const scored = items.map((item) => {
    const relevance = queryTokens.size
      ? jaccard(queryTokens, new Set(memoryTokens(item.text)))
      : 0;
    const score =
      effectiveConfidence(item, now) * (0.4 + 0.6 * relevance) +
      (item.pinned ? 1 : 0);
    return { item, score };
  });
  scored.sort(
    (left, right) =>
      right.score - left.score ||
      right.item.lastSeenAt - left.item.lastSeenAt ||
      right.item.createdAt - left.item.createdAt,
  );
  return scored.slice(0, Math.max(0, limit)).map((entry) => entry.item);
}

export function formatMemoryBlock(items: MemoryItem[]): string {
  const out: string[] = [];
  let used = 0;

  for (const [scope, header] of SCOPE_HEADERS) {
    const scopeItems = items.filter((item) => item.scope === scope && item.text);
    if (!scopeItems.length) continue;

    const lines: string[] = [];
    let cost = header.length + (out.length ? 1 : 0);
    for (const item of scopeItems) {
      const line = `- ${item.text}`;
      const lineCost = line.length + 1;
      if (used + cost + lineCost > MEMORY_BLOCK_MAX_CHARS) break;
      lines.push(line);
      cost += lineCost;
    }
    if (!lines.length) continue;
    out.push(header, ...lines);
    used += cost;
  }

  return out.join("\n");
}

export function parseMemoryCandidates(raw: string): MemoryCandidate[] {
  if (!raw?.trim()) return [];
  const cleaned = raw
    .replace(/```(?:json)?/gi, "")
    .replace(/```/g, "")
    .trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end <= start) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const candidates: MemoryCandidate[] = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    if (!isMemoryScope(record.scope) || !isMemoryKind(record.kind)) continue;
    const text =
      typeof record.text === "string" ? normalizeMemoryText(record.text) : "";
    if (!text) continue;
    const confidence =
      typeof record.confidence === "number" && Number.isFinite(record.confidence)
        ? clamp(record.confidence, 0, 1)
        : 0;
    if (confidence < MEMORY_MIN_CONFIDENCE) continue;
    candidates.push({
      scope: record.scope,
      kind: record.kind,
      text,
      confidence,
    });
    if (candidates.length >= MEMORY_MAX_CANDIDATES) break;
  }
  return candidates;
}
