// Local llama.cpp llama-server TTS client using streaming raw PCM16.

export type TtsConfig = {
  port: number;
  referenceBase64?: string;
  volume: number;
  language?: string;
  voice?: string;
  cloning?: boolean;
  trimTail?: boolean;
  compactPauses?: boolean;
};

const DEFAULT_SAMPLE_RATE = 24000;

const ABBREVIATION_PATTERN =
  /\b(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|a\.m|p\.m|fig|no|inc|ltd|co|approx)\./gi;
const INITIALS_PATTERN = /\b(?:[A-Za-z]\.)+/g;

function clampVolume(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}

function decodeBase64Prefix(base64: string, maxBytes: number): Uint8Array {
  const chars = Math.min(base64.length, Math.ceil(maxBytes / 3) * 4);
  let binary: string;
  try {
    binary = atob(base64.slice(0, chars));
  } catch {
    return new Uint8Array(0);
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function chunkId(bytes: Uint8Array, offset: number, length: number): string {
  let value = "";
  for (let i = 0; i < length; i += 1) value += String.fromCharCode(bytes[offset + i]);
  return value;
}

export function wavDurationFromBase64(base64: string): number | null {
  const bytes = decodeBase64Prefix(base64, 4096);
  if (bytes.length < 44 || chunkId(bytes, 0, 4) !== "RIFF" || chunkId(bytes, 8, 4) !== "WAVE") {
    return null;
  }
  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (offset + 8 <= bytes.length) {
    const id = chunkId(bytes, offset, 4);
    const size = readU32(bytes, offset + 4);
    const body = offset + 8;
    if (id === "fmt " && body + 16 <= bytes.length) {
      byteRate = readU32(bytes, body + 8);
    } else if (id === "data") {
      dataSize = size;
      break;
    }
    offset = body + size + (size % 2);
  }
  if (!byteRate || !dataSize || dataSize === 0xffffffff) return null;
  const duration = dataSize / byteRate;
  return Number.isFinite(duration) && duration > 0 ? duration : null;
}

export function referenceDurationFromBase64(base64: string, fileName: string): Promise<number | null> {
  if (!/\.mp3$/i.test(fileName)) {
    return Promise.resolve(wavDurationFromBase64(base64));
  }
  return new Promise((resolve) => {
    const audio = new Audio();
    const timer = window.setTimeout(() => resolve(null), 3000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      window.clearTimeout(timer);
      resolve(Number.isFinite(audio.duration) ? audio.duration : null);
    };
    audio.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    audio.src = `data:audio/mpeg;base64,${base64}`;
  });
}

export async function fetchTtsVoices(port: number): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/props`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const payload = (await response.json()) as { voices?: unknown };
    if (!Array.isArray(payload.voices)) return [];
    return payload.voices.filter(
      (voice): voice is string => typeof voice === "string" && voice.trim().length > 0,
    );
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function sanitizeSpeechText(text: string): string {
  return text
    .replace(/<(think|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(think|reasoning)\b[^>]*>[\s\S]*$/gi, "")
    .replace(/\[\[reaction:[\s\S]*?\]\]/gi, "")
    .replace(/\[\[speaker:[\s\S]*?\]\]/gi, "")
    .replace(/\[\[(reaction|speaker):[^\]]*$/i, "")
    .replace(/<(think|reasoning)\b[^>]*>[^<]*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function protectedDotIndexes(text: string): Set<number> {
  const indexes = new Set<number>();
  const mark = (pattern: RegExp): void => {
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      const value = match[0];
      for (let i = 0; i < value.length; i += 1) {
        if (value[i] === ".") indexes.add(start + i);
      }
    }
  };
  mark(ABBREVIATION_PATTERN);
  mark(INITIALS_PATTERN);
  return indexes;
}

function isDecimalDot(text: string, index: number): boolean {
  return /\d/.test(text.charAt(index - 1)) && /\d/.test(text.charAt(index + 1));
}

export function splitIntoSentences(text: string): string[] {
  const sentences: string[] = [];
  const protectedDots = protectedDotIndexes(text);
  let current = "";
  const flush = (): void => {
    const value = current.trim();
    if (value) sentences.push(value);
    current = "";
  };
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === "\n" || char === "\r") {
      flush();
      continue;
    }
    const sentenceDot = char === "." && !protectedDots.has(i) && !isDecimalDot(text, i);
    if (sentenceDot || char === "!" || char === "?" || char === "…") {
      current += char;
      if (sentenceDot) {
        while (text[i + 1] === ".") {
          i += 1;
          current += ".";
        }
      }
      while (i + 1 < text.length && "!?…".includes(text[i + 1])) {
        i += 1;
        current += text[i];
      }
      flush();
      continue;
    }
    current += char;
  }
  flush();
  return sentences;
}

let sharedContext: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  if (!sharedContext) sharedContext = new AudioContext();
  return sharedContext;
}

function parseSampleRate(contentType: string | null): number {
  const rate = Number(contentType?.match(/rate\s*=\s*(\d+)/i)?.[1]);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_SAMPLE_RATE;
}

export function trimPcmTail(
  bytes: Uint8Array,
  sampleRate: number,
  keepMs = 80,
  threshold = 0.004,
): Uint8Array {
  const frames = Math.floor(bytes.length / 2);
  if (frames === 0) return bytes;
  const keepFrames = Math.min(frames, Math.max(1, Math.floor((sampleRate * keepMs) / 1000)));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = frames;
  for (let i = frames - 1; i >= keepFrames; i -= 1) {
    const amplitude = Math.abs(view.getInt16(i * 2, true)) / 32768;
    if (amplitude > threshold) break;
    end = i;
  }
  return bytes.slice(0, end * 2);
}

export class TtsPlayer {
  private chain: Promise<void> = Promise.resolve();
  private generation = 0;
  private controller: AbortController | null = null;
  private fetching = false;
  private readonly sources = new Set<AudioBufferSourceNode>();
  private readonly releases = new Set<() => void>();
  private gain: GainNode | null = null;
  private volume = 1;
  private baseVolume = 1;

  get isPlaying(): boolean {
    return this.fetching || this.sources.size > 0;
  }

  setVolume(volume: number): void {
    this.volume = clampVolume(volume);
    if (this.gain) this.gain.gain.value = clampVolume(this.volume * this.baseVolume);
  }

  stop(): void {
    this.generation += 1;
    this.controller?.abort();
    this.controller = null;
    this.fetching = false;
    for (const release of Array.from(this.releases)) release();
    this.releases.clear();
    for (const source of Array.from(this.sources)) {
      this.sources.delete(source);
      source.onended = null;
      try {
        source.stop();
      } catch {}
      try {
        source.disconnect();
      } catch {}
    }
    if (this.gain) {
      try {
        this.gain.disconnect();
      } catch {}
      this.gain = null;
    }
  }

  speak(text: string, config: TtsConfig): Promise<void> {
    const sentences = splitIntoSentences(sanitizeSpeechText(text));
    if (sentences.length === 0) return Promise.resolve();
    const generation = this.generation;
    const task = this.chain.then(() => this.run(sentences, config, generation));
    this.chain = task.catch(() => {});
    return task;
  }

  private async run(
    sentences: string[],
    config: TtsConfig,
    generation: number,
  ): Promise<void> {
    const context = getContext();
    if (!context || generation !== this.generation) return;
    if (context.state === "suspended") await context.resume();
    if (generation !== this.generation) return;
    const gain = context.createGain();
    this.baseVolume = clampVolume(config.volume);
    gain.gain.value = clampVolume(this.volume * this.baseVolume);
    gain.connect(context.destination);
    this.gain = gain;
    const endings: Promise<void>[] = [];
    let nextStart = context.currentTime;
    try {
      for (const sentence of sentences) {
        if (generation !== this.generation) return;
        nextStart = await this.streamSentence(
          sentence,
          config,
          generation,
          context,
          gain,
          nextStart,
          endings,
        );
        if (config.compactPauses === false) await Promise.all(endings);
      }
      if (generation === this.generation) await Promise.all(endings);
    } finally {
      if (this.gain === gain) {
        this.gain = null;
        try {
          gain.disconnect();
        } catch {}
      }
    }
  }

  private async streamSentence(
    sentence: string,
    config: TtsConfig,
    generation: number,
    context: AudioContext,
    gain: GainNode,
    startAt: number,
    endings: Promise<void>[],
  ): Promise<number> {
    const controller = new AbortController();
    this.controller = controller;
    this.fetching = true;
    let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    try {
      const body: Record<string, unknown> = {
        input: sentence,
        model: "tts",
        response_format: "pcm16",
        stream: true,
      };
      if (config.cloning !== false) body.speaker_ref_b64 = config.referenceBase64 ?? "";
      if (config.language) body.lang = config.language;
      if (config.voice) body.voice = config.voice;
      const response = await fetch(`http://127.0.0.1:${config.port}/tts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "audio/pcm",
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (generation !== this.generation) return startAt;
      if (!response.ok) {
        const text = (await response.text().catch(() => "")).slice(0, 200);
        throw new Error(`TTS request failed (${response.status}): ${text}`);
      }
      reader = response.body?.getReader() ?? null;
      if (!reader) throw new Error("TTS response has no audio stream");
      const sampleRate = parseSampleRate(response.headers?.get("content-type") ?? null);
      const chunks: Uint8Array[] = [];
      let carry: number | null = null;
      while (generation === this.generation) {
        const { value, done } = await reader.read();
        if (generation !== this.generation) return startAt;
        if (done) break;
        if (!value || value.length === 0) continue;
        let bytes = value;
        if (carry !== null) {
          const joined = new Uint8Array(value.length + 1);
          joined[0] = carry;
          joined.set(value, 1);
          bytes = joined;
          carry = null;
        }
        const complete = bytes.length - (bytes.length % 2);
        if (complete > 0) chunks.push(bytes.subarray(0, complete));
        if (complete < bytes.length) carry = bytes[bytes.length - 1];
      }
      if (generation !== this.generation || chunks.length === 0) return startAt;
      const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const merged = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      const pcm = config.trimTail ? trimPcmTail(merged, sampleRate) : merged;
      if (pcm.length === 0) return startAt;
      return this.schedulePcm(pcm, sampleRate, context, gain, startAt, endings);
    } catch (error) {
      if (generation !== this.generation) return startAt;
      throw error;
    } finally {
      if (this.controller === controller) {
        this.controller = null;
        this.fetching = false;
      }
      if (reader) void reader.cancel().catch(() => {});
    }
  }

  private schedulePcm(
    bytes: Uint8Array,
    sampleRate: number,
    context: AudioContext,
    gain: GainNode,
    startAt: number,
    endings: Promise<void>[],
  ): number {
    const frames = Math.floor(bytes.length / 2);
    if (frames === 0) return startAt;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const buffer = context.createBuffer(1, frames, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      channel[i] = view.getInt16(i * 2, true) / 32768;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    this.sources.add(source);
    let release!: () => void;
    const ended = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.releases.add(release);
    source.onended = () => {
      source.onended = null;
      this.sources.delete(source);
      this.releases.delete(release);
      try {
        source.disconnect();
      } catch {}
      release();
    };
    const when = Math.max(startAt, context.currentTime);
    source.start(when);
    endings.push(ended);
    return when + buffer.duration;
  }
}

export const ttsPlayer = new TtsPlayer();
