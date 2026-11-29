import { afterEach, describe, expect, it, vi } from "vitest";
import { buildProactiveSystemText, requestProactiveReply } from "./llm";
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
    expect(text).toContain("1–2 предложения");
    expect(text).toContain("Не пиши за пользователя");
    expect(text).toContain("reaction");
  });

  it("adds only the last sent bot message to follow-up, capped at 300 characters", () => {
    const text = promptFor("follow-up");
    expect(text).toContain("Твоё последнее сообщение: «Давай поговорим о книгах.»");
    expect(text).toContain("не ответил");
    expect(text).toContain("не повторяй фразу дословно");
    expect(text).not.toContain("Черновик");

    const longText = `${"а".repeat(300)}ХВОСТ_НЕ_ДОЛЖЕН_ПОПАСТЬ`;
    const longPrompt = buildProactiveSystemText({
      settings,
      character,
      history: [{ id: "b3", text: longText, from: "bot" }],
      kind: "follow-up",
    });
    expect(longPrompt).toContain(`«${"а".repeat(300)}»`);
    expect(longPrompt).not.toContain("ХВОСТ_НЕ_ДОЛЖЕН_ПОПАСТЬ");
  });

  it("adds the time of day to random replies even when realTime is disabled", () => {
    const text = promptFor("random", { ...character, realTime: false });
    expect(text).toMatch(/Сейчас .+ по локальному времени \((ночь|утро|день|вечер)\)/);
    expect(text).toContain("Придумай случайную, но внятную реплику");
    expect(text).toContain("Не упоминай паузу");
  });

  it("keeps greeting free of time and history", () => {
    const text = promptFor("greeting");
    expect(text).toContain("Поприветствуй его одной короткой фразой");
    expect(text).not.toContain("по локальному времени");
    expect(text).not.toContain("Твоё последнее сообщение");
    expect(text).not.toContain("Краткое резюме");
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
