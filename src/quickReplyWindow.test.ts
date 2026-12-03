import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/event", () => ({
  emitTo: vi.fn(),
  listen: vi.fn(),
}));

vi.mock("@tauri-apps/api/webviewWindow", () => ({
  WebviewWindow: vi.fn(),
}));

import { parseQuickReplyParams } from "./quickReplyWindow";

describe("quick reply params", () => {
  it("ignores URLs that are not the quick reply window", () => {
    expect(parseQuickReplyParams("")).toBeNull();
    expect(parseQuickReplyParams("?window=settings")).toBeNull();
  });

  it("reads the payload from the URL", () => {
    const params = new URLSearchParams({
      window: "quick-reply",
      chatId: "chat-1",
      characterId: "char-1",
      title: "Nova",
      body: "Hi there",
    });
    expect(parseQuickReplyParams(`?${params.toString()}`)).toEqual({
      chatId: "chat-1",
      characterId: "char-1",
      title: "Nova",
      body: "Hi there",
    });
  });

  it("falls back to empty strings for missing fields", () => {
    expect(parseQuickReplyParams("?window=quick-reply")).toEqual({
      chatId: "",
      characterId: "",
      title: "",
      body: "",
    });
  });
});
