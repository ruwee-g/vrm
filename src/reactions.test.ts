import { describe, expect, it } from "vitest";
import {
  normalizeReaction,
  parseReaction,
  REACTION_IDS,
  REACTION_LABELS,
  REACTION_PROMPT_HINT,
  REACTIONS,
} from "./reactions";

describe("reaction table", () => {
  it("has a config and a label for every id", () => {
    for (const id of REACTION_IDS) {
      expect(REACTIONS[id], id).toBeDefined();
      expect(REACTION_LABELS[id]?.trim(), id).toBeTruthy();
    }
  });

  it("lists every id in the prompt hint", () => {
    for (const id of REACTION_IDS) {
      expect(REACTION_PROMPT_HINT).toContain(
        `${id} — ${REACTION_LABELS[id].toLowerCase()}`,
      );
    }
  });

  it("only points animation urls at the bundled folder", () => {
    for (const id of REACTION_IDS) {
      const url = REACTIONS[id].animationUrl;
      if (url) expect(url.startsWith("/animations/"), `${id}: ${url}`).toBe(true);
    }
  });
});

describe("normalizeReaction", () => {
  it("accepts ids", () => {
    expect(normalizeReaction("disagree")).toBe("disagree");
    expect(normalizeReaction("  Notice ")).toBe("notice");
    expect(normalizeReaction("gratitude")).toBe("gratitude");
  });

  it("maps aliases to the new reactions", () => {
    expect(normalizeReaction("annoyance")).toBe("disagree");
    expect(normalizeReaction("interested")).toBe("notice");
    expect(normalizeReaction("curious")).toBe("curiosity");
    expect(normalizeReaction("shy")).toBe("embarrassed");
    expect(normalizeReaction("thank_you")).toBe("gratitude");
    expect(normalizeReaction("salute")).toBe("optimism");
    expect(normalizeReaction("proud")).toBe("pride");
    expect(normalizeReaction("relieved")).toBe("relief");
  });

  it("rejects unknown values", () => {
    expect(normalizeReaction("confused")).toBeNull();
    expect(normalizeReaction("")).toBeNull();
  });
});

describe("parseReaction", () => {
  it("strips a trailing tag", () => {
    expect(parseReaction("Так и должно быть.\n[[reaction:pride]]")).toEqual({
      text: "Так и должно быть.",
      reaction: "pride",
    });
  });

  it("uses the last tag only when it ends the reply", () => {
    expect(parseReaction("[[reaction:happy]] text [[reaction:relief]]")).toEqual({
      text: "[[reaction:happy]] text",
      reaction: "relief",
    });
  });

  it("normalizes aliases inside the tag", () => {
    expect(parseReaction("Спасибо!\n[[reaction:thanks]]").reaction).toBe(
      "gratitude",
    );
  });

  it("keeps the text and drops an unknown tag", () => {
    expect(parseReaction("ok\n[[reaction:confused]]")).toEqual({ text: "ok" });
  });
});
