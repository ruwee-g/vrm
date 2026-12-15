import { describe, expect, it } from "vitest";
import {
  familyById,
  familySize,
  findQuantByPath,
  formatBytes,
  quantById,
  quantTier,
  sortFamilies,
  sortQuants,
  type RecommendedModelFamily,
  type RecommendedQuant,
} from "./modelCatalog";

function quant(id: string, size: number, file = `${id}.gguf`): RecommendedQuant {
  return {
    id,
    quant: id.toUpperCase(),
    file,
    size,
    sha256: "a".repeat(64),
    path: `/models/${file}`,
    installed: false,
    valid: false,
    installedSize: 0,
    partial: false,
    partialSize: 0,
  };
}

function family(
  id: string,
  name: string,
  files: RecommendedQuant[],
): RecommendedModelFamily {
  return {
    id,
    name,
    params: "4B",
    repo: "org/repo",
    revision: "b".repeat(40),
    description: "",
    minRamGb: 8,
    vision: false,
    multilingual: false,
    uncensored: false,
    contextLength: 8192,
    recommendedSampling: {
      temperature: 0.7,
      topP: 0.9,
      topK: 40,
      minP: 0.05,
      repeatPenalty: 1.1,
      repeatLastN: 64,
      presencePenalty: 0,
      frequencyPenalty: 0,
      maxTokens: 0,
      seed: -1,
    },
    files,
    mmproj: null,
    installed: false,
  };
}

describe("model catalog helpers", () => {
  it("sorts quants by file size", () => {
    const files = [quant("large", 300), quant("small", 100), quant("medium", 200)];
    expect(sortQuants(files).map((file) => file.id)).toEqual([
      "small",
      "medium",
      "large",
    ]);
  });

  it("sorts families by smallest download and then name", () => {
    const small = family("small", "Zeta", [quant("q4", 100)]);
    const large = family("large", "Alpha", [quant("q8", 400)]);
    const tie = family("tie", "Beta", [quant("q4", 100)]);
    expect(sortFamilies([large, small, tie]).map((item) => item.id)).toEqual([
      "tie",
      "small",
      "large",
    ]);
    expect(familySize(large)).toBe(400);
  });

  it("finds families and quants by id", () => {
    const target = family("target", "Target", [quant("q5", 200)]);
    const families = [target];
    expect(familyById(families, "target")).toBe(target);
    expect(familyById(families, "missing")).toBeNull();
    expect(quantById(target, "q5")?.id).toBe("q5");
    expect(quantById(target, "missing")).toBeNull();
  });

  it("finds a quant by exact path or file name", () => {
    const target = family("target", "Target", [quant("q4", 100, "model-q4.gguf")]);
    const families = [target];
    expect(findQuantByPath(families, "/models/model-q4.gguf")?.quant.id).toBe("q4");
    expect(findQuantByPath(families, "C:\\models\\model-q4.gguf")?.family.id).toBe(
      "target",
    );
    expect(findQuantByPath(families, "other.gguf")).toBeNull();
  });

  it("classifies quants by relative size", () => {
    const files = [quant("compact", 100), quant("balanced", 200), quant("quality", 300)];
    const target = family("target", "Target", files);
    expect(quantTier(target, files[0])).toBe("compact");
    expect(quantTier(target, files[1])).toBe("balanced");
    expect(quantTier(target, files[2])).toBe("quality");
    expect(quantTier(family("single", "Single", [quant("only", 100)]), quant("only", 100))).toBe(
      "balanced",
    );
  });

  it("formats byte sizes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("2 KB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MB");
    expect(formatBytes(2.5 * 1024 * 1024 * 1024)).toBe("2.5 GB");
  });
});
