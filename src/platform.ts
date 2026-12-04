import { platformInfo, type PlatformInfo } from "./store";

/**
 * Platform-specific capabilities that are not (yet) available everywhere.
 *
 * The frontend hides or disables features that the current OS cannot run so
 * users never hit a dead button. The backend still returns a clear error as a
 * second line of defence.
 */
export type PlatformCapabilities = {
  /** WASAPI loopback / ScreenCaptureKit system audio capture. */
  systemAudio: boolean;
  /** Bundled Parakeet STT runtime (`crispasr`). */
  localSpeech: boolean;
  /** Screenshot capture through the backend. */
  screenshot: boolean;
  /** Local llama.cpp TTS runner is installable. */
  tts: boolean;
};

const MACOS = "macos";
const WINDOWS = "windows";

export function isMacos(info: PlatformInfo): boolean {
  return info.os === MACOS;
}

export function isWindows(info: PlatformInfo): boolean {
  return info.os === WINDOWS;
}

export function platformCapabilities(info: PlatformInfo): PlatformCapabilities {
  if (info.os === MACOS) {
    return {
      systemAudio: true,
      localSpeech: info.arch === "aarch64",
      screenshot: true,
      tts: true,
    };
  }
  if (info.os === WINDOWS) {
    return {
      systemAudio: false,
      localSpeech: false,
      screenshot: true,
      tts: true,
    };
  }
  return {
    systemAudio: false,
    localSpeech: false,
    screenshot: false,
    tts: false,
  };
}

let cachedInfo: Promise<PlatformInfo> | null = null;

/** Load the OS/arch once per session. Errors report an unknown platform. */
export function loadPlatformInfo(): Promise<PlatformInfo> {
  if (!cachedInfo) {
    cachedInfo = platformInfo().catch(() => ({ os: "unknown", arch: "unknown" }));
  }
  return cachedInfo;
}

let cachedCapabilities: Promise<PlatformCapabilities> | null = null;

/**
 * Load platform capabilities once per session. Errors fall back to the
 * conservative "nothing optional is available" set.
 */
export function loadPlatformCapabilities(): Promise<PlatformCapabilities> {
  if (!cachedCapabilities) {
    cachedCapabilities = loadPlatformInfo().then(platformCapabilities);
  }
  return cachedCapabilities;
}
