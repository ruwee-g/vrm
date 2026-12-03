import type { TranslationKey } from "./i18n";

export type SpeechResult = { 0: { transcript: string }; isFinal: boolean };
export type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
export type SpeechErrorEvent = { error: string };

export type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export type RecognitionConstructor = new () => Recognition;

export function getSpeechRecognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const holder = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return holder.SpeechRecognition ?? holder.webkitSpeechRecognition ?? null;
}

const ERROR_KEYS: Record<string, TranslationKey> = {
  "no-speech": "speechError.webSpeech.noSpeech",
  aborted: "speechError.webSpeech.aborted",
  "audio-capture": "speechError.webSpeech.audioCapture",
  network: "speechError.webSpeech.network",
  "not-allowed": "speechError.webSpeech.notAllowed",
  "service-not-allowed": "speechError.webSpeech.serviceNotAllowed",
  "bad-grammar": "speechError.webSpeech.badGrammar",
  "language-not-supported": "speechError.webSpeech.languageNotSupported",
};

export function describeSpeechErrorKey(code: string): TranslationKey {
  return ERROR_KEYS[code] ?? "speechError.webSpeech.generic";
}

export function collectFinalText(event: SpeechEvent): string {
  const parts: string[] = [];
  for (let i = event.resultIndex; i < event.results.length; i += 1) {
    const result = event.results[i];
    if (result.isFinal) {
      const text = result[0]?.transcript?.trim();
      if (text) parts.push(text);
    }
  }
  return parts.join(" ").trim();
}
