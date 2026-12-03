import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildProactiveSystemText,
  requestChatReply,
  requestMemoryCandidates,
  requestProactiveReply,
} from "./llm";
import { DEFAULT_SETTINGS, type Character, type ChatMessage } from "./store";

const USER_MARKER = "МАРКЕР_ПОСЛЕДНЕГО_СООБЩЕНИЯ_ПОЛЬЗОВАТЕЛЯ";
const OLD_USER_MARKER = "СТАРЫЙ_МАРКЕР_ПОЛЬЗОВАТЕЛЯ";

const character: Character = {
  id: "char-1",
  name: "Аня",
  systemPrompt: "Ты Аня, добрая и спокойная.",
  prompt: "Любишь читать книги.",
  examples: "",
  modelId: "model-1",
  realTime: true,
};

const settings = {
  ...DEFAULT_SETTINGS,
  persona: { name: "Марк", description: "Любит кофе" },
};

const history: ChatMessage[] = [
  { id: "u1", text: OLD_USER_MARKER, from: "user" },
  { id: "b1", text: "Давай поговорим о книгах.", from: "bot" },
  { id: "u2", text: USER_MARKER, from: "user" },
  { id: "b2", text: "Черновик, который не должен попасть в промпт", from: "bot", pending: true },
];

afterEach(() => vi.unstubAllGlobals());

const promptFor = (kind: "follow-up" | "random" | "greeting", chars = character) =>
  buildProactiveSystemText({ settings, character: chars, history, kind });

describe("buildProactiveSystemText", () => {
  it("never includes user messages in any proactive prompt", () => {
    for (const kind of ["follow-up", "random", "greeting"] as const) {
      const text = promptFor(kind);
      expect(text).not.toContain(USER_MARKER);
      expect(text).not.toContain(OLD_USER_MARKER);
    }
  });

  it("includes the character, persona and common rules", () => {
    const text = promptFor("greeting");
    expect(text).toContain("Ты Аня, добрая и спокойная.");
    expect(text).toContain("Любишь читать книги.");
    expect(text).toContain("USER PROFILE");
    expect(text).toContain("Марк");
    expect(text).toContain("1–2 sentences");
    expect(text).toContain("Do not write for the user");
    expect(text).toContain("reaction");
  });

  it("adds only the last sent bot message to follow-up, capped at 300 characters", () => {
    const text = promptFor("follow-up");
    expect(text).toContain("Your last message: “Давай поговорим о книгах.”");
    expect(text).toContain("has not replied");
    expect(text).toContain("do not repeat your previous line verbatim");
    expect(text).not.toContain("Черновик");

    const longText = `${"а".repeat(300)}ХВОСТ_НЕ_ДОЛЖЕН_ПОПАСТЬ`;
    const longPrompt = buildProactiveSystemText({
      settings,
      character,
      history: [{ id: "b3", text: longText, from: "bot" }],
      kind: "follow-up",
    });
    expect(longPrompt).toContain(`“${"а".repeat(300)}”`);
    expect(longPrompt).not.toContain("ХВОСТ_НЕ_ДОЛЖЕН_ПОПАСТЬ");
  });

  it("adds the time of day to random replies even when realTime is disabled", () => {
    const text = promptFor("random", { ...character, realTime: false });
    expect(text).toMatch(/It is now .+ local time \((night|morning|afternoon|evening)\)/);
    expect(text).toContain("Come up with a random but coherent line");
    expect(text).toContain("Do not mention the pause");
  });

  it("keeps greeting free of time and history", () => {
    const text = promptFor("greeting");
    expect(text).toContain("Greet them with one short line");
    expect(text).not.toContain("local time");
    expect(text).not.toContain("Your last message");
    expect(text).not.toContain("Summary of the earlier part");
  });

  it("uses English scaffolding with English character data", () => {
    const englishCharacter: Character = {
      id: "char-2",
      name: "Ann",
      systemPrompt: "You are Ann, calm and kind.",
      prompt: "You love reading books.",
      examples: "",
      modelId: "model-1",
      realTime: true,
    };
    const englishSettings = {
      ...DEFAULT_SETTINGS,
      persona: { name: "Mark", description: "Likes coffee" },
    };
    const englishHistory: ChatMessage[] = [
      { id: "u1", text: "Hello", from: "user" },
      { id: "b1", text: "Let's talk about books.", from: "bot" },
    ];
    for (const kind of ["follow-up", "random", "greeting"] as const) {
      const text = buildProactiveSystemText({
        settings: englishSettings,
        character: englishCharacter,
        history: englishHistory,
        kind,
      });
      expect(text).not.toMatch(/[А-Яа-яЁё]/);
    }
  });
});

describe("requestProactiveReply", () => {
  it("sends only a system message and keeps the generation parameters", async () => {
    const fetchMock = vi.fn(async (_url: string, _init: { body: string }) => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "Привет!" } }] }),
      text: async () => "",
    }));
    vi.stubGlobal("fetch", fetchMock);

    const reply = await requestProactiveReply({
      settings,
      character,
      history,
      kind: "random",
      signal: new AbortController().signal,
    });

    expect(reply).toBe("Привет!");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const body = JSON.parse(init.body) as {
      messages: Array<{ role: string; content: string }>;
      temperature: number;
      max_tokens: number;
    };
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).toContain("Ты Аня, добрая и спокойная.");
    expect(body.messages[0].content).not.toContain(USER_MARKER);
    expect(body.temperature).toBe(0.8);
    expect(body.max_tokens).toBe(160);
  });
});

function stubChatResponse(content: string) {
  const fetchMock = vi.fn(async (_url: string, _init: { body: string }) => ({
    ok: true,
    json: async () => ({ choices: [{ message: { content } }] }),
    text: async () => "",
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function sentBody(fetchMock: ReturnType<typeof stubChatResponse>) {
  const [, init] = fetchMock.mock.calls[0];
  return JSON.parse(init.body) as {
    messages: Array<{ role: string; content: string }>;
    temperature: number;
    max_tokens?: number;
  };
}

describe("requestChatReply memory block", () => {
  it("inserts the memory block after the time block and before the summary", async () => {
    const fetchMock = stubChatResponse("Ответ");
    await requestChatReply({
      settings,
      character,
      history,
      summary: "Ранее обсуждали книги.",
      memory: "About the user:\n- Любит кофе",
      signal: new AbortController().signal,
    });

    const system = sentBody(fetchMock).messages[0].content;
    expect(system).toContain("Relevant long-term memory");
    expect(system).toContain("- Любит кофе");
    expect(system.indexOf("Relevant long-term memory")).toBeGreaterThan(
      system.indexOf("It is now"),
    );
    expect(system.indexOf("Relevant long-term memory")).toBeLessThan(
      system.indexOf("Summary of the earlier part"),
    );
  });

  it("omits the block when no memory is provided", async () => {
    const fetchMock = stubChatResponse("Ответ");
    await requestChatReply({
      settings,
      character,
      history,
      signal: new AbortController().signal,
    });

    expect(sentBody(fetchMock).messages[0].content).not.toContain(
      "Relevant long-term memory",
    );
  });
});

describe("requestMemoryCandidates", () => {
  it("sends a low-temperature extraction request with recent messages", async () => {
    const raw = '[{"scope":"user","kind":"fact","text":"Любит кофе","confidence":0.9}]';
    const fetchMock = stubChatResponse(raw);

    const result = await requestMemoryCandidates({
      settings,
      character,
      messages: history,
      signal: new AbortController().signal,
    });

    expect(result).toBe(raw);
    const body = sentBody(fetchMock);
    expect(body.temperature).toBe(0.1);
    expect(body.max_tokens).toBe(400);
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).toContain("JSON array");
    expect(body.messages[0].content).toContain("Never store secrets");
    expect(body.messages[1].role).toBe("user");
    expect(body.messages[1].content).toContain(USER_MARKER);
    expect(body.messages[1].content).toContain("Аня:");
  });
});
