import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchTtsVoices,
  sanitizeSpeechText,
  splitIntoSentences,
  TtsPlayer,
  trimPcmTail,
  wavDurationFromBase64,
} from "./tts";
import {
  ttsDownloadBadge,
  ttsModelOption,
  ttsOptionBadge,
  ttsRequestVoice,
  ttsVoiceOptions,
} from "./ttsModels";

afterEach(() => vi.unstubAllGlobals());

describe("sanitizeSpeechText", () => {
  it("removes a reaction tag at the end", () => {
    expect(sanitizeSpeechText("Hello there [[reaction:smile]]")).toBe("Hello there");
  });

  it("removes a mid-text reaction tag", () => {
    expect(sanitizeSpeechText("Hello [[reaction:wave]] there")).toBe("Hello there");
  });

  it("removes think blocks, including unterminated ones", () => {
    expect(sanitizeSpeechText("<think>secret plan</think>Hello!")).toBe("Hello!");
    expect(sanitizeSpeechText("<think>secret plan Hello!")).toBe("");
  });

  it("removes reasoning blocks, including unterminated ones", () => {
    expect(sanitizeSpeechText("<reasoning>quiet thoughts</reasoning>Hi.")).toBe("Hi.");
    expect(sanitizeSpeechText("Hi. <reasoning>quiet thoughts")).toBe("Hi.");
  });

  it("removes speaker markers", () => {
    expect(sanitizeSpeechText("[[speaker:0]]Hi there")).toBe("Hi there");
    expect(sanitizeSpeechText("Hi [[speaker:12]] there")).toBe("Hi there");
  });

  it("removes incomplete trailing tags", () => {
    expect(sanitizeSpeechText("Hello [[reaction:smi")).toBe("Hello");
    expect(sanitizeSpeechText("Hello [[speaker:0")).toBe("Hello");
  });

  it("collapses whitespace and trims", () => {
    expect(sanitizeSpeechText("  Hello   there\t again\n now  ")).toBe("Hello there again now");
  });
});

describe("splitIntoSentences", () => {
  it("splits two simple sentences and keeps terminators", () => {
    expect(splitIntoSentences("Hello there. Goodbye now.")).toEqual([
      "Hello there.",
      "Goodbye now.",
    ]);
  });

  it("does not split after Mr.", () => {
    expect(splitIntoSentences("Mr. Smith arrived. Bye.")).toEqual([
      "Mr. Smith arrived.",
      "Bye.",
    ]);
  });

  it("does not split inside e.g.", () => {
    expect(splitIntoSentences("We use e.g. ducks. OK.")).toEqual([
      "We use e.g. ducks.",
      "OK.",
    ]);
  });

  it("splits on exclamation and question marks", () => {
    expect(splitIntoSentences("Wow! Really?")).toEqual(["Wow!", "Really?"]);
  });

  it("splits on ellipses and keeps them attached", () => {
    expect(splitIntoSentences("Hmm... okay… fine.")).toEqual([
      "Hmm...",
      "okay…",
      "fine.",
    ]);
  });

  it("splits on newline boundaries", () => {
    expect(splitIntoSentences("First line\nSecond line")).toEqual([
      "First line",
      "Second line",
    ]);
  });

  it("returns no sentences for empty or whitespace-only input", () => {
    expect(splitIntoSentences("")).toEqual([]);
    expect(splitIntoSentences("   \n\t ")).toEqual([]);
  });

  it("round-trips cleaned text modulo whitespace", () => {
    const cleaned = sanitizeSpeechText(
      "Mr. Smith said e.g. hello! Really? Yes... Fine.\nNext [[reaction:nod]] line.",
    );
    const squashed = (value: string): string => value.replace(/\s+/g, " ").trim();
    expect(squashed(splitIntoSentences(cleaned).join(" "))).toBe(squashed(cleaned));
  });
});

describe("TtsPlayer.speak without AudioContext", () => {
  it("resolves for empty text without fetching", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const player = new TtsPlayer();

    await expect(
      player.speak("   [[reaction:shrug]]   ", { port: 1234, volume: 0.5 }),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(false);
  });

  it("resolves without fetching for non-empty text in a node-like environment", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const player = new TtsPlayer();

    await expect(
      player.speak("Hello there.", { port: 1234, volume: 0.5 }),
    ).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(player.isPlaying).toBe(false);
  });
});

describe("TtsPlayer cancellation", () => {
  it("does not schedule audio when stopped while a fetch is in flight", async () => {
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    let finishFetch!: (value: unknown) => void;
    const fetchMock = vi.fn(() => {
      markStarted();
      return new Promise((resolve) => {
        finishFetch = resolve;
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      createGain() {
        return { gain: { value: 0 }, connect: () => {}, disconnect: () => {} };
      }
      createBuffer() {
        throw new Error("createBuffer must not be called after stop");
      }
      resume() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);

    const player = new TtsPlayer();
    const speaking = player.speak("Hello there.", { port: 1234, volume: 1 });
    await started;
    player.stop();
    finishFetch({ ok: true, status: 200, headers: { get: () => null } });

    await expect(speaking).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(player.isPlaying).toBe(false);
  });
});

describe("wavDurationFromBase64", () => {
  const wavHeader = (seconds: number): string => {
    const byteRate = 24000 * 2;
    const dataSize = Math.round(byteRate * seconds);
    const bytes = new Uint8Array(44);
    const ascii = (offset: number, value: string): void => {
      for (let i = 0; i < value.length; i += 1) bytes[offset + i] = value.charCodeAt(i);
    };
    const u32 = (offset: number, value: number): void => {
      bytes[offset] = value & 0xff;
      bytes[offset + 1] = (value >> 8) & 0xff;
      bytes[offset + 2] = (value >> 16) & 0xff;
      bytes[offset + 3] = (value >> 24) & 0xff;
    };
    ascii(0, "RIFF");
    u32(4, 36 + dataSize);
    ascii(8, "WAVE");
    ascii(12, "fmt ");
    u32(16, 16);
    bytes[20] = 1;
    bytes[22] = 1;
    u32(24, 24000);
    u32(28, byteRate);
    bytes[32] = 2;
    bytes[34] = 16;
    ascii(36, "data");
    u32(40, dataSize);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  };

  it("reads duration from a PCM16 WAV header", () => {
    expect(wavDurationFromBase64(wavHeader(10))).toBe(10);
    expect(wavDurationFromBase64(wavHeader(41))).toBe(41);
  });

  it("returns null for non-WAV or broken data", () => {
    expect(wavDurationFromBase64(btoa("ID3audio"))).toBeNull();
    expect(wavDurationFromBase64("not-base64")).toBeNull();
  });
});

describe("trimPcmTail", () => {
  const pcm = (samples: number[]): Uint8Array => {
    const bytes = new Uint8Array(samples.length * 2);
    const view = new DataView(bytes.buffer);
    samples.forEach((sample, index) => view.setInt16(index * 2, sample, true));
    return bytes;
  };

  it("drops trailing near-silence but keeps a short tail", () => {
    const result = trimPcmTail(pcm([1000, -1000, 0, 0, 0, 0, 0]), 1000, 4, 0.004);
    expect(result.length).toBe(8);
  });

  it("keeps audio and handles empty input", () => {
    expect(trimPcmTail(pcm([1000, 0, 1000]), 1000, 1).length).toBe(6);
    expect(trimPcmTail(new Uint8Array(), 1000).length).toBe(0);
  });
});

describe("ttsRequestVoice", () => {
  it("uses a predefined voice when no reference is present", () => {
    const kokoro = ttsModelOption("kokoro-82m");
    expect(ttsRequestVoice(kokoro, "en-us", false)).toBe("af_heart");
  });

  it("uses the voice chosen by the user", () => {
    const kokoro = ttsModelOption("kokoro-82m");
    expect(ttsRequestVoice(kokoro, "en-us", false, "af_bella")).toBe("af_bella");
    expect(ttsRequestVoice(kokoro, "en-us", false, "  ")).toBe("af_heart");
  });

  it("suppresses the voice when cloning from a reference", () => {
    const zonos = ttsModelOption("zonos3-mini");
    expect(ttsRequestVoice(zonos, "en", true)).toBeUndefined();
    expect(ttsRequestVoice(zonos, "en", true, "Savannah_en-American_F_1")).toBeUndefined();
    expect(ttsRequestVoice(zonos, "en", false)).toBe("Savannah_en-American_F_1");
    expect(ttsRequestVoice(zonos, "fr", false)).toBeUndefined();
  });
});

describe("ttsVoiceOptions", () => {
  it("prefers voices reported by /props for dynamic models", () => {
    const kokoro = ttsModelOption("kokoro-82m");
    expect(ttsVoiceOptions(kokoro)).toEqual(["af_heart"]);
    expect(ttsVoiceOptions(kokoro, ["af_bella", "af_heart", "", " "])).toEqual([
      "af_bella",
      "af_heart",
    ]);
  });

  it("keeps the static list for tiny-voca", () => {
    expect(ttsVoiceOptions(ttsModelOption("tiny-voca"), ["other"])).toEqual(["M2", "F2"]);
  });
});

describe("tts statuses", () => {
  it("reports download state", () => {
    expect(ttsDownloadBadge({ installed: true, partial: false })).toEqual({
      labelKey: "settings.tts.badge.installed",
      tone: "success",
    });
    expect(ttsDownloadBadge({ installed: false, partial: true })).toEqual({
      labelKey: "settings.tts.badge.damaged",
      tone: "error",
    });
    expect(ttsDownloadBadge({ installed: false, partial: false })).toEqual({
      labelKey: "settings.tts.badge.notDownloaded",
      tone: "muted",
    });
    expect(ttsDownloadBadge({ installed: false, partial: false, downloadPercent: 42 })).toEqual({
      labelKey: "settings.tts.badge.downloading",
      vars: { percent: 42 },
      tone: "info",
    });
  });

  it("reports option availability", () => {
    expect(ttsOptionBadge({ supported: false, installed: true })).toEqual({
      labelKey: "settings.tts.badge.unsupported",
      tone: "muted",
    });
    expect(ttsOptionBadge({ supported: true, installed: false })).toEqual({
      labelKey: "settings.tts.badge.unavailable",
      tone: "warning",
    });
    expect(ttsOptionBadge({ supported: true, installed: true, note: "игнорируется" })).toEqual({
      label: "игнорируется",
      tone: "warning",
    });
    expect(ttsOptionBadge({ supported: true, installed: true })).toEqual({
      labelKey: "settings.tts.badge.available",
      tone: "success",
    });
  });
});

describe("fetchTtsVoices", () => {
  it("reads voices from /props", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ voices: ["af_heart", "af_bella", "", 7] }),
      })),
    );
    await expect(fetchTtsVoices(8083)).resolves.toEqual(["af_heart", "af_bella"]);
  });

  it("returns an empty list when props are unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
    await expect(fetchTtsVoices(8083)).resolves.toEqual([]);
  });
});
