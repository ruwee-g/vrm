import { REACTION_IDS, REACTION_LABELS, REACTION_PROMPT_HINT } from "./reactions";
import type { ProactiveReplyKind } from "./proactive";
import {
  MEMORY_BLOCK_MAX_CHARS,
  MEMORY_MAX_TOKENS,
  MEMORY_SOURCE_CHARS,
  MEMORY_SOURCE_MESSAGES,
} from "./memory";
import { DEFAULT_SYSTEM_PROMPT, apiChatCompletion, readChatImage } from "./store";
import type {
  AppSettings,
  Character,
  ChatMessage,
  GroupResponseLength,
  LocalLlmSamplingSettings,
} from "./store";
import { DEFAULT_LOCAL_LLM_SAMPLING, normalizeLocalLlmSamplingSettings } from "./store";
import { findQuantByPath } from "./modelCatalog";
import catalogJson from "../src-tauri/resources/model-catalog.json";

type CatalogJsonFamily = { id: string; recommendedSampling?: LocalLlmSamplingSettings; files: Array<{ file: string }> };

const CATALOG_SAMPLING_BY_FILE = (() => {
  const map = new Map<string, LocalLlmSamplingSettings>();
  const families = ((catalogJson as { families?: CatalogJsonFamily[] }).families ?? []);
  for (const family of families) {
    const sampling = family.recommendedSampling;
    if (!sampling) continue;
    for (const file of family.files ?? []) {
      if (file?.file) map.set(file.file.toLowerCase(), normalizeLocalLlmSamplingSettings(sampling));
    }
  }
  return map;
})();

function recommendedSamplingForPath(path: string): LocalLlmSamplingSettings | null {
  const name = (path.split(/[\\/]/).pop() ?? path).toLowerCase();
  return CATALOG_SAMPLING_BY_FILE.get(name) ?? null;
}
import type { ScenePrompt } from "./scenes";

export type LlmErrorCode = "missingConfig" | "cancelled" | "emptyResponse";

export class LlmError extends Error {
  readonly code: LlmErrorCode;

  constructor(code: LlmErrorCode, message: string) {
    super(message);
    this.name = "LlmError";
    this.code = code;
  }
}

const MAX_RECENT_MESSAGES = 24;
const MAX_RECENT_CHARS = 12000;
const SUMMARY_MAX_CHARS = 1800;
const SUMMARY_SOURCE_MESSAGES = 60;
const SUMMARY_SOURCE_CHARS = 14000;
const SUMMARY_MAX_TOKENS = 240;
const KEYWORD_SNIPPETS = 5;
const SNIPPET_MAX_CHARS = 220;

const STOP_WORDS = new Set([
  "это", "как", "что", "чий", "чью", "был", "была", "были", "быть", "был", "есть",
  "для", "при", "про", "без", "из-за", "если", "тогда", "чтобы", "когда", "очень",
  "ещё", "уже", "бы", "же", "ли", "не", "ни", "ну", "вот", "так", "там", "тут",
  "меня", "тебя", "его", "её", "нас", "вас", "них", "мне", "тебе", "ему", "ей",
  "нам", "вам", "им", "себя", "свой", "своя", "свои", "все", "всё", "этот", "эта",
  "эти", "тот", "та", "те", "один", "одна", "одно", "много", "мало", "больше",
  "меньше", "может", "можно", "нужно", "хоть", "пусть", "давай", "давайте",
  "the", "and", "for", "with", "that", "this", "have", "just", "from", "were",
  "was", "are", "but", "not", "you", "your", "ours", "their", "what", "when",
  "where", "which", "while", "about", "into", "then", "than", "very", "much",
]);

type ChatCompletionResponse = {
  choices?: Array<{
    message?: {
      content?: string | null;
      reasoning_content?: string | null;
    };
    delta?: {
      content?: string | null;
    };
  }>;
  error?: { message?: string };
};

export type ChatRequest = {
  settings: AppSettings;
  character: Character;
  history: ChatMessage[];
  summary?: string;
  memory?: string;
  scene?: ScenePrompt;
  signal: AbortSignal;
  onDelta?: (delta: string) => void;
};

export type SummaryRequest = {
  settings: AppSettings;
  character: Character;
  messages: ChatMessage[];
  signal: AbortSignal;
};

export type MemoryExtractionRequest = {
  settings: AppSettings;
  character: Character;
  messages: ChatMessage[];
  signal: AbortSignal;
};

export type GroupChatRequest = {
  settings: AppSettings;
  characters: [Character, Character];
  history: ChatMessage[];
  summary?: string;
  scene?: ScenePrompt;
  signal: AbortSignal;
};

export type GroupSummaryRequest = {
  settings: AppSettings;
  characters: [Character, Character];
  messages: ChatMessage[];
  signal: AbortSignal;
};

export type ProactiveReplyArgs = {
  settings: AppSettings;
  character: Character;
  history: ChatMessage[];
  kind: ProactiveReplyKind;
  scene?: ScenePrompt;
  signal?: AbortSignal;
};

export type ProactiveSystemTextArgs = Pick<
  ProactiveReplyArgs,
  "settings" | "character" | "history" | "kind" | "scene"
>;

type ChatTurn = { role: "user" | "assistant"; content: string };

type GroupConfig = {
  rules: string;
  responseLength: GroupResponseLength;
  reactions: boolean;
  useExamples: boolean;
  historyDepth: number;
};

function groupConfig(settings: AppSettings): GroupConfig {
  const group = settings.group;
  return {
    rules: typeof group?.rules === "string" ? group.rules.trim() : "",
    responseLength: group?.responseLength ?? "normal",
    reactions: group?.reactions ?? true,
    useExamples: group?.useExamples ?? false,
    historyDepth: Math.max(4, Math.min(200, group?.historyDepth ?? 24)),
  };
}

function groupFormatHint(settings: AppSettings): string {
  const { responseLength, reactions } = groupConfig(settings);
  const lengthHint =
    responseLength === "short"
      ? "Keep it short: 1–2 sentences per character."
      : responseLength === "detailed"
        ? "Be detailed: 3–5 sentences per character."
        : "Use moderate detail: 2–3 sentences per character.";
  const reactionHint = reactions
    ? `At the end of each section, add exactly one tag on its own line: [[reaction:...]]. Allowed values: ${REACTION_IDS.map((id) => `${id} (${REACTION_LABELS[id].toLowerCase()})`).join(", ")}. Choose the tag that matches the tone; use neutral only for calm, neutral lines. Always add a tag. Write nothing after the tag.`
    : "Do not add reaction tags.";
  const hiddenHint = reactions
    ? "Speaker labels and tags are not part of the visible reply."
    : "Speaker labels are not part of the visible reply.";
  return `Respond strictly in this format:

[[speaker:0]]
first character's line${reactions ? "\n[[reaction:happy]]" : ""}

[[speaker:1]]
second character's line${reactions ? "\n[[reaction:neutral]]" : ""}

Output exactly two replies — one from each character, in any order. Each section starts with the label [[speaker:0]] or [[speaker:1]]. ${lengthHint} ${reactionHint} ${hiddenHint}`;
}

function stripReasoning(content: string, keepReactions = true): string {
  const result = content
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<reasoning>[\s\S]*?<\/reasoning>/gi, "")
    .trim();
  return keepReactions ? result : result.replace(/\[\[reaction:[^\]]+\]\]/gi, "").trim();
}

function extractKeywords(text: string): string[] {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [];
  return Array.from(
    new Set(words.filter((word) => !STOP_WORDS.has(word))),
  ).slice(-8);
}

function formatSnippet(message: ChatMessage, settings: AppSettings): string {
  const speaker = message.from === "user" ? personaName(settings) : "Character";
  return `${speaker}: ${resolveUserTag(
    message.text.slice(0, SNIPPET_MAX_CHARS),
    settings,
  )}`;
}

function keywordSnippets(
  history: ChatMessage[],
  recentCount: number,
  settings: AppSettings,
): string[] {
  if (recentCount <= 0) return [];
  const older = history.slice(0, Math.max(0, history.length - recentCount));
  const lastUser = [...history].reverse().find((message) => message.from === "user");
  const keywords = extractKeywords(lastUser?.text ?? "");
  if (!older.length || !keywords.length) return [];

  return older
    .map((message, index) => {
      const lower = message.text.toLowerCase();
      const score = keywords.reduce(
        (total, keyword) => total + (lower.includes(keyword) ? 1 : 0),
        0,
      );
      return { message, index, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, KEYWORD_SNIPPETS)
    .sort((a, b) => a.index - b.index)
    .map((item) => formatSnippet(item.message, settings));
}

function trimRecent(
  history: ChatMessage[],
  maxMessages = MAX_RECENT_MESSAGES,
): ChatMessage[] {
  const all = history.slice(-Math.max(1, maxMessages));
  const recent: ChatMessage[] = [];
  let used = 0;
  for (let index = all.length - 1; index >= 0; index -= 1) {
    const message = all[index];
    if (used + message.text.length > MAX_RECENT_CHARS && recent.length) break;
    recent.unshift(message);
    used += message.text.length;
  }
  if (!recent.length && all.length) {
    const last = all[all.length - 1];
    recent.push({ ...last, text: last.text.slice(-MAX_RECENT_CHARS) });
  }
  return recent;
}

const FALLBACK_USER_NAME = "User";

function personaName(settings: AppSettings): string {
  return settings.persona?.name?.trim() || FALLBACK_USER_NAME;
}

function resolveUserTag(text: string, settings: AppSettings): string {
  const name = personaName(settings);
  return text.replace(/\{\{\s*user\s*\}\}/gi, () => name);
}

function personaSystemBlock(settings: AppSettings): string {
  const description = settings.persona?.description?.trim();
  if (!description) return "";
  return [
    "USER PROFILE",
    `Name: ${personaName(settings)}`,
    `Information: ${resolveUserTag(description, settings)}`,
  ].join("\n");
}

function sceneSystemBlock(scene?: ScenePrompt): string {
  if (!scene) return "";
  const lines = [scene.current.trim()];
  if (scene.change?.trim()) lines.push(scene.change.trim());
  return lines.filter(Boolean).join("\n");
}

function characterSystemText(character: Character, settings: AppSettings): string {
  const system = character.systemPrompt ?? DEFAULT_SYSTEM_PROMPT;
  const description = character.prompt?.trim() ?? "";
  return resolveUserTag(
    [system.trim(), description].filter(Boolean).join("\n\n"),
    settings,
  );
}

function localTimeSystemBlock(): string {
  const now = new Date();
  const date = now.toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const time = now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const hour = now.getHours();
  const period =
    hour < 5 ? "night" : hour < 12 ? "morning" : hour < 17 ? "afternoon" : hour < 22 ? "evening" : "night";
  return `It is now ${date}, ${time} local time (${period}).`;
}

function realTimeSystemBlock(character: Character): string {
  return character.realTime === false ? "" : localTimeSystemBlock();
}

function normalizedName(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function parseExampleTurns(
  raw: string | undefined,
  names: string[],
  group: boolean,
  settings: AppSettings,
): ChatTurn[] {
  if (!raw?.trim()) return [];
  const knownNames = names.map((name) => name.trim()).filter(Boolean);
  const userLabels = new Set([
    "пользователь",
    "user",
    normalizedName(personaName(settings)),
  ]);
  const turns: ChatTurn[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const match = trimmed.match(/^([^:]{1,80}):\s*(.*)$/);
    if (!match) {
      if (turns.length) {
        turns[turns.length - 1].content += `\n${trimmed}`;
      }
      continue;
    }

    const label = resolveUserTag(match[1].trim(), settings);
    const text = match[2].trim();
    const labelKey = normalizedName(label);

    if (userLabels.has(labelKey)) {
      turns.push({ role: "user", content: text });
      continue;
    }

    if (!group) {
      turns.push({ role: "assistant", content: text });
      continue;
    }

    const speaker = knownNames.find((name) => normalizedName(name) === labelKey);
    if (!speaker) continue;
    turns.push({ role: "assistant", content: `${speaker}: ${text}` });
  }

  return turns
    .map((turn) => ({
      role: turn.role,
      content: resolveUserTag(turn.content, settings),
    }))
    .filter((turn) => turn.content.trim());
}

async function fetchChatCompletion(
  settings: AppSettings,
  body: Record<string, unknown>,
  signal: AbortSignal,
  onDelta?: (delta: string) => void,
): Promise<string> {
  const stream = Boolean(onDelta);
  const response = await fetch(
    `http://127.0.0.1:${settings.port}/v1/chat/completions`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "local-model", stream, ...body }),
      signal,
    },
  );

  if (!response.ok) {
    const raw = await response.text().catch(() => "");
    throw new Error(`HTTP ${response.status}: ${raw.slice(0, 300)}`);
  }

  if (!stream || !response.body) {
    const data = (await response.json()) as ChatCompletionResponse;
    if (data.error?.message) throw new Error(data.error.message);
    return data.choices?.[0]?.message?.content ?? "";
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let data: ChatCompletionResponse;
      try {
        data = JSON.parse(payload) as ChatCompletionResponse;
      } catch {
        continue;
      }
      if (data.error?.message) throw new Error(data.error.message);
      const delta = data.choices?.[0]?.delta?.content ?? "";
      if (delta) {
        full += delta;
        onDelta?.(delta);
      }
    }
  }
  return full;
}

async function requestViaApi(
  settings: AppSettings,
  body: Record<string, unknown>,
  signal: AbortSignal,
  temperature = 1,
): Promise<string> {
  const api = settings.api;
  const baseUrl = api?.baseUrl?.trim() ?? "";
  const model = api?.model?.trim() ?? "";
  if (!baseUrl || !model) {
    throw new LlmError("missingConfig", "Set the API Base URL and model in settings");
  }
  if (signal.aborted) throw new LlmError("cancelled", "Request cancelled");
  let onAbort: (() => void) | null = null;
  const cancelled = new Promise<never>((_, reject) => {
    onAbort = () => reject(new LlmError("cancelled", "Request cancelled"));
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
  try {
    // API: temperature: 1 безопасен для OpenAI-совместимых провайдеров и обязателен для Kimi.
    const content = await Promise.race([
      apiChatCompletion(baseUrl, api.apiKey ?? "", model, {
        ...body,
        temperature,
      }),
      cancelled,
    ]);
    if (signal.aborted) throw new LlmError("cancelled", "Request cancelled");
    return content;
  } finally {
    if (onAbort) signal.removeEventListener("abort", onAbort);
  }
}

function resolveLocalChatSampling(
  settings: AppSettings,
  catalogFamilies: Parameters<typeof findQuantByPath>[0] | null | undefined,
): LocalLlmSamplingSettings {
  const path = settings.ggufPath?.trim();
  if (path) {
    const saved = settings.localModelSamplingByPath?.[path];
    if (saved) return normalizeLocalLlmSamplingSettings(saved);
    if (catalogFamilies && catalogFamilies.length > 0) {
      const match = findQuantByPath(catalogFamilies, path);
      const recommended = match?.family.recommendedSampling;
      if (recommended) return normalizeLocalLlmSamplingSettings(recommended);
    }
    const fromCatalog = recommendedSamplingForPath(path);
    if (fromCatalog) return fromCatalog;
  }
  return { ...DEFAULT_LOCAL_LLM_SAMPLING };
}

async function postChatCompletion(
  settings: AppSettings,
  body: Record<string, unknown>,
  signal: AbortSignal,
  keepReactions = true,
  onDelta?: (delta: string) => void,
  temperature = 1,
  localSampling?: LocalLlmSamplingSettings | null,
): Promise<string> {
  let content: string;
  if (settings.modelMode === "api") {
    content = await requestViaApi(settings, body, signal, temperature);
    if (onDelta && content) onDelta(content);
  } else {
    const localBody = localSampling
      ? (() => {
          const b: Record<string, unknown> = {
            ...body,
            temperature: localSampling.temperature,
            top_p: localSampling.topP,
            top_k: localSampling.topK,
            min_p: localSampling.minP,
            repeat_penalty: localSampling.repeatPenalty,
            repeat_last_n: localSampling.repeatLastN,
            presence_penalty: localSampling.presencePenalty,
            frequency_penalty: localSampling.frequencyPenalty,
          };
          if (localSampling.maxTokens > 0) b.max_tokens = localSampling.maxTokens;
          if (localSampling.seed >= 0) b.seed = localSampling.seed;
          return b;
        })()
      : body;
    content = await fetchChatCompletion(settings, localBody, signal, onDelta);
  }
  const text = stripReasoning(content, keepReactions);
  if (!text) throw new LlmError("emptyResponse", "The model returned an empty response");
  return text;
}

type ChatContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

type MessageTurn = { role: "user" | "assistant"; content: ChatContent };

function visionEnabled(settings: AppSettings): boolean {
  return settings.modelMode === "api"
    ? Boolean(settings.apiVision)
    : Boolean(settings.localVision);
}

function visibleImageIds(history: ChatMessage[], settings: AppSettings): Set<string> {
  const ids = new Set<string>();
  if (!visionEnabled(settings)) return ids;
  for (const message of [...history].reverse()) {
    if (message.from === "user" && message.imageFile && ids.size < 2) {
      ids.add(message.id);
    }
  }
  return ids;
}

async function withImageContent(
  message: ChatMessage,
  text: string,
  imageIds: Set<string>,
): Promise<ChatContent> {
  if (!imageIds.has(message.id) || !message.imageFile) return text;
  const dataUrl = await readChatImage(message.imageFile).catch(() => "");
  if (!dataUrl) return text;
  return [
    { type: "text", text },
    { type: "image_url", image_url: { url: dataUrl } },
  ];
}

async function historyTurns(
  history: ChatMessage[],
  settings: AppSettings,
): Promise<MessageTurn[]> {
  const imageIds = visibleImageIds(history, settings);
  return Promise.all(
    history.map(async (message) => ({
      role: message.from === "bot" ? ("assistant" as const) : ("user" as const),
      content: await withImageContent(
        message,
        resolveUserTag(message.text, settings),
        imageIds,
      ),
    })),
  );
}

export async function requestChatReply({
  settings,
  character,
  history,
  summary,
  memory,
  scene,
  signal,
  onDelta,
  catalogFamilies,
}: ChatRequest & { catalogFamilies?: Parameters<typeof findQuantByPath>[0] | null }): Promise<string> {
  const recent = trimRecent(history);
  const snippets = keywordSnippets(history, recent.length, settings);
  const systemText = characterSystemText(character, settings);
  const systemParts: string[] = [];
  if (systemText) systemParts.push(systemText);
  const personaBlock = personaSystemBlock(settings);
  if (personaBlock) systemParts.push(personaBlock);
  const timeBlock = realTimeSystemBlock(character);
  if (timeBlock) systemParts.push(timeBlock);
  const sceneBlock = sceneSystemBlock(scene);
  if (sceneBlock) systemParts.push(sceneBlock);

  const memoryBlock = memory?.trim();
  if (memoryBlock) {
    systemParts.push(
      `Relevant long-term memory (may be outdated, do not mention it as a database):\n${memoryBlock.slice(0, MEMORY_BLOCK_MAX_CHARS)}`,
    );
  }
  if (summary?.trim()) {
    systemParts.push(
      `Summary of the earlier part of the conversation:\n${summary.trim().slice(0, SUMMARY_MAX_CHARS)}`,
    );
  }
  if (snippets.length) {
    systemParts.push(
      `Excerpts from older messages that may be relevant:\n${snippets
        .map((snippet) => `- ${snippet}`)
        .join("\n")}`,
    );
  }
  systemParts.push(REACTION_PROMPT_HINT);
  const examples = parseExampleTurns(
    character.examples,
    [character.name],
    false,
    settings,
  );

  return postChatCompletion(
    settings,
    {
      messages: [
        { role: "system", content: systemParts.join("\n\n") },
        ...examples,
        ...(await historyTurns(recent, settings)),
      ],
      temperature: 0.7,
    },
    signal,
    true,
    onDelta,
    1,
    settings.modelMode === "local" ? resolveLocalChatSampling(settings, catalogFamilies) : null,
  );
}

const PROACTIVE_COMMON_RULES = [
  "Output only one short line in the character's voice, 1–2 sentences.",
  "Do not write for the user and do not add narration, action descriptions, facial expressions, or thoughts.",
  "Do not say you are an AI or assistant, and do not explain what happened.",
].join(" ");

const PROACTIVE_KIND_HINTS: Record<ProactiveReplyKind, string> = {
  "follow-up":
    "The user has not replied. Gently remind them of yourself or continue your own thought. Do not respond to older user messages, do not invent their words, and do not repeat your previous line verbatim.",
  random:
    "Come up with a random but coherent line: what you are doing right now, how your day is going, or a thought that just crossed your mind. Do not mention the pause, the lack of a reply, or the conversation history.",
  greeting:
    "The user is back. Greet them with one short line, naturally and casually, without reproach or references to the past.",
};

export function buildProactiveSystemText({
  settings,
  character,
  history,
  kind,
  scene,
}: ProactiveSystemTextArgs): string {
  const systemParts: string[] = [];
  const characterText = characterSystemText(character, settings);
  if (characterText) systemParts.push(characterText);
  const personaBlock = personaSystemBlock(settings);
  if (personaBlock) systemParts.push(personaBlock);

  if (kind === "follow-up") {
    const timeBlock = realTimeSystemBlock(character);
    if (timeBlock) systemParts.push(timeBlock);
    const lastBotMessage = [...history]
      .reverse()
      .find((message) => message.from === "bot" && !message.pending);
    if (lastBotMessage) {
      systemParts.push(`Your last message: “${lastBotMessage.text.slice(0, 300)}”`);
    }
  } else if (kind === "random") {
    systemParts.push(localTimeSystemBlock());
  }
  const sceneBlock = sceneSystemBlock(scene);
  if (sceneBlock) systemParts.push(sceneBlock);

  systemParts.push(PROACTIVE_KIND_HINTS[kind], PROACTIVE_COMMON_RULES, REACTION_PROMPT_HINT);
  return systemParts.filter(Boolean).join("\n\n");
}

export async function requestProactiveReply({
  settings,
  character,
  history,
  kind,
  scene,
  signal,
  catalogFamilies,
}: ProactiveReplyArgs & { catalogFamilies?: Parameters<typeof findQuantByPath>[0] | null }): Promise<string> {
  const content = buildProactiveSystemText({ settings, character, history, kind, scene });

  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", forwardAbort, { once: true });
  }

  try {
    return await postChatCompletion(
      settings,
      {
        messages: [{ role: "system", content }],
        temperature: 0.8,
        max_tokens: 160,
      },
      controller.signal,
      true,
      undefined,
      1,
      settings.modelMode === "local" ? resolveLocalChatSampling(settings, catalogFamilies) : null,
    );
  } finally {
    signal?.removeEventListener("abort", forwardAbort);
  }
}

export async function requestChatSummary({
  settings,
  character,
  messages,
  signal,
}: SummaryRequest): Promise<string> {
  const source = messages
    .slice(-SUMMARY_SOURCE_MESSAGES)
    .map((message) => formatSnippet(message, settings))
    .join("\n")
    .slice(-SUMMARY_SOURCE_CHARS);
  const system = [
    characterSystemText(character, settings),
    personaSystemBlock(settings),
    "Summarize the conversation briefly: key facts, topics, names, and agreements. Do not reply to any messages, do not add reaction tags, and write only the summary.",
  ]
    .filter(Boolean)
    .join("\n\n");

  return postChatCompletion(
    settings,
    {
      messages: [
        { role: "system", content: system },
        { role: "user", content: source },
      ],
      temperature: 0.2,
      max_tokens: SUMMARY_MAX_TOKENS,
    },
    signal,
    false,
  );
}

const MEMORY_EXTRACTION_INSTRUCTIONS = [
  "Extract only explicit, durable facts about the user, about the character, or about their shared history.",
  "Do not infer, guess, or summarize the plot. Do not record greetings, small talk, momentary moods, one-off actions, or anything that was not clearly stated.",
  "Never store secrets, passwords, addresses, or payment data.",
  'Return only a JSON array. Each item: {"scope":"user"|"character"|"relationship","kind":"fact"|"preference"|"event","text":"short statement","confidence":0..1}.',
  "Write each statement in the language of the conversation as a short, self-contained fact. Do not use markdown.",
  "Confidence: 0.8–1.0 when stated directly; 0.5–0.7 when clearly implied; omit anything below 0.45.",
  "Return at most 6 items. If there is nothing worth remembering, return [].",
].join("\n");

export async function requestMemoryCandidates({
  settings,
  character,
  messages,
  signal,
}: MemoryExtractionRequest): Promise<string> {
  const userName = personaName(settings);
  const source = messages
    .slice(-MEMORY_SOURCE_MESSAGES)
    .map((message) => {
      const speaker = message.from === "user" ? userName : character.name;
      return `${speaker}: ${resolveUserTag(message.text.slice(0, 600), settings)}`;
    })
    .join("\n")
    .slice(-MEMORY_SOURCE_CHARS);
  const system = [
    characterSystemText(character, settings),
    personaSystemBlock(settings),
    MEMORY_EXTRACTION_INSTRUCTIONS,
  ]
    .filter(Boolean)
    .join("\n\n");

  return postChatCompletion(
    settings,
    {
      messages: [
        { role: "system", content: system },
        { role: "user", content: source },
      ],
      temperature: 0.1,
      max_tokens: MEMORY_MAX_TOKENS,
    },
    signal,
    false,
    undefined,
    0.1,
  );
}

function groupCharacterDescription(
  character: Character,
  index: number,
  settings: AppSettings,
): string {
  const details = characterSystemText(character, settings);
  return `Character ${index} — ${character.name}${details ? `. ${details}` : "."}`;
}

function groupSystemParts(
  characters: [Character, Character],
  settings: AppSettings,
  scene?: ScenePrompt,
): string[] {
  const [first, second] = characters;
  const parts = [
    "You are running a shared conversation between two characters and the user. Speak only as the characters; never write for the user.",
  ];
  const personaBlock = personaSystemBlock(settings);
  if (personaBlock) parts.push(personaBlock);
  parts.push(
    groupCharacterDescription(first, 0, settings),
    groupCharacterDescription(second, 1, settings),
  );
  const rules = resolveUserTag(groupConfig(settings).rules, settings);
  if (rules) parts.push(`Conversation rules:\n${rules}`);
  const sceneBlock = sceneSystemBlock(scene);
  if (sceneBlock) parts.push(sceneBlock);
  return parts;
}

async function groupHistory(
  history: ChatMessage[],
  characters: [Character, Character],
  maxMessages: number,
  settings: AppSettings,
): Promise<MessageTurn[]> {
  const userName = personaName(settings);
  const trimmed = trimRecent(history, maxMessages);
  const imageIds = visibleImageIds(history, settings);
  return Promise.all(
    trimmed.map(async (message) => {
      const text = resolveUserTag(message.text, settings);
      const isUser = message.from === "user";
      const name = characters.find((item) => item.id === message.speakerId)?.name;
      const content = isUser
        ? `${userName}: ${text}`
        : name
          ? `${name}: ${text}`
          : text;
      return {
        role: isUser ? ("user" as const) : ("assistant" as const),
        content: await withImageContent(message, content, imageIds),
      };
    }),
  );
}

export async function requestGroupChatReply({
  settings,
  characters,
  history,
  summary,
  scene,
  signal,
  catalogFamilies,
}: GroupChatRequest & { catalogFamilies?: Parameters<typeof findQuantByPath>[0] | null }): Promise<string> {
  const config = groupConfig(settings);
  const recent = trimRecent(history, config.historyDepth);
  const snippets = keywordSnippets(history, recent.length, settings);
  const systemParts = groupSystemParts(characters, settings, scene);
  const timeCharacter = characters.find((item) => item.realTime !== false);
  if (timeCharacter) {
    const timeBlock = realTimeSystemBlock(timeCharacter);
    if (timeBlock) systemParts.push(timeBlock);
  }

  if (summary?.trim()) {
    systemParts.push(
      `Summary of the earlier part of the conversation:\n${summary.trim().slice(0, SUMMARY_MAX_CHARS)}`,
    );
  }
  if (snippets.length) {
    systemParts.push(
      `Excerpts from older messages that may be relevant:\n${snippets
        .map((snippet) => `- ${snippet}`)
        .join("\n")}`,
    );
  }
  systemParts.push(groupFormatHint(settings));
  const names = characters.map((character) => character.name);
  const examples = config.useExamples
    ? [
        ...parseExampleTurns(characters[0].examples, names, true, settings),
        ...parseExampleTurns(characters[1].examples, names, true, settings),
      ]
    : [];

  return postChatCompletion(
    settings,
    {
      messages: [
        { role: "system", content: systemParts.join("\n\n") },
        ...examples,
        ...(await groupHistory(history, characters, config.historyDepth, settings)),
      ],
      temperature: 0.7,
    },
    signal,
    config.reactions,
    undefined,
    1,
    settings.modelMode === "local" ? resolveLocalChatSampling(settings, catalogFamilies) : null,
  );
}

export async function requestGroupChatSummary({
  settings,
  characters,
  messages,
  signal,
}: GroupSummaryRequest): Promise<string> {
  const userName = personaName(settings);
  const source = messages
    .slice(-SUMMARY_SOURCE_MESSAGES)
    .map((message) => {
      const text = resolveUserTag(
        message.text.slice(0, SNIPPET_MAX_CHARS),
        settings,
      );
      if (message.from === "user") return `${userName}: ${text}`;
      const name = characters.find((item) => item.id === message.speakerId)?.name ?? "Character";
      return `${name}: ${text}`;
    })
    .join("\n")
    .slice(-SUMMARY_SOURCE_CHARS);
  const system = [
    ...groupSystemParts(characters, settings),
    "Summarize the conversation briefly: key facts, topics, names, and agreements. Do not reply to any messages, do not add speaker labels or reaction tags, and write only the summary.",
  ].join("\n\n");

  return postChatCompletion(
    settings,
    {
      messages: [
        { role: "system", content: system },
        { role: "user", content: source },
      ],
      temperature: 0.2,
      max_tokens: SUMMARY_MAX_TOKENS,
    },
    signal,
    false,
  );
}
