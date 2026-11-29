// Frontend catalog for TTS request parameters. Download hashes live in Rust.

export type TtsModelId =
  | "chatterbox-turbo"
  | "kokoro-82m"
  | "tiny-voca"
  | "qwen3-tts-1.7b"
  | "zonos3-mini";

export type TtsModelOption = {
  id: TtsModelId;
  label: string;
  languageTag: string;
  languages: string[];
  defaultLanguage: string;
  voice?: string;
  voices?: string[];
  dynamicVoices?: boolean;
  cloning: boolean;
  trimTail: boolean;
  hint: string;
};

export type TtsStatusTone = "success" | "warning" | "error" | "info" | "muted";

export type TtsStatusBadge = {
  label: string;
  tone: TtsStatusTone;
};

export const TTS_MODEL_OPTIONS: TtsModelOption[] = [
  {
    id: "chatterbox-turbo",
    label: "Chatterbox Turbo",
    languageTag: "EN",
    languages: ["en"],
    defaultLanguage: "en",
    cloning: true,
    trimTail: true,
    hint: "Клонирование голоса по WAV/MP3; английский.",
  },
  {
    id: "kokoro-82m",
    label: "Kokoro-82M",
    languageTag: "EN",
    languages: ["en-us", "en-gb"],
    defaultLanguage: "en-us",
    voice: "af_heart",
    dynamicVoices: true,
    cloning: false,
    trimTail: false,
    hint: "54 готовых голоса, очень быстрый старт; английский.",
  },
  {
    id: "tiny-voca",
    label: "tiny-voca",
    languageTag: "EN",
    languages: ["en"],
    defaultLanguage: "en",
    voice: "M2",
    voices: ["M2", "F2"],
    cloning: false,
    trimTail: false,
    hint: "Миниатюрная модель ~25 МБ с двумя голосами.",
  },
  {
    id: "qwen3-tts-1.7b",
    label: "Qwen3-TTS 1.7B",
    languageTag: "EN+RU · 10 языков",
    languages: ["en", "ru", "zh", "de", "it", "pt", "es", "ja", "ko", "fr"],
    defaultLanguage: "en",
    cloning: true,
    trimTail: false,
    hint: "Русский через lang: ru; клонирование голоса.",
  },
  {
    id: "zonos3-mini",
    label: "ZONOS3 Mini",
    languageTag: "43 языка · EN",
    languages: ["en", "fr", "de", "es", "it", "pt", "ja", "zh"],
    defaultLanguage: "en",
    voice: "Savannah_en-American_F_1",
    dynamicVoices: true,
    cloning: true,
    trimTail: false,
    hint: "43 языка upstream; llama.cpp нормализует 8. Клонирование по референсу.",
  },
];

export function isTtsModelId(value: string | undefined): value is TtsModelId {
  return TTS_MODEL_OPTIONS.some((model) => model.id === value);
}

export function ttsModelOption(id: string | undefined): TtsModelOption {
  return TTS_MODEL_OPTIONS.find((model) => model.id === id) ?? TTS_MODEL_OPTIONS[0];
}

export function ttsSupportsLanguage(option: TtsModelOption): boolean {
  return option.languages.length > 1;
}

export function ttsSupportsVoice(option: TtsModelOption): boolean {
  return Boolean(option.voice || option.voices?.length || option.dynamicVoices);
}

export function ttsSupportsReference(option: TtsModelOption): boolean {
  return option.cloning;
}

export function ttsSupportsPauses(option: TtsModelOption): boolean {
  return option.trimTail;
}

export function ttsVoiceOptions(option: TtsModelOption, fromProps: string[] = []): string[] {
  if (option.dynamicVoices && fromProps.length > 0) {
    return Array.from(new Set(fromProps.filter((value) => value.trim().length > 0)));
  }
  if (option.voices?.length) return option.voices;
  if (option.voice) return [option.voice];
  return [];
}

export function ttsRequestVoice(
  option: TtsModelOption,
  language: string,
  hasReference: boolean,
  selectedVoice?: string,
): string | undefined {
  if (!ttsSupportsVoice(option) || hasReference) return undefined;
  const voice = selectedVoice?.trim() || option.voice;
  if (!voice) return undefined;
  if (option.id === "zonos3-mini" && !language.startsWith("en") && voice === option.voice) {
    return undefined;
  }
  return voice;
}

export function ttsDownloadBadge(input: {
  installed: boolean;
  partial: boolean;
  downloadPercent?: number;
}): TtsStatusBadge {
  if (input.downloadPercent !== undefined) {
    return { label: `загружается ${input.downloadPercent}%`, tone: "info" };
  }
  if (input.installed) return { label: "скачана", tone: "success" };
  if (input.partial) return { label: "повреждена", tone: "error" };
  return { label: "не скачана", tone: "muted" };
}

export function ttsOptionBadge(input: {
  supported: boolean;
  installed: boolean;
  note?: string;
}): TtsStatusBadge {
  if (!input.supported) return { label: "модель не поддерживает", tone: "muted" };
  if (!input.installed) return { label: "недоступно: скачайте модель", tone: "warning" };
  if (input.note) return { label: input.note, tone: "warning" };
  return { label: "доступно", tone: "success" };
}
