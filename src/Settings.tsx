import { useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ensureNotificationPermission,
  notificationPermission,
  notifyTest,
  type NotificationPermissionState,
} from "./notifications";
import {
  CAPTURE_ERROR_KEYS,
  SpeechCaptureError,
  LocalMicRecorder,
  type LocalCaptureStats,
} from "./localSpeech";
import {
  collectFinalText,
  describeSpeechErrorKey,
  getSpeechRecognitionConstructor,
  type Recognition,
} from "./speech";
import { IS_PRERELEASE } from "./channel";
import { applyTheme, isTheme, listenThemeChanges } from "./theme";
import { useT, useUiLanguage, writeUiLanguage } from "./uiLanguage";
import type { TranslationKey, UiLanguage } from "./i18n";
import {
  normalizeMemoryText,
  type MemoryItem,
  type MemoryKind,
  type MemoryScope,
} from "./memory";
import { fetchTtsVoices, referenceDurationFromBase64, ttsPlayer } from "./tts";
import {
  startSystemAudio,
  stopSystemAudio,
  systemAudioStatus,
  type SystemAudioStatus,
} from "./systemAudio";
import {
  UpdateError,
  checkForUpdates,
  currentAppVersion,
  installAvailableUpdate,
  startUpdateWatcher,
  subscribeToUpdates,
  type UpdateInfo,
} from "./updates";
import {
  DEFAULT_BACKGROUND_ID,
  DEFAULT_MEMORY_SETTINGS,
  DEFAULT_MODEL_ID,
  DEFAULT_PERSONA_SETTINGS,
  DEFAULT_SETTINGS,
  DEFAULT_SYSTEM_PROMPT,
  apiChatCompletion,
  apiListModels,
  base64ToArrayBuffer,
  cancelSpeechDownload,
  cancelTtsDownload,
  characterModelIds,  clearChat,
  dataUrlBytes,
  deleteBackground,
  deleteMemories,
  deleteSpeechModel,
  deleteTtsModel,
  deleteTtsRunner,
  deleteVrmModel,
  downloadSpeechModel,
  downloadTtsModel,
  downloadTtsRunner,
  emptyCharacterBackgrounds,
  listBackgrounds,
  listGroupChats,
  listRecommendedModels,
  downloadRecommendedModel,
  cancelModelDownload,
  listVrmModels,
  normalizeCharacterBackgrounds,
  openDataDir,
  readBackground,
  readCharacters,
  readMemories,
  readVrmModelBase64,
  readVrmPreview,
  readCharacterBackgrounds,
  readSettings,
  renameBackground,
  renameVrmModel,
  saveBackground,
  saveVrmModel,
  saveVrmPreview,
  setActiveCharacter,
  speechDebug,
  speechModelInfo,
  speechRuntimeInfo,
  sttStart,
  sttStatus,
  sttStop,
  transcribeAudio,
  ttsModelsInfo,
  ttsReferenceBase64,
  ttsRunnerInfo,
  ttsStart,
  ttsStatus,
  ttsStop,
  validateGguf,
  writeCharacterBackgrounds,
  writeCharacters,
  writeMemories,
  writeSettings,
  type ApiSettings,
  type AppSettings,
  type BackgroundInfo,
  type Character,
  type CharacterBackgrounds,
  type ChatAppearance,
  type GroupChatInfo,
  type GroupResponseLength,
  type GroupSettings,
  type MemorySettings,
  type LocalLlmSamplingSettings,
  DEFAULT_LOCAL_LLM_SAMPLING,
  normalizeLocalLlmSamplingSettings,
  type ModelMode,
  type ModelStatus,
  type NavbarVisibility,
  type PersonaSettings,
  type Reasoning,
  type SpeechDownloadProgress,
  type SpeechEngine,
  type SpeechModelInfo,
  type SpeechQuant,
  type SpeechRuntimeInfo,
  type SpeechSettings,
  type Theme,
  type TtsDownloadProgress,
  type TtsModelInfo,
  type TtsRunnerInfo,
  type TtsSettings,
  type TtsSpeakMode,
} from "./store";
import {
  MODEL_DOWNLOAD_PROGRESS_EVENT,
  findQuantByPath,
  sortFamilies,
  sortQuants,
  type ModelDownloadProgress,
  type RecommendedModelFamily,
} from "./modelCatalog";
import {
  loadPlatformInfo,
  platformCapabilities,
  type PlatformCapabilities,
} from "./platform";
import {
  TTS_MODEL_OPTIONS,
  ttsDownloadBadge,
  ttsModelOption,
  ttsOptionBadge,
  ttsRequestVoice,
  ttsSupportsLanguage,
  ttsSupportsPauses,
  ttsSupportsReference,
  ttsSupportsVoice,
  ttsVoiceOptions,
  type TtsModelId,
  type TtsStatusBadge,
} from "./ttsModels";
import {
  NAVBAR_BUTTONS,
  isNavbarButtonVisible,
  isLockedNavbarButton,
  normalizeHiddenNavbarButtons,
  type NavbarButtonId,
} from "./navbarButtons";
import { renderVrmPreview, VrmPreviewError } from "./vrmPreview";

const GROUP_LENGTHS: GroupResponseLength[] = ["short", "normal", "detailed"];
const GROUP_LENGTH_LABELS: Record<GroupResponseLength, TranslationKey> = {
  short: "settings.group.length.short",
  normal: "settings.group.length.normal",
  detailed: "settings.group.length.detailed",
};
const API_PRESETS: Array<{
  label: string;
  labelKey?: TranslationKey;
  baseUrl: string;
  model: string;
}> = [
  { label: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  { label: "Kimi / Moonshot", baseUrl: "https://api.moonshot.ai/v1", model: "" },
  { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", model: "" },
  { label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "" },
  {
    label: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash",
  },
  {
    label: "Local server",
    labelKey: "settings.model.preset.local",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "",
  },
  { label: "Other", labelKey: "settings.model.preset.other", baseUrl: "", model: "" },
];
const AVATAR_OUTPUT_W = 486;
const AVATAR_OUTPUT_H = 864;
const AVATAR_CROP_W = 243;
const AVATAR_CROP_H = 432;
const SPEECH_LANGUAGES = [
  { value: "ru-RU", label: "Русский" },
  { value: "bg-BG", label: "Български" },
  { value: "hr-HR", label: "Hrvatski" },
  { value: "cs-CZ", label: "Čeština" },
  { value: "da-DK", label: "Dansk" },
  { value: "nl-NL", label: "Nederlands" },
  { value: "en-US", label: "English (US)" },
  { value: "en-GB", label: "English (UK)" },
  { value: "et-EE", label: "Eesti" },
  { value: "fi-FI", label: "Suomi" },
  { value: "fr-FR", label: "Français" },
  { value: "de-DE", label: "Deutsch" },
  { value: "el-GR", label: "Ελληνικά" },
  { value: "hu-HU", label: "Magyar" },
  { value: "it-IT", label: "Italiano" },
  { value: "ja-JP", label: "日本語" },
  { value: "lv-LV", label: "Latviešu" },
  { value: "lt-LT", label: "Lietuvių" },
  { value: "pl-PL", label: "Polski" },
  { value: "pt-PT", label: "Português" },
  { value: "ro-RO", label: "Română" },
  { value: "sk-SK", label: "Slovenčina" },
  { value: "sl-SI", label: "Slovenščina" },
  { value: "es-ES", label: "Español" },
  { value: "sv-SE", label: "Svenska" },
  { value: "uk-UA", label: "Українська" },
];
const PARAKEET_LANGUAGES = new Set([
  "bg", "hr", "cs", "da", "nl", "en", "et", "fi", "fr", "de", "el", "hu", "it", "lv", "lt",
  "pl", "pt", "ro", "sk", "sl", "es", "sv", "uk",
]);
const SPEECH_ENGINES: Array<{
  value: SpeechEngine;
  label?: string;
  labelKey?: TranslationKey;
}> = [
  { value: "webSpeech", label: "Web Speech" },
  { value: "localParakeet", labelKey: "settings.speech.engine.local" },
];
const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  "en-us": "English (US)",
  "en-gb": "English (UK)",
  ru: "Русский",
  zh: "中文",
  de: "Deutsch",
  it: "Italiano",
  pt: "Português",
  es: "Español",
  ja: "日本語",
  ko: "한국어",
  fr: "Français",
};

const TTS_SPEAK_MODES: Array<{
  value: TtsSpeakMode;
  labelKey: TranslationKey;
}> = [
  { value: "auto", labelKey: "settings.tts.mode.auto" },
  { value: "manual", labelKey: "settings.tts.mode.manual" },
];

const SPEECH_QUANTS: Array<{
  value: SpeechQuant;
  label: string;
  sizeKey: TranslationKey;
}> = [
  { value: "q4_k", label: "Q4_K", sizeKey: "settings.speech.quant.q4k.size" },
  { value: "q8_0", label: "Q8_0", sizeKey: "settings.speech.quant.q8.size" },
  { value: "f16", label: "F16", sizeKey: "settings.speech.quant.f16.size" },
];

function languageCode(value: string): string {
  return value.split(/[-_]/)[0].toLowerCase();
}

function isParakeetLanguage(value: string): boolean {
  return PARAKEET_LANGUAGES.has(languageCode(value));
}

async function requestNotificationAccess(): Promise<void> {
  await ensureNotificationPermission();
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function estimatePromptTokens(value: string): number {
  const text = (value ?? "").trim();
  if (!text) return 0;
  const parts = text.match(/[\p{L}\p{N}]+|[^\s]/gu) ?? [];
  const newlineTokens = (text.match(/\n/g) ?? []).length;
  return (
    parts.reduce((total, part) => {
      if (/^\p{N}+$/u.test(part)) {
        return total + Math.max(1, Math.ceil(part.length / 3));
      }
      if (/^\p{L}+$/u.test(part)) {
        const cyrillic = /[\u0400-\u04FF]/u.test(part);
        return total + Math.max(1, Math.ceil(part.length / (cyrillic ? 3 : 4)));
      }
      return total + 1;
    }, 0) + newlineTokens
  );
}

function tokenUnitKey(count: number, language: UiLanguage): TranslationKey {
  if (language === "ru") {
    const last = count % 10;
    const lastTwo = count % 100;
    if (last === 1 && lastTwo !== 11) return "common.token.one";
    if (last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14)) {
      return "common.token.few";
    }
    return "common.token.many";
  }
  return count === 1 ? "common.token.one" : "common.token.many";
}

function PromptTokenCount({ value }: { value: string }) {
  const t = useT();
  const language = useUiLanguage();
  const count = estimatePromptTokens(value);
  return (
    <p className="mt-1 text-[10px] leading-[14px] text-neutral-400">
      {t("common.tokenCount", {
        count,
        unit: t(tokenUnitKey(count, language)),
      })}
    </p>
  );
}

type SectionId =
  | "general"
  | "model"
  | "api"
  | "vrm"
  | "backgrounds"
  | "characters"
  | "persona"
  | "group"
  | "memory"
  | "speech"
  | "tts";

const SECTIONS: Array<{
  id: SectionId;
  labelKey: TranslationKey;
  descriptionKey: TranslationKey;
}> = [
  {
    id: "general",
    labelKey: "settings.nav.general",
    descriptionKey: "settings.nav.generalDescription",
  },
  {
    id: "model",
    labelKey: "settings.nav.model",
    descriptionKey: "settings.nav.modelDescription",
  },
  {
    id: "api",
    labelKey: "settings.nav.api",
    descriptionKey: "settings.nav.apiDescription",
  },
  {
    id: "vrm",
    labelKey: "settings.nav.vrm",
    descriptionKey: "settings.nav.vrmDescription",
  },
  {
    id: "backgrounds",
    labelKey: "settings.nav.backgrounds",
    descriptionKey: "settings.nav.backgroundsDescription",
  },
  {
    id: "characters",
    labelKey: "settings.nav.characters",
    descriptionKey: "settings.nav.charactersDescription",
  },
  {
    id: "persona",
    labelKey: "settings.nav.persona",
    descriptionKey: "settings.nav.personaDescription",
  },
  {
    id: "group",
    labelKey: "settings.nav.group",
    descriptionKey: "settings.nav.groupDescription",
  },
  {
    id: "memory",
    labelKey: "settings.nav.memory",
    descriptionKey: "settings.nav.memoryDescription",
  },
  {
    id: "speech",
    labelKey: "settings.nav.speech",
    descriptionKey: "settings.nav.speechDescription",
  },
  {
    id: "tts",
    labelKey: "settings.nav.tts",
    descriptionKey: "settings.nav.ttsDescription",
  },
];

const GROUP_1_IDS: SectionId[] = [
  "general",
  "model",
  "api",
  "speech",
  "tts",
  "memory",
  "group",
];
const GROUP_2_IDS: SectionId[] = ["characters", "vrm", "persona"];

const NOTIFICATION_STATUS_KEYS: Record<NotificationPermissionState, TranslationKey> = {
  granted: "settings.general.notifications.statusGranted",
  denied: "settings.general.notifications.statusDenied",
  prompt: "settings.general.notifications.statusPrompt",
  unsupported: "settings.general.notifications.statusUnsupported",
};

const MEMORY_SCOPE_ORDER: MemoryScope[] = ["user", "character", "relationship"];
const MEMORY_SCOPE_LABELS: Record<MemoryScope, TranslationKey> = {
  user: "settings.memory.scopeUser",
  character: "settings.memory.scopeCharacter",
  relationship: "settings.memory.scopeRelationship",
};
const MEMORY_KIND_LABELS: Record<MemoryKind, TranslationKey> = {
  fact: "settings.memory.kindFact",
  preference: "settings.memory.kindPreference",
  event: "settings.memory.kindEvent",
};

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <span className="settings-label">{children}</span>;
}

function Helper({
  children,
  tone = "muted",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "muted" | "warning" | "error" | "success";
  className?: string;
}) {
  return <p className={`settings-help is-${tone} ${className}`}>{children}</p>;
}

function Card({
  title,
  description,
  action,
  className = "",
  bodyClassName = "",
  children,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={`settings-card ${className}`}>
      {(title || action) && (
        <div className="settings-card-head">
          <div className="min-w-0">
            {title && <h3 className="settings-card-title">{title}</h3>}
            {description && <p className="settings-card-description">{description}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={`settings-card-body ${bodyClassName}`}>{children}</div>
    </section>
  );
}

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

function Button({
  variant = "secondary",
  className = "",
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return (
    <button type="button" {...props} className={`settings-button is-${variant} ${className}`}>
      {children}
    </button>
  );
}

function SwitchTrack({
  checked,
  small = false,
}: {
  checked: boolean;
  small?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`settings-switch${checked ? " is-on" : ""}${small ? " is-small" : ""}`}
    >
      <span className="settings-switch-knob" />
    </span>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="settings-toggle-row"
    >
      <span className="min-w-0 block">
        <span className="settings-toggle-label">{label}</span>
        <span className="settings-help is-muted">{description}</span>
      </span>
      <SwitchTrack checked={checked} />
    </button>
  );
}

function TtsBadgeChip({ badge }: { badge: TtsStatusBadge }) {
  const t = useT();
  return (
    <span className={`settings-chip is-${badge.tone}`}>
      {badge.labelKey ? t(badge.labelKey, badge.vars) : badge.label}
    </span>
  );
}

function TtsOptionBlock({
  title,
  badge,
  children,
}: {
  title: string;
  badge: TtsStatusBadge;
  children: React.ReactNode;
}) {
  return (
    <div className="settings-highlight">
      <div className="settings-card-inline-head">
        <FieldLabel>{title}</FieldLabel>
        <TtsBadgeChip badge={badge} />
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function TtsModelDropdown({
  models,
  selectedId,
  download,
  onSelect,
}: {
  models: TtsModelInfo[];
  selectedId: string | undefined;
  download: TtsDownloadProgress | null;
  onSelect: (id: TtsModelId) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const rows = TTS_MODEL_OPTIONS.map((option) => {
    const info = models.find((model) => model.id === option.id);
    return {
      option,
      installed: Boolean(info?.modelValid && info?.mmprojValid),
      partial: Boolean(info?.size && !(info.modelValid && info.mmprojValid)),
      active: selectedId === option.id,
      downloadPercent:
        download && !download.done && download.modelId === option.id
          ? download.percent
          : undefined,
    };
  });
  const current = rows.find((row) => row.active) ?? rows[0];

  return (
    <div className="settings-model-select" ref={rootRef}>
      <FieldLabel>{t("settings.tts.model.label")}</FieldLabel>
      <button
        type="button"
        className={`settings-model-select-trigger${open ? " is-open" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="settings-row-name">{current.option.label}</span>
        <span className="settings-chip">
          {current.option.languageTagKey
            ? t(current.option.languageTagKey)
            : current.option.languageTag}
        </span>
        <TtsBadgeChip badge={ttsDownloadBadge(current)} />
        <span className="settings-select-caret" aria-hidden="true" />
      </button>
      {open && (
        <div
          className="settings-model-select-menu"
          role="listbox"
          aria-label={t("settings.tts.model.listAria")}
        >
          {rows.map((row) => (
            <button
              key={row.option.id}
              type="button"
              role="option"
              aria-selected={row.active}
              className={`settings-model-select-option${row.active ? " is-selected" : ""}`}
              onClick={() => {
                onSelect(row.option.id);
                setOpen(false);
              }}
            >
              <span className="settings-model-select-main">
                <span className="settings-row-name">{row.option.label}</span>
                <span className="settings-chip">
                  {row.option.languageTagKey
                    ? t(row.option.languageTagKey)
                    : row.option.languageTag}
                </span>
              </span>
              <span className="settings-model-select-meta">
                {row.active && (
                  <span className="settings-chip is-info">
                    {t("settings.tts.model.selected")}
                  </span>
                )}
                <TtsBadgeChip badge={ttsDownloadBadge(row)} />
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Segmented<T extends string>({
  values,
  value,
  onChange,
  labels,
  disabled = false,
}: {
  values: T[];
  value: T;
  onChange: (next: T) => void;
  labels?: Partial<Record<T, string>>;
  disabled?: boolean;
}) {
  return (
    <div
      className={`settings-segmented${disabled ? " is-disabled" : ""}`}
      role="group"
    >
      {values.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={value === item}
          disabled={disabled}
          onClick={() => onChange(item)}
          className={`settings-segment${value === item ? " is-active" : ""}`}
        >
          {labels?.[item] ?? item}
        </button>
      ))}
    </div>
  );
}

type NoticeTone = "neutral" | "warning" | "error" | "success";

function Notice({
  tone = "neutral",
  children,
}: {
  tone?: NoticeTone;
  children: React.ReactNode;
}) {
  return <div className={`settings-notice is-${tone}`}>{children}</div>;
}

function StatusChip({
  tone = "neutral",
  children,
}: {
  tone?: NoticeTone;
  children: React.ReactNode;
}) {
  return <span className={`settings-chip is-${tone}`}>{children}</span>;
}

function AddBadgeIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.25" />
      <path
        d="M12 8L12 16"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M16 12L8 12"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckRingIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8" fill="currentColor" fillOpacity="0.25" />
      <path
        d="M9.5 12L11.3939 13.8939C11.4525 13.9525 11.5475 13.9525 11.6061 13.8939L15.5 10"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CameraIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M2 9C2 7.89543 2.89543 7 4 7H6.27924C6.70967 7 7.09181 6.72457 7.22792 6.31623L7.77208 4.68377C7.90819 4.27543 8.29033 4 8.72076 4H15.2792C15.7097 4 16.0918 4.27543 16.2279 4.68377L16.7721 6.31623C16.9082 6.72457 17.2903 7 17.7208 7H20C21.1046 7 22 7.89543 22 9V18C22 19.1046 21.1046 20 20 20H4C2.89543 20 2 19.1046 2 18V9Z"
        fill="currentColor"
        fillOpacity="0.25"
      />
      <path
        d="M13.5 5.5H10.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="13" r="4" fill="currentColor" />
    </svg>
  );
}

function CloseRoundIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" fill="currentColor" fillOpacity="0.25" />
      <path
        d="M16 8L8 16"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 8L16 16"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ChatIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M4 12C4 7.58172 7.58172 4 12 4C16.4183 4 20 7.58172 20 12V18.6667C20 18.9767 20 19.1317 19.9659 19.2588C19.8735 19.6039 19.6039 19.8735 19.2588 19.9659C19.1317 20 18.9767 20 18.6667 20H12C7.58172 20 4 16.4183 4 12Z"
        fill="currentColor"
        fillOpacity="0.25"
      />
      <path
        d="M8.5 10.5L15.5 10.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.5 13.5L13.5 13.5"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TrashIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M10 15L10 12"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M14 15L14 12"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <path
        d="M3 7H21C20.0681 7 19.6022 7 19.2346 7.15224C18.7446 7.35523 18.3552 7.74458 18.1522 8.23463C18 8.60218 18 9.06812 18 10V16C18 17.8856 18 18.8284 17.4142 19.4142C16.8284 20 15.8856 20 14 20H10C8.11438 20 7.17157 20 6.58579 19.4142C6 18.8284 6 17.8856 6 16V10C6 9.06812 6 8.60218 5.84776 8.23463C5.64477 7.74458 5.25542 7.35523 4.76537 7.15224C4.39782 7 3.93188 7 3 7Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10.0681 3.37059C10.1821 3.26427 10.4332 3.17033 10.7825 3.10332C11.1318 3.03632 11.5597 3 12 3C12.4403 3 12.8682 3.03632 13.2175 3.10332C13.5668 3.17033 13.8179 3.26427 13.9319 3.37059"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function EditIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M13.5858 7.41421L6.39171 14.6083C6.19706 14.8029 6.09974 14.9003 6.03276 15.0186C5.96579 15.1368 5.93241 15.2704 5.86564 15.5374L5.20211 18.1915C5.11186 18.5526 5.06673 18.7331 5.16682 18.8332C5.2669 18.9333 5.44742 18.8881 5.80844 18.7979L8.46257 18.1344C8.72963 18.0676 8.86316 18.0342 8.98145 17.9672C9.09974 17.9003 9.19706 17.8029 9.39171 17.6083L16.5858 10.4142C17.2525 9.74755 17.5858 9.41421 17.5858 9C17.5858 8.58579 17.2525 8.25245 16.5858 7.58579L16.4142 7.41421C15.7475 6.74755 15.4142 6.41421 15 6.41421C14.5858 6.41421 14.2525 6.74755 13.5858 7.41421Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 7.5L16.5 11.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.35"
      />
    </svg>
  );
}

function UploadIcon({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M6 13H12H18C19.6569 13 21 11.6569 21 10C21 8.34315 19.6569 7 18 7C17.7205 7 17.5807 7 17.483 6.98034C17.185 6.92036 17.0435 6.82876 16.8667 6.58143C16.8088 6.50036 16.7272 6.31851 16.5639 5.95481C15.7822 4.21307 14.0328 3 12 3C9.96722 3 8.21776 4.21308 7.43606 5.95481C7.27282 6.31851 7.19121 6.50036 7.13328 6.58143C6.95652 6.82876 6.81502 6.92036 6.51699 6.98034C6.41931 7 6.27954 7 6 7C4.34315 7 3 8.34315 3 10C3 11.6569 4.34315 13 6 13Z"
        fill="currentColor"
        fillOpacity="0.25"
        fillRule="evenodd"
        clipRule="evenodd"
      />
      <path
        d="M14.5 11.5L12 9L9.5 11.5M12 9L12 19"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SettingsNavIcon({
  id,
  className = "",
}: {
  id: SectionId;
  className?: string;
}) {
  const common = {
    className,
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
  } as const;

  switch (id) {
    case "general":
      return (
        <svg {...common}>
          <path
            d="M14.1361 3.36144C14.0928 2.92777 14.0711 2.71093 13.9838 2.54161C13.8728 2.32656 13.6877 2.15902 13.4627 2.07005C13.2855 2 13.0676 2 12.6318 2H11.3681C10.9324 2 10.7145 2 10.5374 2.07001C10.3123 2.15898 10.1271 2.32658 10.0162 2.5417C9.9289 2.71098 9.90722 2.92776 9.86387 3.36131C9.78181 4.18195 9.74077 4.59227 9.56907 4.81742C9.35113 5.10319 8.99661 5.25003 8.64044 5.20207C8.35982 5.16427 8.04061 4.9031 7.4022 4.38076C7.06481 4.10472 6.89612 3.9667 6.71463 3.90872C6.48414 3.8351 6.23478 3.84753 6.01277 3.94373C5.83795 4.01947 5.68385 4.17357 5.37565 4.48177L4.48233 5.37509C4.17403 5.68339 4.01988 5.83754 3.94413 6.01243C3.848 6.23438 3.83557 6.48364 3.90914 6.71405C3.96711 6.89561 4.10516 7.06435 4.38128 7.40182C4.90385 8.04052 5.16514 8.35987 5.20287 8.64066C5.2507 8.99664 5.10395 9.35092 4.81842 9.56881C4.59319 9.74068 4.18264 9.78173 3.36155 9.86384C2.92777 9.90722 2.71088 9.92891 2.54152 10.0163C2.32654 10.1272 2.15905 10.3123 2.07008 10.5372C2 10.7144 2 10.9324 2 11.3683V12.6318C2 13.0676 2 13.2855 2.07005 13.4627C2.15902 13.6877 2.32656 13.8728 2.54161 13.9838C2.71093 14.0711 2.92776 14.0928 3.36143 14.1361C4.1823 14.2182 4.59273 14.2593 4.81792 14.4311C5.10357 14.649 5.25037 15.0034 5.20247 15.3594C5.16471 15.6402 4.90351 15.9594 4.3811 16.5979C4.10511 16.9352 3.96711 17.1039 3.90913 17.2854C3.8355 17.5159 3.84794 17.7652 3.94414 17.9873C4.01988 18.1621 4.17398 18.3162 4.48217 18.6243L5.37561 19.5178C5.6838 19.826 5.8379 19.9801 6.01272 20.0558C6.23474 20.152 6.4841 20.1645 6.71458 20.0908C6.89607 20.0329 7.06474 19.8949 7.40208 19.6189C8.04059 19.0964 8.35985 18.8352 8.64057 18.7975C8.99663 18.7496 9.35101 18.8964 9.56892 19.182C9.74072 19.4072 9.78176 19.8176 9.86385 20.6385C9.90722 21.0722 9.92891 21.2891 10.0162 21.4584C10.1272 21.6734 10.3123 21.841 10.5373 21.9299C10.7145 22 10.9324 22 11.3682 22H12.6316C13.0676 22 13.2856 22 13.4628 21.9299C13.6877 21.8409 13.8728 21.6735 13.9837 21.4585C14.0711 21.2891 14.0928 21.0722 14.1362 20.6383C14.2183 19.8173 14.2593 19.4068 14.4311 19.1816C14.649 18.896 15.0034 18.7492 15.3595 18.7971C15.6402 18.8348 15.9594 19.096 16.5979 19.6184C16.9352 19.8944 17.1039 20.0324 17.2854 20.0904C17.5159 20.164 17.7652 20.1516 17.9873 20.0554C18.1621 19.9796 18.3162 19.8255 18.6243 19.5174L19.5179 18.6238C19.826 18.3157 19.98 18.1617 20.0558 17.9869C20.152 17.7648 20.1645 17.5154 20.0908 17.2848C20.0328 17.1034 19.8949 16.9348 19.619 16.5976C19.0968 15.9593 18.8357 15.6402 18.7979 15.3596C18.7499 15.0034 18.8967 14.6489 19.1825 14.4309C19.4077 14.2592 19.818 14.2182 20.6386 14.1361C21.0722 14.0928 21.289 14.0711 21.4583 13.9838C21.6734 13.8729 21.841 13.6877 21.93 13.4626C22 13.2855 22 13.0676 22 12.6319V11.3682C22 10.9324 22 10.7145 21.9299 10.5373C21.841 10.3123 21.6734 10.1272 21.4584 10.0162C21.2891 9.92891 21.0722 9.90722 20.6385 9.86385C19.8176 9.78176 19.4072 9.74072 19.182 9.56893C18.8964 9.35102 18.7496 8.99662 18.7975 8.64056C18.8352 8.35984 19.0964 8.0406 19.6188 7.4021C19.8948 7.06478 20.0328 6.89612 20.0908 6.71464C20.1644 6.48415 20.152 6.23478 20.0558 6.01275C19.98 5.83794 19.8259 5.68385 19.5178 5.37567L18.6243 4.4822C18.3161 4.17402 18.162 4.01994 17.9872 3.94419C17.7652 3.84798 17.5158 3.83555 17.2853 3.90918C17.1038 3.96716 16.9352 4.10515 16.5979 4.38113C15.9594 4.90352 15.6402 5.16472 15.3595 5.20248C15.0034 5.25038 14.649 5.10358 14.4311 4.81793C14.2593 4.59274 14.2182 4.1823 14.1361 3.36144Z"
            fill="currentColor"
            fillOpacity="0.25"
          />
          <circle cx="12" cy="12" r="3" fill="currentColor" />
        </svg>
      );
    case "model":
      return (
        <svg {...common}>
          <path
            d="M11 17H13C14.8856 17 15.8284 17 16.4142 16.4142C17 15.8284 17 14.8856 17 13V11C17 9.11438 17 8.17157 16.4142 7.58579C15.8284 7 14.8856 7 13 7H11C9.11438 7 8.17157 7 7.58579 7.58579C7 8.17157 7 9.11438 7 11V13C7 14.8856 7 15.8284 7.58579 16.4142C8.17157 17 9.11438 17 11 17Z"
            fill="currentColor"
            fillOpacity="0.25"
            stroke="currentColor"
          />
          <path
            d="M10 12C10 11.0572 10 10.5858 10.2929 10.2929C10.5858 10 11.0572 10 12 10C12.9428 10 13.4142 10 13.7071 10.2929C14 10.5858 14 11.0572 14 12C14 12.9428 14 13.4142 13.7071 13.7071C13.4142 14 12.9428 14 12 14C11.0572 14 10.5858 14 10.2929 13.7071C10 13.4142 10 12.9428 10 12Z"
            fill="currentColor"
          />
          <path d="M10 7V4" stroke="currentColor" strokeLinecap="round" />
          <path d="M14 7V4" stroke="currentColor" strokeLinecap="round" />
          <path d="M17 10L20 10" stroke="currentColor" strokeLinecap="round" />
          <path d="M17 14L20 14" stroke="currentColor" strokeLinecap="round" />
          <path d="M10 20V17" stroke="currentColor" strokeLinecap="round" />
          <path d="M14 20V17" stroke="currentColor" strokeLinecap="round" />
          <path d="M4 10L7 10" stroke="currentColor" strokeLinecap="round" />
          <path d="M4 14L7 14" stroke="currentColor" strokeLinecap="round" />
        </svg>
      );
    case "api":
      return (
        <svg {...common}>
          <path
            d="M9 19.9909C9 19.9856 8.99549 19.9814 8.9902 19.9818C8.82838 19.9939 8.66491 20 8.5 20C4.91015 20 2 17.0899 2 13.5C2 9.91015 4.91015 7 8.5 7C11.1608 7 13.4482 8.59879 14.4539 10.8881C14.7306 11.518 15.312 12 16 12C18.2091 12 20 13.7909 20 16C20 18.2091 18.2091 20 16 20H9.00911C9.00408 20 9 19.9959 9 19.9909Z"
            fill="currentColor"
            fillOpacity="0.25"
            fillRule="evenodd"
            clipRule="evenodd"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path
            d="M18.312 12.7787C18.9921 12.5426 19.5958 12.1273 20.0595 11.5768C20.5232 11.0262 20.8297 10.3606 20.9468 9.65037C21.0638 8.9401 20.987 8.21141 20.7245 7.54115C20.4619 6.87088 20.0234 6.28389 19.4551 5.84207C18.8868 5.40024 18.2098 5.11997 17.4955 5.0308C16.7812 4.94164 16.056 5.04689 15.3966 5.33544C14.7371 5.624 14.1677 6.08518 13.7484 6.67034C13.3292 7.25549 13.0756 7.94294 13.0145 8.66019"
            stroke="currentColor"
            strokeWidth="1.2"
          />
        </svg>
      );
    case "speech":
      return (
        <svg {...common}>
          <path
            d="M9 11V9.27922C9 7.70946 9 6.92459 9.45332 6.37163C9.90663 5.81867 10.6763 5.66475 12.2155 5.35689L14.2155 4.95689C16.4291 4.51417 17.536 4.29281 18.268 4.89292C19 5.49304 19 6.62176 19 8.87922V9V14V15.9505C19 16.3385 19 16.5325 18.9706 16.7021C18.8506 17.394 18.3765 17.9724 17.7215 18.2257C17.561 18.2878 17.3708 18.3258 16.9903 18.4019L16.6942 18.4612C16.4199 18.516 16.2827 18.5435 16.1714 18.553C15.0909 18.646 14.1332 17.8609 14.0124 16.7831C14 16.6721 14 16.5322 14 16.2525C14 16.018 14 15.9008 14.0098 15.802C14.1041 14.854 14.854 14.1041 15.802 14.0098C15.9008 14 16.018 14 16.2525 14H19V9L9 11V16V17.9505C9 18.3385 9 18.5325 8.9706 18.7021C8.85063 19.394 8.3765 19.9724 7.7215 20.2257C7.56099 20.2878 7.37076 20.3258 6.99029 20.4019L6.69419 20.4612C6.41982 20.516 6.28267 20.5435 6.17139 20.553C5.0909 20.646 4.13321 19.8609 4.01244 18.7831C4 18.6721 4 18.5322 4 18.2525C4 18.018 4 17.9008 4.00982 17.802C4.10411 16.854 4.85403 16.1041 5.80205 16.0098C5.90078 16 6.018 16 6.25245 16H9V11Z"
            fill="currentColor"
            fillOpacity="0.25"
          />
          <path
            d="M9 11V9.27922C9 7.70946 9 6.92459 9.45332 6.37163C9.90663 5.81867 10.6763 5.66475 12.2155 5.35689L14.2155 4.95689C16.4291 4.51417 17.536 4.29281 18.268 4.89292C19 5.49304 19 6.62176 19 8.87922V9M9 11V16M9 11L19 9M9 16V17.9505C9 18.3385 9 18.5325 8.9706 18.7021C8.85063 19.394 8.3765 19.9724 7.7215 20.2257C7.56099 20.2878 7.37076 20.3258 6.99029 20.4019L6.69419 20.4612C6.41982 20.516 6.28267 20.5435 6.17139 20.553C5.0909 20.646 4.13321 19.8609 4.01244 18.7831C4 18.6721 4 18.5322 4 18.2525C4 18.018 4 17.9008 4.00982 17.802C4.10411 16.854 4.85403 16.1041 5.80205 16.0098C5.90078 16 6.018 16 6.25245 16H9ZM19 14V15.9505C19 16.3385 19 16.5325 18.9706 16.7021C18.8506 17.394 18.3765 17.9724 17.7215 18.2257C17.561 18.2878 17.3708 18.3258 16.9903 18.4019L16.6942 18.4612C16.4199 18.516 16.2827 18.5435 16.1714 18.553C15.0909 18.646 14.1332 17.8609 14.0124 16.7831C14 16.6721 14 16.5322 14 16.2525C14 16.018 14 15.9008 14.0098 15.802C14.1041 14.854 14.854 14.1041 15.802 14.0098C15.9008 14 16.018 14 16.2525 14H19ZM19 14V9"
            stroke="currentColor"
          />
        </svg>
      );
    case "tts":
      return (
        <svg {...common}>
          <path
            d="M13 14H8.81763C7.20089 14 5.83017 15.1888 5.60153 16.7893C5.29858 18.9099 7.09499 20.7381 9.22059 20.4724L9.77821 20.4027C11.6188 20.1727 13 18.608 13 16.7531V7.38851C13 5.77017 13 4.961 13.474 4.4015C13.9479 3.84201 14.7461 3.70899 16.3424 3.44293L18.6991 3.05015C18.8349 3.02751 18.9028 3.01619 18.9395 3.05588C18.9761 3.09557 18.9594 3.16236 18.926 3.29593L18.0307 6.87721C18.0158 6.93689 18.0083 6.96672 17.9873 6.98673C17.9664 7.00673 17.9362 7.01276 17.8759 7.02482L13 8"
            fill="currentColor"
            fillOpacity="0.25"
            stroke="currentColor"
          />
        </svg>
      );
    case "memory":
      return (
        <svg {...common}>
          <path
            d="M5 8C9.18741 10.991 14.8126 10.991 19 8V18C14.6624 20.4786 9.33755 20.4786 5 18V8Z"
            fill="currentColor"
            fillOpacity="0.25"
          />
          <ellipse cx="12" cy="7" rx="7" ry="3" stroke="currentColor" strokeWidth="1.2" />
          <path
            d="M5 13C5 13 5 15.3431 5 17C5 18.6569 8.13401 20 12 20C15.866 20 19 18.6569 19 17C19 16.173 19 13 19 13"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="square"
          />
          <path
            d="M5 7C5 7 5 10.3431 5 12C5 13.6569 8.13401 15 12 15C15.866 15 19 13.6569 19 12C19 11.173 19 7 19 7"
            stroke="currentColor"
            strokeWidth="1.2"
          />
        </svg>
      );
    case "group":
      return (
        <svg {...common}>
          <path
            d="M20 12C20 9.19974 20 7.79961 19.455 6.73005C18.9757 5.78924 18.2108 5.02433 17.27 4.54497C16.2004 4 14.8003 4 12 4C9.19974 4 7.79961 4 6.73005 4.54497C5.78924 5.02433 5.02433 5.78924 4.54497 6.73005C4 7.79961 4 9.19974 4 12V18C4 18.9428 4 19.4142 4.29289 19.7071C4.58579 20 5.05719 20 6 20H12C14.8003 20 16.2004 20 17.27 19.455C18.2108 18.9757 18.9757 18.2108 19.455 17.27C20 16.2004 20 14.8003 20 12Z"
            fill="currentColor"
            fillOpacity="0.25"
          />
          <path d="M8.5 10.5L15.5 10.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.5 13.5L13.5 13.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "characters":
      return (
        <svg {...common}>
          <path
            d="M11.0126 16.5002C11.1557 13.6757 12.5251 11 15.5 11C18.4749 11 19.8443 13.6757 19.9874 16.5002C20.0014 16.7759 19.7761 17 19.5 17H11.5C11.2239 17 10.9986 16.7759 11.0126 16.5002Z"
            fill="currentColor"
            fillOpacity="0.25"
          />
          <path
            d="M4.0126 16.5002C4.15567 13.6757 5.52513 11 8.5 11C11.4749 11 12.8443 13.6757 12.9874 16.5002C13.0014 16.7759 12.7761 17 12.5 17H4.5C4.22386 17 3.99863 16.7759 4.0126 16.5002Z"
            fill="currentColor"
            fillOpacity="0.25"
          />
          <circle cx="15.5" cy="7.5" r="2.5" fill="currentColor" fillOpacity="0.25" />
          <circle cx="8.5" cy="7.5" r="2.5" fill="currentColor" fillOpacity="0.25" />
          <path
            d="M7.01399 17.5002C7.17295 14.6757 8.69457 12 12 12C15.3054 12 16.827 14.6757 16.986 17.5002C17.0015 17.7759 16.7761 18 16.5 18H7.5C7.22386 18 6.99848 17.7759 7.01399 17.5002Z"
            fill="currentColor"
          />
          <circle cx="12" cy="8" r="3" fill="currentColor" />
        </svg>
      );
    case "vrm":
      return (
        <svg {...common}>
          <path d="M12 13V21L5 16V8L12 3L19 8L12 13Z" fill="currentColor" fillOpacity="0.25" />
          <path
            d="M12 21V13M19 8L13.1625 3.83034C12.6011 3.42938 12.3205 3.2289 12 3.2289C11.6795 3.2289 11.3989 3.42938 10.8375 3.83034L5 8V14.9708C5 15.4753 5 15.7276 5.11083 15.943C5.22166 16.1583 5.42695 16.305 5.83752 16.5982L12 21L18.1625 16.5982C18.5731 16.305 18.7783 16.1583 18.8892 15.943C19 15.7276 19 15.4753 19 14.9708V8ZM12 13L5 8M12 13L19 8"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "persona":
      return (
        <svg {...common}>
          <circle
            cx="12"
            cy="8"
            r="3.5"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <path
            d="M5.5 19.5H18.5C19.0523 19.5 19.5052 19.0507 19.4462 18.5015C19.3868 17.9489 19.282 17.4287 19.1509 16.9479C18.5112 14.6034 16.0853 13.5 13.655 13.5H10.345C7.91473 13.5 5.48883 14.6034 4.84913 16.9479C4.71796 17.4287 4.6132 17.9489 4.55382 18.5015C4.49482 19.0507 4.94772 19.5 5.5 19.5Z"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.4"
          />
        </svg>
      );
    default:
      return null;
  }
}

const DIALOG_FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

function useDialogFocus(
  active: boolean,
  onCancel: () => void,
): React.RefObject<HTMLDivElement | null> {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef(onCancel);
  cancelRef.current = onCancel;

  useEffect(() => {
    if (!active) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(DIALOG_FOCUSABLE) ?? [],
      ).filter((node) => node.offsetParent !== null || node === document.activeElement);

    focusables()[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        cancelRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;
      if (!dialogRef.current?.contains(current)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && current === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      previous?.focus();
    };
  }, [active]);

  return dialogRef;
}

export default function Settings() {
  const t = useT();
  const uiLanguage = useUiLanguage();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [customModels, setCustomModels] = useState<string[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});
  const [previewProgress, setPreviewProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [modelNotice, setModelNotice] = useState("");
  const [modelAdvanced, setModelAdvanced] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [downloadFamily, setDownloadFamily] = useState("all");
  const [downloadSizeMax, setDownloadSizeMax] = useState(30);
  const [downloadUncensoredOnly, setDownloadUncensoredOnly] = useState(false);
  const [selectedDownloadModel, setSelectedDownloadModel] = useState<string | null>(null);
  const [selectedDownloadQuant, setSelectedDownloadQuant] = useState<string | null>(null);
  const [modelDownload, setModelDownload] = useState<ModelDownloadProgress | null>(null);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const [renamingModel, setRenamingModel] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [backgrounds, setBackgrounds] = useState<BackgroundInfo[]>([]);
  const [backgroundUrls, setBackgroundUrls] = useState<Record<string, string>>({});
  const [backgroundNotice, setBackgroundNotice] = useState("");
  const [renamingBackground, setRenamingBackground] = useState<string | null>(null);
  const [backgroundRenameDraft, setBackgroundRenameDraft] = useState("");
  const [charBackgrounds, setCharBackgrounds] = useState<
    Record<string, CharacterBackgrounds>
  >({});
  const [backgroundCropSource, setBackgroundCropSource] = useState<string | null>(null);
  const [backgroundCropSize, setBackgroundCropSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [backgroundCropZoom, setBackgroundCropZoom] = useState(1);
  const [backgroundCropPos, setBackgroundCropPos] = useState({ x: 0, y: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [section, setSection] = useState<SectionId>("general");
  const [ggufExists, setGgufExists] = useState<boolean | null>(null);
  const [catalogFamilies, setCatalogFamilies] = useState<RecommendedModelFamily[]>([]);
  const [_catalogLoading, setCatalogLoading] = useState(true);
  void _catalogLoading;
  const [_catalogError, setCatalogError] = useState("");
  void _catalogError;
  const [platformCaps, setPlatformCaps] = useState<PlatformCapabilities | null>(null);
  const [avatarError, setAvatarError] = useState("");
  const [dataDirError, setDataDirError] = useState("");
  const [chatNotice, setChatNotice] = useState("");
  const [groupChats, setGroupChats] = useState<GroupChatInfo[]>([]);
  const [groupNotice, setGroupNotice] = useState("");
  const [memoryCharacterId, setMemoryCharacterId] = useState<string | null>(null);
  const [memoryItems, setMemoryItems] = useState<MemoryItem[]>([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState(false);
  const [memoryNotice, setMemoryNotice] = useState("");
  const [avatarCropSource, setAvatarCropSource] = useState<string | null>(null);
  const [avatarCropSize, setAvatarCropSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [avatarCropZoom, setAvatarCropZoom] = useState(1);
  const [avatarCropPos, setAvatarCropPos] = useState({ x: 0, y: 0 });
  const [speechTestState, setSpeechTestState] = useState<
    "idle" | "listening" | "done" | "error"
  >("idle");
  const [speechTestText, setSpeechTestText] = useState("");
  const [speechTestError, setSpeechTestError] = useState("");
  const [speechRuntime, setSpeechRuntime] = useState<SpeechRuntimeInfo | null>(null);
  const [speechModel, setSpeechModel] = useState<SpeechModelInfo | null>(null);
  const [speechDownload, setSpeechDownload] = useState<SpeechDownloadProgress | null>(null);
  const [speechNotice, setSpeechNotice] = useState("");
  const [ttsModels, setTtsModels] = useState<TtsModelInfo[]>([]);
  const [ttsRunner, setTtsRunner] = useState<TtsRunnerInfo | null>(null);
  const [ttsDownload, setTtsDownload] = useState<TtsDownloadProgress | null>(null);
  const [ttsVoices, setTtsVoices] = useState<string[]>([]);
  const [ttsVoicesLoading, setTtsVoicesLoading] = useState(false);
  const [ttsState, setTtsState] = useState<ModelStatus>({ status: "idle", message: "" });
  const [ttsBusy, setTtsBusy] = useState(false);
  const [ttsNotice, setTtsNotice] = useState("");
  const [ttsReferenceNotice, setTtsReferenceNotice] = useState("");
  const [ttsTestText, setTtsTestText] = useState("Hello! This is a voice test.");
  const [ttsTesting, setTtsTesting] = useState(false);
  const [apiModels, setApiModels] = useState<string[]>([]);
  const [apiNotice, setApiNotice] = useState("");
  const [apiBusy, setApiBusy] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [appVersion, setAppVersion] = useState("");
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateNotice, setUpdateNotice] = useState("");
  const [notificationState, setNotificationState] =
    useState<NotificationPermissionState | null>(null);
  const [notificationNotice, setNotificationNotice] = useState<{
    text: string;
    tone: NoticeTone;
  } | null>(null);
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [sttState, setSttState] = useState<ModelStatus>({ status: "idle", message: "" });
  const [systemAudioState, setSystemAudioState] = useState<SystemAudioStatus | null>(null);
  const systemAudioChunksRef = useRef(0);
  const systemAudioChunkAtRef = useRef(Date.now());
  const [sttBusy, setSttBusy] = useState(false);
  const vrmFileInputRef = useRef<HTMLInputElement>(null);
  const previewRequestedRef = useRef<Set<string>>(new Set());
  const previewFailedRef = useRef<Set<string>>(new Set());
  const previewUrlsRef = useRef<Record<string, string>>({});
  const backgroundFileInputRef = useRef<HTMLInputElement>(null);
  const backgroundUrlsRef = useRef<Record<string, string>>({});
  const backgroundPreviewRequestedRef = useRef<Set<string>>(new Set());
  const backgroundCropDragRef = useRef<{ x: number; y: number } | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);
  const avatarDragRef = useRef<{ x: number; y: number } | null>(null);
  const backgroundCropDialogRef = useDialogFocus(Boolean(backgroundCropSource), () => {
    setBackgroundCropSource(null);
  });
  const avatarCropDialogRef = useDialogFocus(Boolean(avatarCropSource), () => {
    setAvatarCropSource(null);
    setAvatarError("");
  });
  const renameModelDialogRef = useDialogFocus(Boolean(renamingModel), () => {
    setRenamingModel(null);
  });
  const speechTestRef = useRef<Recognition | null>(null);
  const speechTestTextRef = useRef("");
  const speechTestRunRef = useRef(0);
  const ttsTestRunRef = useRef(0);
  const localTestRecorderRef = useRef<LocalMicRecorder | null>(null);
  const personaPreviewName = settings.persona?.name?.trim() || "User";

  useEffect(() => {
    if (section !== "group") return;
    void listGroupChats()
      .then(setGroupChats)
      .catch(() => setGroupChats([]));
  }, [section]);

  useEffect(() => {
    if (section !== "memory") return;
    setMemoryCharacterId((current) => {
      if (current && characters.some((character) => character.id === current)) {
        return current;
      }
      if (characters.some((character) => character.id === settings.activeCharacterId)) {
        return settings.activeCharacterId;
      }
      return characters[0]?.id ?? null;
    });
  }, [section, characters, settings.activeCharacterId]);

  useEffect(() => {
    if (section !== "memory" || !memoryCharacterId) {
      setMemoryItems([]);
      return;
    }
    let active = true;
    setMemoryLoading(true);
    setMemoryError(false);
    setMemoryNotice("");
    void readMemories(memoryCharacterId)
      .then((items) => {
        if (active) setMemoryItems(items);
      })
      .catch(() => {
        if (active) {
          setMemoryItems([]);
          setMemoryError(true);
        }
      })
      .finally(() => {
        if (active) setMemoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [section, memoryCharacterId]);

  useEffect(() => {
    let active = true;
    void currentAppVersion()
      .then((version) => {
        if (active) setAppVersion(version);
      })
      .catch(() => undefined);
    const unsubscribe = subscribeToUpdates(setUpdateInfo);
    void startUpdateWatcher();
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const refreshSpeechState = async (quant: SpeechQuant) => {
    const [runtime, model, status] = await Promise.all([
      speechRuntimeInfo().catch(() => null),
      speechModelInfo(quant).catch(() => null),
      sttStatus().catch(() => null),
    ]);
    if (runtime) setSpeechRuntime(runtime);
    if (model) setSpeechModel(model);
    if (status) setSttState(status);
  };

  const refreshTtsState = async () => {
    const [models, runner, status] = await Promise.all([
      ttsModelsInfo().catch(() => null),
      ttsRunnerInfo().catch(() => null),
      ttsStatus().catch(() => null),
    ]);
    if (models) setTtsModels(models);
    if (runner) setTtsRunner(runner);
    if (status) setTtsState(status);
  };

  useEffect(() => {
    const option = ttsModelOption(settings.tts.modelId);
    if (!ttsSupportsVoice(option)) {
      setTtsVoices([]);
      setTtsVoicesLoading(false);
      return;
    }
    let cancelled = false;
    setTtsVoices([]);
    setTtsVoicesLoading(true);
    void fetchTtsVoices(settings.tts.port || 8083)
      .then((voices) => {
        if (!cancelled) setTtsVoices(voices);
      })
      .finally(() => {
        if (!cancelled) setTtsVoicesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [settings.tts.modelId, settings.tts.port, ttsState.status]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;
    void listen<ModelMode>("model-mode-changed", (event) => {
      if (!active) return;
      setSettings((current) =>
        current.modelMode === event.payload
          ? current
          : { ...current, modelMode: event.payload },
      );
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    void readSettings()
      .then((value) => {
        setSettings(value);
        applyTheme(isTheme(value.theme) ? value.theme : "dark");
      })
      .catch(() => {});
    void readCharacters()
      .then(async (list) => {
        setCharacters(list);
        setSelectedId((current) => current ?? list[0]?.id ?? null);
        const entries = await Promise.all(
          list.map(async (character) => {
            const state = normalizeCharacterBackgrounds(
              await readCharacterBackgrounds(character.id).catch(() =>
                emptyCharacterBackgrounds(),
              ),
            );
            return [character.id, state] as const;
          }),
        );
        setCharBackgrounds(Object.fromEntries(entries));
      })
      .catch(() => {});
    void listVrmModels()
      .then(setCustomModels)
      .catch(() => {});
    void listBackgrounds()
      .then(setBackgrounds)
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;
    void listenThemeChanges((theme) => {
      if (active) setSettings((current) => ({ ...current, theme }));
    }).then((fn) => {
      if (active) unlisten = fn;
      else fn();
    });
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const setPreviewUrl = (modelId: string, url: string) => {
    const old = previewUrlsRef.current[modelId];
    if (old && old !== url) URL.revokeObjectURL(old);
    previewUrlsRef.current = { ...previewUrlsRef.current, [modelId]: url };
    setPreviews((current) => ({ ...current, [modelId]: url }));
  };

  const loadCachedPreview = async (modelId: string): Promise<boolean> => {
    if (previewUrlsRef.current[modelId]) return true;
    try {
      const bytes = await readVrmPreview(modelId);
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }),
      );
      setPreviewUrl(modelId, url);
      return true;
    } catch {
      return false;
    }
  };

  const persistPreview = async (modelId: string, buffer: ArrayBuffer) => {
    const dataUrl = await renderVrmPreview(buffer);
    const bytes = await dataUrlBytes(dataUrl);
    await saveVrmPreview(modelId, bytes);
    const url = URL.createObjectURL(
      new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }),
    );
    setPreviewUrl(modelId, url);
  };

  const readPreviewSource = async (modelId: string): Promise<ArrayBuffer> => {
    if (!IS_PRERELEASE && modelId === DEFAULT_MODEL_ID) {
      const response = await fetch("/vrm/model.vrm");
      if (!response.ok) {
        throw new Error(t("settings.model.local.baseReadFailed"));
      }
      return response.arrayBuffer();
    }
    return base64ToArrayBuffer(await readVrmModelBase64(modelId));
  };

  const regeneratePreview = async (modelId: string) => {
    if (previewRequestedRef.current.has(modelId)) return;
    previewRequestedRef.current.add(modelId);
    previewFailedRef.current.delete(modelId);
    setPreviewErrors((current) => {
      const next = { ...current };
      delete next[modelId];
      return next;
    });
    try {
      await persistPreview(modelId, await readPreviewSource(modelId));
    } catch (error) {
      previewFailedRef.current.add(modelId);
      setPreviewErrors((current) => ({
        ...current,
        [modelId]:
          error instanceof VrmPreviewError
            ? t("settings.vrm.error.invalidFile")
            : error instanceof Error
              ? error.message
              : String(error),
      }));
    } finally {
      previewRequestedRef.current.delete(modelId);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const modelId of Array.from(new Set([DEFAULT_MODEL_ID, ...customModels]))) {
        if (cancelled) break;
        if (previewUrlsRef.current[modelId]) continue;
        await loadCachedPreview(modelId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [customModels]);

  useEffect(
    () => () => {
      for (const url of Object.values(previewUrlsRef.current)) URL.revokeObjectURL(url);
    },
    [],
  );

  useEffect(() => {
    if (section !== "vrm" && section !== "characters") return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        const missing = Array.from(new Set([DEFAULT_MODEL_ID, ...customModels])).filter(
          (id) =>
            !previewUrlsRef.current[id] &&
            !previewRequestedRef.current.has(id) &&
            !previewFailedRef.current.has(id),
        );
        if (missing.length === 0) return;
        setPreviewProgress({ done: 0, total: missing.length });
        for (const [index, modelId] of missing.entries()) {
          if (cancelled) break;
          await regeneratePreview(modelId);
          if (!cancelled) {
            setPreviewProgress({ done: index + 1, total: missing.length });
          }
        }
        if (!cancelled) setPreviewProgress(null);
      })();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [section, customModels]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const urls = { ...backgroundUrlsRef.current };
      for (const item of backgrounds) {
        if (cancelled || urls[item.id]) continue;
        try {
          const bytes = await readBackground(item.fileName);
          if (cancelled) break;
          urls[item.id] = URL.createObjectURL(
            new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }),
          );
          backgroundUrlsRef.current = urls;
          setBackgroundUrls({ ...urls });
        } catch {
          // фон может быть временно недоступен
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [backgrounds]);

  useEffect(
    () => () => {
      for (const url of Object.values(backgroundUrlsRef.current)) URL.revokeObjectURL(url);
    },
    [],
  );

  useEffect(() => {
    if (!backgroundCropSource) {
      setBackgroundCropSize(null);
      return;
    }
    const img = new Image();
    img.onload = () => {
      setBackgroundCropSize({ width: img.naturalWidth, height: img.naturalHeight });
      setBackgroundCropZoom(1);
      setBackgroundCropPos({ x: 0, y: 0 });
    };
    img.src = backgroundCropSource;
  }, [backgroundCropSource]);

  useEffect(() => {
    void refreshSpeechState(settings.speech.localQuant);
  }, [settings.speech.localQuant]);

  useEffect(() => {
    if (section === "tts") void refreshTtsState();
  }, [section]);

  useEffect(() => {
    void notificationPermission().then(setNotificationState);
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void listen<SpeechDownloadProgress>("speech-download-progress", ({ payload }) => {
      setSpeechDownload(payload);
      if (payload.done) void refreshSpeechState(payload.quant);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void listen<TtsDownloadProgress>("tts-download-progress", ({ payload }) => {
      setTtsDownload(payload);
      if (payload.done) void refreshTtsState();
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  useEffect(() => {
    if (!settings.ggufPath) {
      setGgufExists(null);
      return;
    }
    void validateGguf(settings.ggufPath)
      .then(setGgufExists)
      .catch(() => setGgufExists(false));
  }, [settings.ggufPath]);

  useEffect(() => {
    if (!avatarCropSource) {
      setAvatarCropSize(null);
      return;
    }
    const image = new Image();
    image.onload = () => {
      setAvatarCropSize({ width: image.naturalWidth, height: image.naturalHeight });
      setAvatarCropZoom(1);
      setAvatarCropPos({ x: 0, y: 0 });
    };
    image.onerror = () => setAvatarError(t("settings.characters.error.openFailed"));
    image.src = avatarCropSource;
  }, [avatarCropSource]);

  useEffect(
    () => () => {
      try {
        speechTestRef.current?.stop();
      } catch {
        // тест мог уже завершиться
      }
      speechTestRef.current = null;
      localTestRecorderRef.current?.cancel();
      localTestRecorderRef.current = null;
      ttsTestRunRef.current += 1;
      ttsPlayer.stop();
    },
    [],
  );

  const stopSpeechTest = () => {
    speechTestRunRef.current += 1;
    try {
      speechTestRef.current?.stop();
    } catch {
      // тест мог уже завершиться
    }
    speechTestRef.current = null;
    localTestRecorderRef.current?.cancel();
    localTestRecorderRef.current = null;
    setSpeechTestState("idle");
  };

  const startSpeechTest = async () => {
    const runId = ++speechTestRunRef.current;
    const debug = (message: string) => {
      void speechDebug(message).catch(() => {});
    };
    try {
      speechTestRef.current?.stop();
    } catch {
      // тест мог уже завершиться
    }
    speechTestRef.current = null;
    localTestRecorderRef.current?.cancel();
    localTestRecorderRef.current = null;

    setSpeechTestText("");
    speechTestTextRef.current = "";
    setSpeechTestError("");
    setSpeechTestState("listening");

    if (settings.speech.engine === "localParakeet") {
      try {
        const stt = await sttStart();
        debug(`test stt status=${stt.status} message=${stt.message}`);
        if (stt.status === "error") {
          throw new Error(stt.message || t("speechError.local.sttFailed"));
        }
        if (runId !== speechTestRunRef.current) return;
        setSttState(stt);

        const recorder = new LocalMicRecorder();
        localTestRecorderRef.current = recorder;
        const wav = await recorder.record({
          onStats: (stats: LocalCaptureStats) => {
            debug(
              `test capture sourceRate=${stats.sourceRate} duration=${stats.durationMs}ms voice=${stats.voiceMs}ms peak=${stats.peakRms.toFixed(4)} last=${stats.lastRms.toFixed(4)} threshold=${stats.threshold.toFixed(4)} wavPeak=${stats.wavPeak.toFixed(4)} wav=${stats.wavBytes}`,
            );
          },
        });
        localTestRecorderRef.current = null;
        if (runId !== speechTestRunRef.current) return;
        if (!wav.byteLength) {
          throw new Error(t("speechError.local.noSpeech"));
        }

        const text = await transcribeAudio(wav, settings.speech.language);
        debug(`test result text=${JSON.stringify(text)}`);
        if (runId !== speechTestRunRef.current) return;
        if (text) {
          speechTestTextRef.current = text;
          setSpeechTestText(text);
          setSpeechTestState("done");
        } else {
          throw new Error(t("speechError.local.noSpeech"));
        }
      } catch (error) {
        if (runId !== speechTestRunRef.current) return;
        const message =
          error instanceof SpeechCaptureError
            ? t(CAPTURE_ERROR_KEYS[error.code])
            : error instanceof Error
              ? error.message
              : String(error);
        debug(`test error=${message}`);
        setSpeechTestError(message);
        setSpeechTestState("error");
      }
      return;
    }

    const RecognitionImpl = getSpeechRecognitionConstructor();
    if (!RecognitionImpl) {
      setSpeechTestError(t("speechError.local.unavailable"));
      setSpeechTestState("error");
      return;
    }

    const recognition = new RecognitionImpl();
    recognition.lang = settings.speech.language || "ru-RU";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      if (runId === speechTestRunRef.current) setSpeechTestState("listening");
    };
    recognition.onresult = (event) => {
      if (runId !== speechTestRunRef.current) return;
      const text = collectFinalText(event);
      if (text) {
        speechTestTextRef.current = speechTestTextRef.current
          ? `${speechTestTextRef.current} ${text}`
          : text;
        setSpeechTestText(speechTestTextRef.current);
      }
    };
    recognition.onerror = (event) => {
      if (runId !== speechTestRunRef.current) return;
      const message = t(describeSpeechErrorKey(event.error), { code: event.error });
      setSpeechTestError(message);
      if (event.error !== "no-speech" && event.error !== "aborted") {
        setSpeechTestState("error");
      }
    };
    recognition.onend = () => {
      if (runId !== speechTestRunRef.current) return;
      speechTestRef.current = null;
      setSpeechTestState((current) =>
        current === "error" ? current : speechTestTextRef.current ? "done" : "idle",
      );
    };

    speechTestRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setSpeechTestError(t("speechError.local.startFailed"));
      setSpeechTestState("error");
    }
  };

  useEffect(() => {
    if (!settings.systemAudioDance) return;
    let active = true;
    const refresh = () => {
      void systemAudioStatus()
        .then((next) => {
          if (!active) return;
          if (next.chunks !== systemAudioChunksRef.current) {
            systemAudioChunksRef.current = next.chunks;
            systemAudioChunkAtRef.current = Date.now();
          }
          setSystemAudioState(next);
        })
        .catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [settings.systemAudioDance]);

  const toggleNavbarButton = (id: NavbarButtonId, visible: boolean) => {
    if (isLockedNavbarButton(id)) return;
    const hidden = normalizeHiddenNavbarButtons(settings.hiddenNavbarButtons);
    updateSettings({
      hiddenNavbarButtons: visible
        ? hidden.filter((item) => item !== id)
        : normalizeHiddenNavbarButtons([...hidden, id]),
    });
  };

  const toggleSystemAudioDance = async (enabled: boolean) => {
    updateSettings({ systemAudioDance: enabled });
    try {
      setSystemAudioState(null);
      systemAudioChunksRef.current = 0;
      systemAudioChunkAtRef.current = Date.now();
      if (enabled) await startSystemAudio();
      else await stopSystemAudio();
      setSystemAudioState(await systemAudioStatus());
    } catch (error) {
      setSystemAudioState({
        running: false,
        error: error instanceof Error ? error.message : String(error),
        chunks: 0,
        sampleRate: 24000,
      });
    }
  };

  const updateSettings = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    void writeSettings(next).catch((error) =>
      console.error("Не удалось сохранить настройки", error),
    );
  };

  const reloadRecommended = async (): Promise<RecommendedModelFamily[] | null> => {
    setCatalogError("");
    try {
      const payload = await listRecommendedModels();
      const families = sortFamilies(payload.families);
      setCatalogFamilies(families);
      return families;
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : String(error));
      return null;
    }
  };

  useEffect(() => {
    let active = true;
    void reloadRecommended().finally(() => {
      if (active) setCatalogLoading(false);
    });
    void loadPlatformInfo().then((info) => {
      if (!active) return;
      setPlatformCaps(platformCapabilities(info));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    void listen<ModelDownloadProgress>(
      MODEL_DOWNLOAD_PROGRESS_EVENT,
      ({ payload }) => {
        setModelDownload(payload);
        if (payload.done && !payload.cancelled && !payload.error) {
          void reloadRecommended();
        }
      },
    ).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, []);

  const enableNotifications = async () => {
    setNotificationBusy(true);
    setNotificationNotice(null);
    try {
      const next = await ensureNotificationPermission();
      setNotificationState(next);
      if (next === "denied") {
        setNotificationNotice({
          text: t("settings.general.notifications.deniedHint"),
          tone: "warning",
        });
      } else if (next === "unsupported") {
        setNotificationNotice({
          text: t("settings.general.notifications.unsupportedHint"),
          tone: "warning",
        });
      }
    } finally {
      setNotificationBusy(false);
    }
  };

  const testNotification = async () => {
    setNotificationBusy(true);
    setNotificationNotice(null);
    try {
      const sent = await notifyTest({
        title: t("settings.general.notifications.testTitle"),
        body: t("settings.general.notifications.testBody"),
      });
      setNotificationNotice({
        text: sent
          ? t("settings.general.notifications.testSent")
          : t("settings.general.notifications.testFailed"),
        tone: sent ? "success" : "warning",
      });
      setNotificationState(await notificationPermission());
    } finally {
      setNotificationBusy(false);
    }
  };

  const updateSpeech = (patch: Partial<SpeechSettings>): Promise<void> => {
    const next = {
      ...settings,
      speech: { ...settings.speech, ...patch },
    };
    setSettings(next);
    return writeSettings(next).catch((error) =>
      console.error("Не удалось сохранить настройки речи", error),
    );
  };

  // Local Parakeet STT only ships with the macOS arm64 build. If settings
  // sync from another machine, fall back to Web Speech instead of leaving a
  // dead engine selected.
  useEffect(() => {
    if (!platformCaps || platformCaps.localSpeech) return;
    if (settings.speech.engine !== "localParakeet") return;
    void updateSpeech({ engine: "webSpeech" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platformCaps, settings.speech.engine]);

  const updateTts = async (patch: Partial<TtsSettings>): Promise<void> => {
    const previous = settings.tts;
    const next = { ...settings, tts: { ...settings.tts, ...patch } };
    setSettings(next);
    try {
      await writeSettings(next);
    } catch (error) {
      console.error("Не удалось сохранить настройки озвучки", error);
    }
    const needsRestart =
      (patch.modelId !== undefined && patch.modelId !== previous.modelId) ||
      (patch.language !== undefined && patch.language !== previous.language) ||
      (patch.port !== undefined && patch.port !== previous.port) ||
      (patch.enabled === false && previous.enabled);
    if (!needsRestart) return;
    ttsTestRunRef.current += 1;
    ttsPlayer.stop();
    setTtsTesting(false);
    try {
      setTtsState(await ttsStop());
    } catch (error) {
      setTtsState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const updateGroup = (patch: Partial<GroupSettings>): Promise<void> => {
    const next = {
      ...settings,
      group: { ...settings.group, ...patch },
    };
    setSettings(next);
    return writeSettings(next).catch((error) =>
      console.error("Не удалось сохранить настройки беседы", error),
    );
  };

  const updatePersona = (patch: Partial<PersonaSettings>): Promise<void> => {
    const next = {
      ...settings,
      persona: { ...DEFAULT_PERSONA_SETTINGS, ...settings.persona, ...patch },
    };
    setSettings(next);
    return writeSettings(next).catch((error) =>
      console.error("Не удалось сохранить персону", error),
    );
  };

  const updateMemory = (patch: Partial<MemorySettings>): Promise<void> => {
    const next = {
      ...settings,
      memory: { ...DEFAULT_MEMORY_SETTINGS, ...settings.memory, ...patch },
    };
    setSettings(next);
    return writeSettings(next).catch((error) =>
      console.error("Не удалось сохранить настройки памяти", error),
    );
  };

  const persistMemoryItems = async (next: MemoryItem[]) => {
    if (!memoryCharacterId) return;
    setMemoryItems(next);
    setMemoryNotice("");
    try {
      await writeMemories(memoryCharacterId, next);
      setMemoryNotice(t("settings.memory.saved"));
    } catch (error) {
      console.error("Не удалось сохранить память", error);
      setMemoryNotice(t("settings.memory.saveFailed"));
    }
  };

  const editMemoryText = (id: string, text: string) => {
    setMemoryItems((current) =>
      current.map((item) => (item.id === id ? { ...item, text } : item)),
    );
  };

  const commitMemoryText = (id: string) => {
    const current = memoryItems.find((item) => item.id === id);
    if (!current) return;
    const text = normalizeMemoryText(current.text);
    if (!text) {
      void removeMemoryItem(id);
      return;
    }
    if (text === current.text) return;
    void persistMemoryItems(
      memoryItems.map((item) => (item.id === id ? { ...item, text } : item)),
    );
  };

  const toggleMemoryPin = (id: string) => {
    void persistMemoryItems(
      memoryItems.map((item) =>
        item.id === id ? { ...item, pinned: !item.pinned } : item,
      ),
    );
  };

  const removeMemoryItem = (id: string) => {
    void persistMemoryItems(memoryItems.filter((item) => item.id !== id));
  };

  const forgetAllMemories = async () => {
    if (!memoryCharacterId) return;
    const character = characters.find((item) => item.id === memoryCharacterId);
    const name = character?.name ?? t("settings.memory.character");
    if (!window.confirm(t("settings.memory.confirmForget", { name }))) return;
    setMemoryItems([]);
    setMemoryNotice("");
    try {
      await deleteMemories(memoryCharacterId);
      setMemoryNotice(t("settings.memory.forgot"));
    } catch (error) {
      console.error("Не удалось удалить память", error);
      setMemoryNotice(t("settings.memory.deleteFailed"));
    }
  };

  const updateApi = (patch: Partial<ApiSettings>): Promise<void> => {
    const next = {
      ...settings,
      api: { ...settings.api, ...patch },
    };
    setSettings(next);
    return writeSettings(next).catch((error) =>
      console.error("Не удалось сохранить настройки API", error),
    );
  };

  const runApiCheck = async (listModels: boolean) => {
    const baseUrl = settings.api.baseUrl.trim();
    const model = settings.api.model.trim();
    if (!baseUrl) {
      setApiNotice(t("settings.model.notice.baseUrlRequired"));
      return;
    }
    setApiBusy(true);
    setApiNotice("");
    try {
      if (listModels) {
        const models = await apiListModels(baseUrl, settings.api.apiKey);
        setApiModels(models);
        setApiNotice(
          models.length
            ? t("settings.model.notice.modelsFound", { count: models.length })
            : t("settings.model.notice.noModels"),
        );
      } else {
        if (!model) {
          setApiNotice(t("settings.model.notice.modelRequired"));
          setApiBusy(false);
          return;
        }
        const reply = await apiChatCompletion(baseUrl, settings.api.apiKey, model, {
          messages: [{ role: "user", content: "Reply with one word: ready" }],
        });
        const preview =
          reply.trim().slice(0, 80) || t("settings.model.notice.emptyReply");
        setApiNotice(t("settings.model.notice.connectionOk", { preview }));
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      setApiNotice(`${t("common.error")}: ${detail}`);
    } finally {
      setApiBusy(false);
    }
  };

  const selectEngine = async (engine: SpeechEngine) => {
    const patch: Partial<SpeechSettings> = { engine };
    if (engine === "localParakeet" && !isParakeetLanguage(settings.speech.language)) {
      patch.language = "en-US";
    }
    await updateSpeech(patch);
    if (engine === "webSpeech") {
      setSttBusy(true);
      try {
        setSttState(await sttStop());
      } catch {
        // сервер мог быть уже остановлен
      } finally {
        setSttBusy(false);
      }
    }
  };

  const startStt = async () => {
    setSttBusy(true);
    try {
      setSttState(await sttStart());
    } catch (error) {
      setSttState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSttBusy(false);
    }
  };

  const stopStt = async () => {
    setSttBusy(true);
    try {
      setSttState(await sttStop());
    } catch (error) {
      setSttState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setSttBusy(false);
    }
  };

  const downloadModel = async () => {
    const quant = settings.speech.localQuant;
    setSpeechNotice("");
    try {
      await downloadSpeechModel(quant);
      await refreshSpeechState(quant);
      await selectEngine("localParakeet");
      setSpeechNotice(t("settings.speech.notice.modelInstalled"));
    } catch (error) {
      setSpeechNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const removeModel = async () => {
    const quant = settings.speech.localQuant;
    try {
      await deleteSpeechModel(quant);
      await refreshSpeechState(quant);
      setSpeechNotice(t("settings.speech.notice.modelDeleted"));
    } catch (error) {
      setSpeechNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const selectQuant = async (quant: SpeechQuant) => {
    if (quant === settings.speech.localQuant) return;
    await updateSpeech({ localQuant: quant });
    if (sttState.status !== "idle") await stopStt();
    setSpeechNotice(t("settings.speech.notice.quantChanged"));
  };

  const downloadTts = async (modelId: string) => {
    setTtsNotice("");
    setTtsDownload(null);
    try {
      await downloadTtsModel(modelId);
      await refreshTtsState();
      setTtsNotice(
        t("settings.tts.notice.installed", {
          model: ttsModelOption(modelId).label,
        }),
      );
    } catch (error) {
      setTtsNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setTtsDownload(null);
    }
  };

  const removeTts = async (modelId: string) => {
    setTtsNotice("");
    try {
      ttsTestRunRef.current += 1;
      ttsPlayer.stop();
      await stopTts();
      await deleteTtsModel(modelId);
      await refreshTtsState();
      setTtsNotice(
        t("settings.tts.notice.deleted", {
          model: ttsModelOption(modelId).label,
        }),
      );
    } catch (error) {
      setTtsNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const selectTtsModel = async (modelId: string) => {
    if (modelId === settings.tts.modelId) return;
    const option = ttsModelOption(modelId);
    await updateTts({
      modelId: option.id,
      language: option.defaultLanguage,
      voice: "",
      referencePath: option.cloning ? settings.tts.referencePath : "",
    });
    setTtsReferenceNotice("");
    setTtsNotice(t("settings.tts.notice.selected", { model: option.label }));
  };

  const installTtsRunner = async () => {
    setTtsNotice("");
    setTtsDownload(null);
    try {
      const info = await downloadTtsRunner();
      setSettings(await readSettings());
      await refreshTtsState();
      setTtsNotice(t("settings.tts.notice.runnerInstalled", { version: info.version }));
    } catch (error) {
      setTtsNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setTtsDownload(null);
    }
  };

  const removeTtsRunner = async () => {
    setTtsNotice("");
    try {
      ttsTestRunRef.current += 1;
      ttsPlayer.stop();
      await stopTts();
      await deleteTtsRunner();
      setSettings(await readSettings());
      await refreshTtsState();
      setTtsNotice(t("settings.tts.notice.runnerDeleted"));
    } catch (error) {
      setTtsNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const selectTtsRunner = async () => {
    try {
      const selected = await open({
        multiple: false,
        title: t("settings.tts.runnerPickTitle"),
      });
      if (typeof selected === "string") {
        await updateTts({ runnerPath: selected });
        await refreshTtsState();
      }
    } catch (error) {
      setTtsNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const selectTtsReference = async () => {
    try {
      const selected = await open({
        multiple: false,
        filters: [
          {
            name: t("settings.tts.reference.filter"),
            extensions: ["wav", "mp3"],
          },
        ],
      });
      if (typeof selected !== "string") return;
      const base64 = await ttsReferenceBase64(selected);
      await updateTts({ referencePath: selected });
      const duration = await referenceDurationFromBase64(base64, selected);
      setTtsReferenceNotice(
        duration !== null && duration > 10.5
          ? t("settings.tts.reference.tooLong", {
              seconds: duration.toFixed(1),
            })
          : "",
      );
    } catch (error) {
      setTtsNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const startTts = async () => {
    setTtsBusy(true);
    try {
      setTtsState(await ttsStart());
    } catch (error) {
      setTtsState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTtsBusy(false);
    }
  };

  const stopTts = async () => {
    setTtsBusy(true);
    try {
      setTtsState(await ttsStop());
    } catch (error) {
      setTtsState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTtsBusy(false);
    }
  };

  const stopTtsTest = () => {
    ttsTestRunRef.current += 1;
    ttsPlayer.stop();
    setTtsTesting(false);
  };

  const testTts = async () => {
    const text = ttsTestText.trim();
    if (!text) return;
    const run = ++ttsTestRunRef.current;
    ttsPlayer.stop();
    setTtsNotice("");
    setTtsTesting(true);
    try {
      let status = await ttsStatus();
      if (status.status !== "loaded") status = await ttsStart();
      if (status.status === "error") {
        throw new Error(status.message || t("settings.tts.error.start"));
      }
      if (run !== ttsTestRunRef.current) return;
      setTtsState(status);
      const model = ttsModelOption(settings.tts.modelId);
      const language = model.languages.includes(settings.tts.language ?? "")
        ? settings.tts.language!
        : model.defaultLanguage;
      const referenceBase64 =
        model.cloning && settings.tts.referencePath
          ? await ttsReferenceBase64(settings.tts.referencePath)
          : undefined;
      if (run !== ttsTestRunRef.current) return;
      await ttsPlayer.speak(text, {
        port: settings.tts.port || 8083,
        referenceBase64,
        volume: settings.tts.volume ?? 1,
        language: model.languages.length > 1 ? language : undefined,
        voice: ttsRequestVoice(
          model,
          language,
          Boolean(referenceBase64),
          settings.tts.voice,
        ),
        cloning: model.cloning,
        trimTail: Boolean(settings.tts.compactPauses && model.trimTail),
        compactPauses: settings.tts.compactPauses ?? true,
      });
    } catch (error) {
      if (run === ttsTestRunRef.current) {
        setTtsNotice(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (run === ttsTestRunRef.current) {
        setTtsTesting(false);
        void refreshTtsState();
      }
    }
  };

  const updateCharacter = (patch: Partial<Character>) => {
    if (!selectedId) return;
    const next = characters.map((character) =>
      character.id === selectedId ? { ...character, ...patch } : character,
    );
    setCharacters(next);
    void writeCharacters(next).catch((error) =>
      console.error("Не удалось сохранить персонажей", error),
    );
  };

  const addCharacter = () => {
    const character: Character = {
      id: `char-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: t("settings.characters.newName"),
      systemPrompt: DEFAULT_SYSTEM_PROMPT,
      prompt: "",
      examples: "",
      modelId: DEFAULT_MODEL_ID,
      modelIds: [],
      avatar: null,
      realTime: true,
      idleActivity: true,
    };
    const next = [...characters, character];
    setCharacters(next);
    setSelectedId(character.id);
    setAvatarError("");
    setChatNotice("");
    void writeCharacters(next).catch((error) =>
      console.error("Не удалось сохранить персонажей", error),
    );
  };

  const deleteCharacter = () => {
    if (!selectedId || characters.length <= 1) return;
    const name =
      characters.find((item) => item.id === selectedId)?.name ??
      t("settings.characters.fallbackName");
    if (!window.confirm(t("settings.characters.confirmDelete", { name }))) return;
    const next = characters.filter((character) => character.id !== selectedId);
    setCharacters(next);
    setSelectedId(next[0].id);
    setAvatarError("");
    setChatNotice("");
    void writeCharacters(next).catch((error) =>
      console.error("Не удалось сохранить персонажей", error),
    );
    void deleteMemories(selectedId).catch((error) =>
      console.error("Не удалось удалить память персонажа", error),
    );
    setMemoryCharacterId((current) =>
      current === selectedId ? (next[0]?.id ?? null) : current,
    );
    if (settings.activeCharacterId === selectedId) {
      setSettings((current) => ({ ...current, activeCharacterId: next[0].id }));
      void setActiveCharacter(next[0].id).catch((error) =>
        console.error("Не удалось сменить активного персонажа", error),
      );
    }
  };

  const pickGguf = async () => {
    try {
      const path = await open({
        multiple: false,
        title: t("settings.model.local.pickGgufTitle"),
        filters: [
          {
            name: t("settings.model.local.pickGgufFilter"),
            extensions: ["gguf"],
          },
        ],
      });
      if (typeof path === "string") selectAvailableModel(path);
    } catch (error) {
      console.error("Не удалось выбрать файл модели", error);
    }
  };


  const resolveSamplingDefaultsForPath = (path: string): LocalLlmSamplingSettings => {
    const match = path ? findQuantByPath(catalogFamilies, path) : null;
    if (match?.family.recommendedSampling) {
      return normalizeLocalLlmSamplingSettings(match.family.recommendedSampling);
    }
    return { ...DEFAULT_LOCAL_LLM_SAMPLING };
  };

  const selectAvailableModel = (path: string) => {
    const match = path ? findQuantByPath(catalogFamilies, path) : null;
    if (match) {
      const patch: Partial<AppSettings> = {
        ggufPath: path,
        localVision: match.family.vision,
        mmprojPath: match.family.vision ? (match.family.mmproj?.path ?? "") : "",
      };
      const existing = (settings.localModelSamplingByPath ?? {})[path];
      if (!existing && match.family.recommendedSampling) {
        patch.localModelSamplingByPath = {
          ...(settings.localModelSamplingByPath ?? {}),
          [path]: normalizeLocalLlmSamplingSettings(match.family.recommendedSampling),
        };
      }
      updateSettings(patch);
    } else {
      const patch: Partial<AppSettings> = {
        ggufPath: path,
        localVision: false,
        mmprojPath: "",
      };
      if (path.trim()) {
        const existing = (settings.localModelSamplingByPath ?? {})[path];
        if (!existing) {
          patch.localModelSamplingByPath = {
            ...(settings.localModelSamplingByPath ?? {}),
            [path]: { ...DEFAULT_LOCAL_LLM_SAMPLING },
          };
        }
      }
      updateSettings(patch);
    }

    setModelNotice("");
  };

  void toggleSystemAudioDance;

  const refreshVrmModels = async () => {
    const names = await listVrmModels();
    setCustomModels(names);
    const active = new Set([DEFAULT_MODEL_ID, ...names]);
    const urls = { ...previewUrlsRef.current };
    for (const [name, url] of Object.entries(urls)) {
      if (!active.has(name)) {
        URL.revokeObjectURL(url);
        delete urls[name];
      }
    }
    previewUrlsRef.current = urls;
    setPreviews({ ...urls });
    setPreviewErrors((current) =>
      Object.fromEntries(Object.entries(current).filter(([name]) => active.has(name))),
    );
    for (const name of Array.from(previewRequestedRef.current)) {
      if (!active.has(name)) previewRequestedRef.current.delete(name);
    }
    for (const name of Array.from(previewFailedRef.current)) {
      if (!active.has(name)) previewFailedRef.current.delete(name);
    }
  };

  const addVrmModels = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setModelNotice("");
    const sources: Array<{ id: string; buffer: ArrayBuffer }> = [];
    try {
      for (const file of files) {
        const buffer = await file.arrayBuffer();
        const id = await saveVrmModel(file.name, Array.from(new Uint8Array(buffer)));
        previewRequestedRef.current.add(id);
        previewFailedRef.current.delete(id);
        sources.push({ id, buffer });
      }
      await refreshVrmModels();
      setPreviewProgress({ done: 0, total: sources.length });
      for (const [index, source] of sources.entries()) {
        setModelNotice(
          t("settings.vrm.notice.preparing", {
            done: index + 1,
            total: sources.length,
          }),
        );
        try {
          await persistPreview(source.id, source.buffer);
          previewFailedRef.current.delete(source.id);
          setPreviewErrors((current) => {
            const next = { ...current };
            delete next[source.id];
            return next;
          });
        } catch (error) {
          previewFailedRef.current.add(source.id);
          setPreviewErrors((current) => ({
            ...current,
            [source.id]: error instanceof Error ? error.message : String(error),
          }));
        } finally {
          previewRequestedRef.current.delete(source.id);
        }
        setPreviewProgress({ done: index + 1, total: sources.length });
      }
      setPreviewProgress(null);
      setModelNotice(
        sources.length === 1
          ? t("settings.vrm.notice.uploadedOne", {
              name: sources[0].id.replace(/\.vrm$/i, ""),
            })
          : t("settings.vrm.notice.uploadedMany", { count: sources.length }),
      );
    } catch (error) {
      for (const source of sources) previewRequestedRef.current.delete(source.id);
      setPreviewProgress(null);
      setModelNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const commitRename = async (oldName: string) => {
    const nextName = renameDraft.trim();
    if (!nextName || nextName === oldName.replace(/\.vrm$/i, "")) {
      setRenamingModel(null);
      return;
    }
    try {
      const result = await renameVrmModel(oldName, nextName);
      if (result !== oldName) {
        const oldUrl = previewUrlsRef.current[oldName];
        if (oldUrl) {
          URL.revokeObjectURL(oldUrl);
          const urls = { ...previewUrlsRef.current };
          delete urls[oldName];
          previewUrlsRef.current = urls;
          setPreviews({ ...urls });
        }
        previewRequestedRef.current.delete(oldName);
        previewRequestedRef.current.delete(result);
        previewFailedRef.current.delete(oldName);
        previewFailedRef.current.delete(result);
        await loadCachedPreview(result);
      }
      await refreshVrmModels();
      await readCharacters().then(setCharacters).catch(() => {});
      setModelNotice(
        result === oldName
          ? t("settings.vrm.notice.nameUnchanged")
          : t("settings.vrm.notice.renamed", {
              name: result.replace(/\.vrm$/i, ""),
            }),
      );
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setRenamingModel(null);
    }
  };

  const removeVrmModel = async (name: string) => {
    if (
      !window.confirm(
        t("settings.vrm.confirmDelete", {
          name: name.replace(/\.vrm$/i, ""),
        }),
      )
    ) {
      return;
    }
    try {
      await deleteVrmModel(name);
      await refreshVrmModels();
      await readCharacters().then(setCharacters).catch(() => {});
      setModelNotice(t("settings.vrm.notice.deleted"));
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const toggleCharacterModel = (fileName: string) => {
    if (!selected) return;
    const attached = characterModelIds(selected);
    const nextAttached = attached.includes(fileName)
      ? attached.filter((id) => id !== fileName)
      : [...attached, fileName];
    const patch: Partial<Character> = { modelIds: nextAttached };
    if (selected.modelId === fileName && !nextAttached.includes(fileName)) {
      patch.modelId = DEFAULT_MODEL_ID;
    }
    updateCharacter(patch);
  };

  const attachAndSelectCharacterModel = (fileName: string) => {
    if (!selected) return;
    const attached = characterModelIds(selected);
    if (attached.includes(fileName)) {
      updateCharacter({ modelId: fileName });
      return;
    }
    updateCharacter({
      modelIds: [...attached, fileName],
      modelId: fileName,
    });
  };

  const refreshBackgrounds = async () => {
    const list = await listBackgrounds();
    setBackgrounds(list);
    setCharBackgrounds(
      Object.fromEntries(
        await Promise.all(
          characters.map(async (character) => {
            const state = normalizeCharacterBackgrounds(
              await readCharacterBackgrounds(character.id).catch(() =>
                emptyCharacterBackgrounds(),
              ),
            );
            return [character.id, state] as const;
          }),
        ),
      ),
    );

    const activeIds = new Set(list.map((item) => item.id));
    const urls = { ...backgroundUrlsRef.current };
    for (const [id, url] of Object.entries(urls)) {
      if (!activeIds.has(id)) {
        URL.revokeObjectURL(url);
        delete urls[id];
      }
    }
    backgroundUrlsRef.current = urls;
    setBackgroundUrls(urls);
    for (const id of Array.from(backgroundPreviewRequestedRef.current)) {
      if (!activeIds.has(id)) backgroundPreviewRequestedRef.current.delete(id);
    }
  };

  const commitCharacterBackground = async (
    characterId: string,
    state: CharacterBackgrounds,
  ) => {
    const next = normalizeCharacterBackgrounds(state);
    setCharBackgrounds((current) => ({ ...current, [characterId]: next }));
    try {
      await writeCharacterBackgrounds(characterId, next);
    } catch (error) {
      console.error("Не удалось сохранить фоны персонажа", error);
      setBackgroundNotice(t("settings.backgrounds.notice.saveFailed"));
    }
  };

  const handleBackgroundFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !file.type.startsWith("image/")) return;
    setBackgroundNotice("");
    const reader = new FileReader();
    reader.onload = () => setBackgroundCropSource(String(reader.result));
    reader.readAsDataURL(file);
  };

  const backgroundCropCover = backgroundCropSize
    ? Math.max(
        AVATAR_CROP_W / backgroundCropSize.width,
        AVATAR_CROP_H / backgroundCropSize.height,
      )
    : 0;
  const backgroundCropDisplayW = backgroundCropSize
    ? backgroundCropSize.width * backgroundCropCover * backgroundCropZoom
    : 0;
  const backgroundCropDisplayH = backgroundCropSize
    ? backgroundCropSize.height * backgroundCropCover * backgroundCropZoom
    : 0;

  const clampBackgroundCropPos = (
    zoom: number,
    pos: { x: number; y: number },
  ): { x: number; y: number } => {
    if (!backgroundCropSize) return pos;
    const cover = Math.max(
      AVATAR_CROP_W / backgroundCropSize.width,
      AVATAR_CROP_H / backgroundCropSize.height,
    );
    const w = backgroundCropSize.width * cover * zoom;
    const h = backgroundCropSize.height * cover * zoom;
    return {
      x: clamp(pos.x, -Math.max(0, (w - AVATAR_CROP_W) / 2), Math.max(0, (w - AVATAR_CROP_W) / 2)),
      y: clamp(pos.y, -Math.max(0, (h - AVATAR_CROP_H) / 2), Math.max(0, (h - AVATAR_CROP_H) / 2)),
    };
  };

  const applyBackgroundCrop = () => {
    if (!backgroundCropSource || !backgroundCropSize) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_OUTPUT_W;
      canvas.height = AVATAR_OUTPUT_H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#f2f2f7";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const cover = Math.max(
        AVATAR_CROP_W / img.naturalWidth,
        AVATAR_CROP_H / img.naturalHeight,
      );
      const displayW = img.naturalWidth * cover * backgroundCropZoom;
      const displayH = img.naturalHeight * cover * backgroundCropZoom;
      ctx.drawImage(
        img,
        ((AVATAR_CROP_W - displayW) / 2 + backgroundCropPos.x) * 2,
        ((AVATAR_CROP_H - displayH) / 2 + backgroundCropPos.y) * 2,
        displayW * 2,
        displayH * 2,
      );
      void (async () => {
        try {
          const bytes = await dataUrlBytes(canvas.toDataURL("image/jpeg", 0.82));
          await saveBackground(t("background.newName"), bytes);
          await refreshBackgrounds();
          setBackgroundNotice(t("settings.backgrounds.notice.added"));
          setBackgroundCropSource(null);
        } catch (error) {
          setBackgroundNotice(error instanceof Error ? error.message : String(error));
        }
      })();
    };
    img.src = backgroundCropSource;
  };

  const commitBackgroundRename = async (id: string) => {
    const name = backgroundRenameDraft.trim();
    if (!name) {
      setRenamingBackground(null);
      return;
    }
    try {
      const next = await renameBackground(id, name);
      await refreshBackgrounds();
      setBackgroundNotice(t("settings.backgrounds.notice.renamed", { name: next }));
    } catch (error) {
      setBackgroundNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setRenamingBackground(null);
    }
  };

  const removeBackground = async (item: BackgroundInfo) => {
    if (
      !window.confirm(
        t("settings.backgrounds.confirmDelete", {
          name: item.name || t("common.unnamed"),
        }),
      )
    ) {
      return;
    }
    try {
      await deleteBackground(item.id);
      await refreshBackgrounds();
      setBackgroundNotice(t("settings.backgrounds.notice.deleted"));
    } catch (error) {
      setBackgroundNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const toggleCharacterBackground = (id: string) => {
    if (!selected) return;
    const state = normalizeCharacterBackgrounds(
      charBackgrounds[selected.id] ?? emptyCharacterBackgrounds(),
    );
    void commitCharacterBackground(selected.id, {
      activeId: state.activeId === id ? DEFAULT_BACKGROUND_ID : state.activeId,
      attachedIds: state.attachedIds.includes(id)
        ? state.attachedIds.filter((value) => value !== id)
        : [...state.attachedIds, id],
    });
  };

  const activateCharacterBackground = (id: string) => {
    if (!selected) return;
    void commitCharacterBackground(selected.id, {
      ...normalizeCharacterBackgrounds(
        charBackgrounds[selected.id] ?? emptyCharacterBackgrounds(),
      ),
      activeId: id,
    });
  };

  const attachAndActivateCharacterBackground = (id: string) => {
    if (!selected) return;
    const state = normalizeCharacterBackgrounds(
      charBackgrounds[selected.id] ?? emptyCharacterBackgrounds(),
    );
    void commitCharacterBackground(selected.id, {
      activeId: id,
      attachedIds: state.attachedIds.includes(id)
        ? state.attachedIds
        : [...state.attachedIds, id],
    });
  };

  const uploadAvatar = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedId) return;
    if (!file.type.startsWith("image/")) {
      setAvatarError(t("settings.characters.error.imageRequired"));
      return;
    }
    setAvatarError("");

    const reader = new FileReader();
    reader.onerror = () =>
      setAvatarError(t("settings.characters.error.readFailed"));
    reader.onload = () => setAvatarCropSource(String(reader.result));
    reader.readAsDataURL(file);
  };

  const avatarCover = avatarCropSize
    ? Math.max(
        AVATAR_CROP_W / avatarCropSize.width,
        AVATAR_CROP_H / avatarCropSize.height,
      )
    : 0;
  const avatarDisplayW = avatarCropSize ? avatarCropSize.width * avatarCover * avatarCropZoom : 0;
  const avatarDisplayH = avatarCropSize ? avatarCropSize.height * avatarCover * avatarCropZoom : 0;

  const clampAvatarPos = (zoom: number, pos: { x: number; y: number }) => {
    if (!avatarCropSize) return pos;
    const cover = Math.max(
      AVATAR_CROP_W / avatarCropSize.width,
      AVATAR_CROP_H / avatarCropSize.height,
    );
    const width = avatarCropSize.width * cover * zoom;
    const height = avatarCropSize.height * cover * zoom;
    return {
      x: clamp(pos.x, -Math.max(0, (width - AVATAR_CROP_W) / 2), Math.max(0, (width - AVATAR_CROP_W) / 2)),
      y: clamp(pos.y, -Math.max(0, (height - AVATAR_CROP_H) / 2), Math.max(0, (height - AVATAR_CROP_H) / 2)),
    };
  };

  const applyAvatarCrop = () => {
    if (!avatarCropSource || !avatarCropSize) return;
    const image = new Image();
    image.onerror = () =>
      setAvatarError(t("settings.characters.error.avatarFailed"));
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_OUTPUT_W;
      canvas.height = AVATAR_OUTPUT_H;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setAvatarError(t("settings.characters.error.avatarFailed"));
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, AVATAR_OUTPUT_W, AVATAR_OUTPUT_H);

      const cover = Math.max(
        AVATAR_CROP_W / image.naturalWidth,
        AVATAR_CROP_H / image.naturalHeight,
      );
      const displayW = image.naturalWidth * cover * avatarCropZoom;
      const displayH = image.naturalHeight * cover * avatarCropZoom;
      const scaleX = AVATAR_OUTPUT_W / AVATAR_CROP_W;
      const scaleY = AVATAR_OUTPUT_H / AVATAR_CROP_H;
      ctx.drawImage(
        image,
        ((AVATAR_CROP_W - displayW) / 2 + avatarCropPos.x) * scaleX,
        ((AVATAR_CROP_H - displayH) / 2 + avatarCropPos.y) * scaleY,
        displayW * scaleX,
        displayH * scaleY,
      );

      updateCharacter({ avatar: canvas.toDataURL("image/jpeg", 0.86) });
      setAvatarCropSource(null);
    };
    image.src = avatarCropSource;
  };

  const clearSelectedChat = async () => {
    if (!selectedId) return;
    const name =
      characters.find((item) => item.id === selectedId)?.name ??
      t("settings.characters.fallbackName");
    if (!window.confirm(t("settings.characters.confirmClear", { name }))) return;
    try {
      await clearChat(selectedId);
      setChatNotice(t("settings.characters.notice.cleared"));
    } catch (error) {
      console.error("Не удалось очистить чат", error);
      setChatNotice(t("settings.characters.notice.clearFailed"));
    }
  };

  const deleteGroupChat = async (key: string) => {
    if (!window.confirm(t("settings.group.confirmDelete"))) return;
    try {
      await clearChat(key);
      setGroupChats((current) => current.filter((item) => item.key !== key));
      setGroupNotice(t("settings.group.notice.deleted"));
    } catch (error) {
      console.error("Не удалось удалить беседу", error);
      setGroupNotice(t("settings.group.notice.deleteFailed"));
    }
  };

  const manualUpdateCheck = async () => {
    setUpdateBusy(true);
    setUpdateNotice("");
    try {
      const info = await checkForUpdates();
      setUpdateNotice(
        info
          ? t("settings.general.updates.available", { version: info.version })
          : t("settings.updates.none"),
      );
    } catch (error) {
      setUpdateNotice(
        error instanceof UpdateError
          ? t("updateError.unavailable")
          : error instanceof Error
            ? error.message
            : String(error),
      );
    } finally {
      setUpdateBusy(false);
    }
  };

  const installUpdate = async () => {
    setUpdateBusy(true);
    setUpdateNotice("");
    try {
      await installAvailableUpdate();
      setUpdateNotice(t("settings.updates.installed"));
    } catch (error) {
      setUpdateNotice(
        error instanceof UpdateError
          ? t("updateError.unavailable")
          : error instanceof Error
            ? error.message
            : String(error),
      );
    } finally {
      setUpdateBusy(false);
    }
  };

  const locale = uiLanguage === "ru" ? "ru-RU" : "en-US";
  const groupLengthLabels = Object.fromEntries(
    GROUP_LENGTHS.map((value) => [value, t(GROUP_LENGTH_LABELS[value])]),
  ) as Record<GroupResponseLength, string>;

  const selected = characters.find((character) => character.id === selectedId) ?? null;
  const memorySettings = { ...DEFAULT_MEMORY_SETTINGS, ...settings.memory };
  const characterBackgroundState = selected
    ? normalizeCharacterBackgrounds(
        charBackgrounds[selected.id] ?? emptyCharacterBackgrounds(),
      )
    : emptyCharacterBackgrounds();
  const selectedModelIds = selected ? characterModelIds(selected) : [];
  const availableModelIds = customModels.filter(
    (name) => !selectedModelIds.includes(name),
  );
  const attachedBackgrounds = backgrounds.filter((item) =>
    characterBackgroundState.attachedIds.includes(item.id),
  );
  const availableBackgrounds = backgrounds.filter(
    (item) => !characterBackgroundState.attachedIds.includes(item.id),
  );
  const fileName = settings.ggufPath.split(/[\\/]/).pop() || settings.ggufPath;
  const systemAudioSupported = platformCaps ? platformCaps.systemAudio : true;
  const localSpeechSupported = platformCaps ? platformCaps.localSpeech : true;
  const visibleSpeechEngines = localSpeechSupported
    ? SPEECH_ENGINES
    : SPEECH_ENGINES.filter((item) => item.value !== "localParakeet");
  const effectiveSpeechEngine: SpeechEngine = visibleSpeechEngines.some(
    (item) => item.value === settings.speech.engine,
  )
    ? settings.speech.engine
    : "webSpeech";
  const downloadCatalog = useMemo(
    () =>
      catalogFamilies.map((family) => {
        const familyName = family.name.includes("Qwen")
          ? "Qwen"
          : family.name.includes("Gemma")
            ? "Gemma"
            : family.name.includes("Llama")
              ? "Llama"
              : family.name.split(" ")[0] ?? family.name;
        const sizeB = Number.parseFloat(family.params) || 0;
        return {
          id: family.id,
          family: familyName,
          name: family.name,
          sizeB,
          uncensored: Boolean(family.uncensored),
          hfUrl: `https://huggingface.co/${family.repo}`,
          description: family.description,
          tags: [
            ...(family.multilingual ? ["multilingual"] : []),
            ...(family.vision ? ["vision"] : []),
            ...(family.uncensored ? ["uncensored"] : []),
          ],
          quants: sortQuants(family.files).map((q) => ({
            id: q.id,
            label: q.quant,
            gb: q.size / 1_000_000_000,
            installed: q.installed,
            valid: q.valid,
            path: q.path,
          })),
        };
      }),
    [catalogFamilies],
  );

  const downloadFamilies = useMemo(
    () => Array.from(new Set(downloadCatalog.map((model) => model.family))),
    [downloadCatalog],
  );

  const filteredDownloadModels = useMemo(
    () =>
      downloadCatalog.filter(
        (model) =>
          model.sizeB <= downloadSizeMax &&
          (downloadFamily === "all" || model.family === downloadFamily) &&
          (downloadUncensoredOnly ? model.uncensored : !model.uncensored),
      ),
    [downloadCatalog, downloadSizeMax, downloadFamily, downloadUncensoredOnly],
  );

  const selectedDownloadModelInfo =
    downloadCatalog.find((model) => model.id === selectedDownloadModel) ?? null;
  const selectedDownloadQuantInfo =
    selectedDownloadModelInfo?.quants.find((q) => q.id === selectedDownloadQuant) ?? null;

  const downloadUiStatus: "idle" | "downloading" | "done" =
    downloadBusy
      ? "downloading"
      : modelDownload?.done && !modelDownload.cancelled && !modelDownload.error
        ? "done"
        : "idle";
  const downloadUiProgress = modelDownload ? modelDownload.percent : null;

  const resetDownloadState = () => {
    setDownloadError("");
    setModelDownload(null);
  };

  const startRealDownload = async () => {
    if (!selectedDownloadModelInfo || !selectedDownloadQuantInfo || downloadBusy) return;
    setDownloadError("");
    setDownloadBusy(true);
    setModelDownload({
      familyId: selectedDownloadModelInfo.id,
      file: "",
      label: "model",
      loaded: 0,
      total: Math.round(selectedDownloadQuantInfo.gb * 1_000_000_000),
      percent: 0,
      done: false,
      cancelled: false,
      error: null,
    });
    try {
      const payload = await downloadRecommendedModel(
        selectedDownloadModelInfo.id,
        selectedDownloadQuantInfo.id,
      );
      const families = sortFamilies(payload.families);
      setCatalogFamilies(families);
      setModelDownload((prev) =>
        prev
          ? { ...prev, percent: 100, done: true, cancelled: false, error: null }
          : prev,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const cancelled = /cancel/i.test(message) || /отмен/i.test(message);
      if (cancelled) {
        setModelDownload((prev) =>
          prev ? { ...prev, done: true, cancelled: true, error: null } : prev,
        );
      } else {
        setDownloadError(message);
        setModelDownload((prev) =>
          prev ? { ...prev, done: true, cancelled: false, error: message } : prev,
        );
      }
      void reloadRecommended();
    } finally {
      setDownloadBusy(false);
    }
  };

  const cancelRealDownload = async () => {
    try {
      await cancelModelDownload();
    } catch (error) {
      // If no download is running, just reset local UI.
      const message = error instanceof Error ? error.message : String(error);
      if (!/no model download/i.test(message) && !/не выполняется/i.test(message)) {
        setDownloadError(message);
      }
    } finally {
      setDownloadBusy(false);
    }
  };

  const finishRealDownload = async () => {
    const families = (await reloadRecommended()) ?? catalogFamilies;
    const family = families.find((f) => f.id === selectedDownloadModelInfo?.id);
    const quant = family?.files.find((q) => q.id === selectedDownloadQuantInfo?.id);
    if (quant?.path && quant.installed && quant.valid) {
      selectAvailableModel(quant.path);
    }
    resetDownloadState();
    setDownloadModalOpen(false);
  };

  const availableLocalModels = useMemo(() => {
    const items: Array<{ path: string; label: string; source: "catalog" | "manual" }> = [];
    const seen = new Set<string>();
    for (const family of catalogFamilies) {
      for (const quant of sortQuants(family.files)) {
        if (!quant.installed || !quant.valid || !quant.path) continue;
        const key = quant.path.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        items.push({
          path: quant.path,
          label: `${family.name} · ${quant.quant}`,
          source: "catalog",
        });
      }
    }
    const current = (settings.ggufPath ?? "").trim();
    if (current && !seen.has(current.toLowerCase())) {
      items.unshift({
        path: current,
        label: current.split(/[\\/]/).pop() || current,
        source: "manual",
      });
    }
    return items;
  }, [catalogFamilies, settings.ggufPath]);
  const localEngine = effectiveSpeechEngine === "localParakeet";
  const visibleLanguages = localEngine
    ? SPEECH_LANGUAGES.filter((item) => isParakeetLanguage(item.value))
    : SPEECH_LANGUAGES;

  return (
    <div className="settings-shell">
      <aside className="settings-sidebar">
        <div className="settings-brand" data-tauri-drag-region>
          <img
            src="/logo_full_v2.png"
            alt="Live Companion"
            className="settings-brand-logo"
            aria-hidden="true"
            data-tauri-drag-region
          />
        </div>

        <nav className="settings-nav" aria-label={t("settings.navAria")}>
          {SECTIONS.filter((item) => GROUP_1_IDS.includes(item.id)).map(
            (item) => (
              <button
                key={item.id}
                type="button"
                aria-current={section === item.id ? "page" : undefined}
                onClick={() => setSection(item.id)}
                className={`settings-nav-item${section === item.id ? " is-active" : ""}`}
              >
                <span className="settings-nav-dot" aria-hidden="true" />
                <SettingsNavIcon id={item.id} className="settings-nav-icon" />
                <span>{t(item.labelKey)}</span>
              </button>
            ),
          )}
          <div className="settings-nav-divider" aria-hidden="true" />
          {SECTIONS.filter((item) => GROUP_2_IDS.includes(item.id)).map(
            (item) => (
              <button
                key={item.id}
                type="button"
                aria-current={section === item.id ? "page" : undefined}
                onClick={() => setSection(item.id)}
                className={`settings-nav-item${section === item.id ? " is-active" : ""}`}
              >
                <span className="settings-nav-dot" aria-hidden="true" />
                <SettingsNavIcon id={item.id} className="settings-nav-icon" />
                <span>{t(item.labelKey)}</span>
              </button>
            ),
          )}
        </nav>

        <div className="settings-sidebar-footer">
          <div className="settings-footer-meta">
            <span className="settings-version">
              {appVersion
                ? t("settings.version", { version: appVersion })
                : t("settings.versionLoading")}
            </span>
            <button
              type="button"
              className="settings-footer-link"
              title={t("settings.dataFolderTitle")}
              onClick={() => {
                setDataDirError("");
                void openDataDir().catch(() =>
                  setDataDirError(t("settings.dataFolderError")),
                );
              }}
            >
              {t("settings.dataFolder")}
            </button>
          </div>
          {dataDirError && <p className="settings-error-text">{dataDirError}</p>}
        </div>
      </aside>

      <main className="settings-main settings-scroll">
        <div
          className={`settings-content${
            section === "characters" ? " is-wide" : ""
          }`}
        >
          {section === "general" && (
            <div className="settings-stack">
              {IS_PRERELEASE && (
                <Card className="settings-characters-general">
                  <div className="settings-card-toolbar">
                    <span className="settings-card-heading">
                      {t("settings.general.updates.title")}
                    </span>
                    <Button
                      variant="secondary"
                      disabled={updateBusy}
                      onClick={() => void manualUpdateCheck()}
                    >
                      {t("settings.general.updates.check")}
                    </Button>
                  </div>
                  <Helper>
                    {t("settings.general.updates.currentVersion", {
                      version: appVersion || "…",
                    })}
                  </Helper>
                  {updateInfo ? (
                    <Notice tone="error">
                      <p className="settings-notice-title">
                        {t("settings.general.updates.available", {
                          version: updateInfo.version,
                        })}
                      </p>
                      {updateInfo.notes && (
                        <p className="settings-notice-text">{updateInfo.notes}</p>
                      )}
                    </Notice>
                  ) : (
                    <Helper className="mt-2">
                      {t("settings.general.updates.upToDate")}
                    </Helper>
                  )}
                  <div className="settings-actions mt-3">
                    <Button
                      variant="danger"
                      disabled={updateBusy || !updateInfo}
                      onClick={() => void installUpdate()}
                    >
                      {t("settings.general.updates.install")}
                    </Button>
                  </div>
                  {updateNotice && <div className="mt-3"><Notice>{updateNotice}</Notice></div>}
                </Card>
              )}

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.general.appearance.title")}
                  </span>
                </div>
                <div className="settings-preference-group">
                  <div className="settings-preference-row">
                    <span className="settings-preference-label">
                      {t("settings.general.language.label")}
                    </span>
                    <Segmented
                      values={["en", "ru"] as UiLanguage[]}
                      value={uiLanguage}
                      onChange={(next) => {
                        setSettings((current) => ({ ...current, uiLanguage: next }));
                        void writeUiLanguage(next).catch((error) =>
                          console.error("Не удалось сохранить язык интерфейса", error),
                        );
                      }}
                      labels={{ en: "English", ru: "Русский" }}
                    />
                  </div>

                  <div className="settings-preference-row">
                    <span className="settings-preference-label">
                      {t("settings.general.theme.label")}
                    </span>
                    <Segmented
                      values={["light", "dark"] as Theme[]}
                      value="dark"
                      onChange={() => undefined}
                      disabled
                      labels={{
                        light: t("settings.general.theme.light"),
                        dark: t("settings.general.theme.dark"),
                      }}
                    />
                  </div>

                  <div className="settings-preference-row">
                    <span className="settings-preference-label">
                      {t("settings.general.chatAppearance.label")}
                    </span>
                    <Segmented
                      values={["default", "glass", "bubbles"] as ChatAppearance[]}
                      value={settings.chatAppearance ?? "default"}
                      onChange={(next) => void updateSettings({ chatAppearance: next })}
                      labels={{
                        default: t("settings.general.chatAppearance.default"),
                        glass: t("settings.general.chatAppearance.glass"),
                        bubbles: t("settings.general.chatAppearance.bubbles"),
                      }}
                    />
                  </div>

                  <div className="settings-preference-row">
                    <span className="settings-preference-label">
                      {t("settings.general.navbarVisibility.label")}
                    </span>
                    <Segmented
                      values={["always", "hover", "hidden"] as NavbarVisibility[]}
                      value="always"
                      onChange={() => undefined}
                      disabled
                      labels={{
                        always: t("settings.general.navbarVisibility.always"),
                        hover: t("settings.general.navbarVisibility.hover"),
                        hidden: t("settings.general.navbarVisibility.hidden"),
                      }}
                    />
                  </div>

                  <div className="settings-preference-row is-stacked">
                    <span className="settings-preference-label">
                      {t("settings.general.navbarButtons.label")}
                    </span>
                    <div className="settings-toggle-grid">
                      {NAVBAR_BUTTONS.map((button) => {
                        const locked = isLockedNavbarButton(button.id);
                        const checked = isNavbarButtonVisible(
                          button.id,
                          settings.hiddenNavbarButtons ?? [],
                        );
                        return (
                          <label
                            key={button.id}
                            className={`settings-check-row${locked ? " is-disabled" : ""}`}
                          >
                            <input
                              type="checkbox"
                              className="settings-checkbox"
                              checked={checked}
                              disabled={locked}
                              onChange={(event) =>
                                toggleNavbarButton(button.id, event.target.checked)
                              }
                            />
                            <span>{t(button.labelKey)}</span>
                            {locked && (
                              <span className="settings-note">
                                {t("settings.general.navbarButtons.locked")}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="settings-divider" />

                <div className="settings-toggle-list">
                  <div>
                    <ToggleRow
                      label={t("settings.general.systemAudio.label")}
                      description={t("settings.general.systemAudio.description")}
                      checked={false}
                      disabled
                      onChange={() => undefined}
                    />
                    {!systemAudioSupported ? (
                      <Helper className="mt-2">
                        {t("settings.general.systemAudio.unsupported")}
                      </Helper>
                    ) : settings.systemAudioDance ? (
                      <Notice
                        tone={
                          systemAudioState?.error ||
                          (systemAudioState?.running &&
                            Date.now() - systemAudioChunkAtRef.current > 8000)
                            ? "error"
                            : "neutral"
                        }
                      >
                        {systemAudioState?.error
                          ? t("settings.general.systemAudio.error", {
                              error: systemAudioState.error,
                            })
                          : systemAudioState?.running &&
                              Date.now() - systemAudioChunkAtRef.current > 8000
                            ? t("settings.general.systemAudio.notReceiving")
                            : systemAudioState?.running
                              ? t("settings.general.systemAudio.connected", {
                                  chunks: systemAudioState.chunks,
                                })
                              : t("settings.general.systemAudio.connecting")}
                      </Notice>
                    ) : null}
                  </div>
                  <ToggleRow
                    label={t("settings.general.manualMusic.label")}
                    description={t("settings.general.manualMusic.description")}
                    checked={false}
                    disabled
                    onChange={() => undefined}
                  />
                </div>
              </Card>

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.general.notifications.title")}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {notificationState && (
                    <StatusChip
                      tone={
                        notificationState === "granted"
                          ? "success"
                          : notificationState === "denied" ||
                              notificationState === "unsupported"
                            ? "error"
                            : "warning"
                      }
                    >
                      {t(NOTIFICATION_STATUS_KEYS[notificationState])}
                    </StatusChip>
                  )}
                  <Button
                    onClick={() => void enableNotifications()}
                    disabled={
                      notificationBusy ||
                      notificationState === "granted" ||
                      notificationState === "unsupported"
                    }
                  >
                    {t("settings.general.notifications.enable")}
                  </Button>
                  <Button
                    onClick={() => void testNotification()}
                    disabled={notificationBusy}
                  >
                    {t("settings.general.notifications.test")}
                  </Button>
                </div>
                <Helper className="mt-2">
                  {t("settings.general.notifications.helper")}
                </Helper>
                {notificationNotice && (
                  <div className="mt-3">
                    <Notice tone={notificationNotice.tone}>
                      {notificationNotice.text}
                    </Notice>
                  </div>
                )}
              </Card>

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.general.startup.title")}
                  </span>
                </div>
                <div className="settings-toggle-list">
                  <ToggleRow
                    label={t("settings.general.startup.launchAtLogin.label")}
                    description={t(
                      "settings.general.startup.launchAtLogin.description",
                    )}
                    checked={settings.launchAtLogin ?? false}
                    onChange={(value) => void updateSettings({ launchAtLogin: value })}
                  />
                  <ToggleRow
                    label={t("settings.general.startup.startWithChat.label")}
                    description={t(
                      "settings.general.startup.startWithChat.description",
                    )}
                    checked={settings.startWithChat ?? false}
                    onChange={(value) => void updateSettings({ startWithChat: value })}
                  />
                  <ToggleRow
                    label={t("settings.general.startup.startWithModel.label")}
                    description={t(
                      "settings.general.startup.startWithModel.description",
                    )}
                    checked={settings.startWithModel ?? false}
                    onChange={(value) =>
                      void updateSettings(
                        value
                          ? { startWithModel: true, startLocalModel: false }
                          : { startWithModel: false },
                      )
                    }
                  />
                  <ToggleRow
                    label={t("settings.general.startup.startLocalModel.label")}
                    description={t(
                      "settings.general.startup.startLocalModel.description",
                    )}
                    checked={settings.startLocalModel ?? false}
                    onChange={(value) =>
                      void updateSettings(
                        value
                          ? { startLocalModel: true, startWithModel: false }
                          : { startLocalModel: false },
                      )
                    }
                  />
                </div>
              </Card>
            </div>
          )}

          {section === "model" && (
            <div className="settings-stack">
              <Card className="settings-characters-general">
                <div className="settings-subview-stack">
                  <div
                    className={`settings-subview${!modelAdvanced ? " is-active" : ""}`}
                    aria-hidden={modelAdvanced}
                  >
                    <div className="settings-card-toolbar">
                      <span className="settings-card-heading">
                        {t("settings.model.local.title")}
                      </span>
                    </div>

                    <div className="settings-subhead">
                      {t("settings.model.local.available")}
                    </div>
                    <FieldLabel>{t("settings.model.local.availableModel")}</FieldLabel>
                    <select
                      value={settings.ggufPath ?? ""}
                      onChange={(event) => void selectAvailableModel(event.target.value)}
                      className="settings-select"
                    >
                      <option value="">{t("settings.model.local.noFile")}</option>
                      {availableLocalModels.map((model) => (
                        <option key={model.path} value={model.path}>
                          {model.label}
                        </option>
                      ))}
                      {settings.ggufPath &&
                        !availableLocalModels.some((m) => m.path === settings.ggufPath) && (
                          <option value={settings.ggufPath}>{fileName}</option>
                        )}
                    </select>
                    {settings.ggufPath ? (
                      <Helper tone={ggufExists ? "success" : ggufExists === false ? "error" : "muted"} className="mt-2">
                        {ggufExists
                          ? t("settings.model.local.fileFound")
                          : ggufExists === false
                            ? t("settings.model.local.fileMissing")
                            : t("settings.model.local.customPath")}
                      </Helper>
                    ) : (
                      <Helper className="mt-2">{t("settings.model.local.noFile")}</Helper>
                    )}

                    <div className="settings-divider" />

                    <div className="settings-subhead">
                      {t("settings.model.local.addModel")}
                    </div>
                    <div className="settings-actions">
                      <Button
                        variant="primary"
                        onClick={() => {
                          resetDownloadState();
                          setDownloadModalOpen(true);
                          void reloadRecommended();
                        }}
                      >
                        {t("settings.model.local.download")}
                      </Button>
                      <Button onClick={() => void pickGguf()}>
                        {t("settings.model.local.addFile")}
                      </Button>
                    </div>
                    <Helper className="mt-2">{t("settings.model.local.addModelHint")}</Helper>

                    <div className="settings-divider" />

                    <Button onClick={() => setModelAdvanced(true)}>
                      {t("settings.model.local.advanced")}
                    </Button>
                  </div>

                  <div
                    className={`settings-subview${modelAdvanced ? " is-active" : ""}`}
                    aria-hidden={!modelAdvanced}
                  >
                    <div className="settings-card-toolbar">
                      <span className="settings-card-heading">
                        {t("settings.model.local.advanced")}
                      </span>
                      <Button variant="ghost" onClick={() => setModelAdvanced(false)}>
                        {t("common.back")}
                      </Button>
                    </div>

                    <FieldLabel>{t("settings.model.local.availableModel")}</FieldLabel>
                    <select
                      value={settings.ggufPath ?? ""}
                      onChange={(event) => selectAvailableModel(event.target.value)}
                      className="settings-select"
                    >
                      <option value="">{t("settings.model.local.noFile")}</option>
                      {availableLocalModels.map((model) => (
                        <option key={model.path} value={model.path}>
                          {model.label}
                        </option>
                      ))}
                      {settings.ggufPath &&
                        !availableLocalModels.some((m) => m.path === settings.ggufPath) && (
                          <option value={settings.ggufPath}>{fileName}</option>
                        )}
                    </select>
                    <Helper className="mt-2">{t("settings.model.local.sampling.hint")}</Helper>

                    <div className="settings-divider" />

                    <FieldLabel>{t("settings.model.local.port")}</FieldLabel>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={settings.port}
                      onChange={(event) => {
                        const port = clamp(Number(event.target.value) || 8081, 1024, 65535);
                        if (port === settings.speech.sttPort || port === settings.tts.port) {
                          setModelNotice(t("settings.model.local.portConflict"));
                          return;
                        }
                        setModelNotice("");
                        void updateSettings({ port });
                      }}
                      className="settings-input is-narrow"
                    />
                    {settings.port === settings.speech.sttPort || settings.port === settings.tts.port ? (
                      <Helper tone="error" className="mt-2">
                        {t("settings.model.local.portConflict")}
                      </Helper>
                    ) : null}

                    <div className="settings-divider" />

                    <FieldLabel>{t("settings.model.local.reasoning")}</FieldLabel>
                    <Segmented<Reasoning>
                      values={["off", "low", "medium", "high", "xhigh"]}
                      value={settings.reasoning ?? "off"}
                      onChange={(value) => void updateSettings({ reasoning: value })}
                      labels={{
                        off: t("settings.model.local.reasoning.off"),
                        low: t("settings.model.local.reasoning.low"),
                        medium: t("settings.model.local.reasoning.medium"),
                        high: t("settings.model.local.reasoning.high"),
                        xhigh: t("settings.model.local.reasoning.xhigh"),
                      }}
                    />

                    <div className="settings-divider" />

                    <div className="settings-card-toolbar">
                      <span className="settings-subhead">
                        {t("settings.model.local.sampling.title")}
                      </span>
                      <Button
                        variant="ghost"
                        disabled={!settings.ggufPath.trim()}
                        onClick={() => {
                          const path = settings.ggufPath.trim();
                          if (!path) return;
                          const defaults = resolveSamplingDefaultsForPath(path);
                          void updateSettings({
                            localModelSamplingByPath: {
                              ...(settings.localModelSamplingByPath ?? {}),
                              [path]: defaults,
                            },
                          });
                        }}
                      >
                        {t("settings.model.local.sampling.reset")}
                      </Button>
                    </div>
                    <Helper className="mt-2">{t("settings.model.local.sampling.hint")}</Helper>
                    {!settings.ggufPath.trim() ? (
                      <Helper className="mt-2">{t("settings.model.local.sampling.noModel")}</Helper>
                    ) : null}
                    {(() => {
                      const modelPath = settings.ggufPath.trim();
                      const samplingEnabled = Boolean(modelPath);
                      const sampling = samplingEnabled
                        ? normalizeLocalLlmSamplingSettings(
                            (settings.localModelSamplingByPath ?? {})[modelPath] ??
                              resolveSamplingDefaultsForPath(modelPath),
                          )
                        : { ...DEFAULT_LOCAL_LLM_SAMPLING };
                      const setSampling = (patch: Partial<LocalLlmSamplingSettings>) => {
                        if (!modelPath) return;
                        const next = normalizeLocalLlmSamplingSettings({ ...sampling, ...patch });
                        void updateSettings({
                          localModelSamplingByPath: {
                            ...(settings.localModelSamplingByPath ?? {}),
                            [modelPath]: next,
                          },
                        });
                      };
                      return (
                        <div className="settings-sampling-grid mt-3">
                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.temperature")}</FieldLabel>
                            <input
                              type="number"
                              min={0}
                              max={2}
                              step={0.05}
                              value={sampling.temperature}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ temperature: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.topP")}</FieldLabel>
                            <input
                              type="number"
                              min={0}
                              max={1}
                              step={0.05}
                              value={sampling.topP}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ topP: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.topK")}</FieldLabel>
                            <input
                              type="number"
                              min={0}
                              max={256}
                              step={1}
                              value={sampling.topK}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ topK: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.minP")}</FieldLabel>
                            <input
                              type="number"
                              min={0}
                              max={1}
                              step={0.01}
                              value={sampling.minP}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ minP: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.repeatPenalty")}</FieldLabel>
                            <input
                              type="number"
                              min={0}
                              max={2}
                              step={0.05}
                              value={sampling.repeatPenalty}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ repeatPenalty: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.repeatLastN")}</FieldLabel>
                            <input
                              type="number"
                              min={0}
                              max={4096}
                              step={1}
                              value={sampling.repeatLastN}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ repeatLastN: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.presencePenalty")}</FieldLabel>
                            <input
                              type="number"
                              min={-2}
                              max={2}
                              step={0.05}
                              value={sampling.presencePenalty}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ presencePenalty: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.frequencyPenalty")}</FieldLabel>
                            <input
                              type="number"
                              min={-2}
                              max={2}
                              step={0.05}
                              value={sampling.frequencyPenalty}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ frequencyPenalty: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.maxTokens")}</FieldLabel>
                            <input
                              type="number"
                              min={0}
                              max={32768}
                              step={1}
                              value={sampling.maxTokens}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ maxTokens: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>

                          <div className="settings-field-stack">
                            <FieldLabel>{t("settings.model.local.sampling.seed")}</FieldLabel>
                            <input
                              type="number"
                              min={-1}
                              max={2147483647}
                              step={1}
                              value={sampling.seed}
                              disabled={!samplingEnabled}
                              onChange={(e) => setSampling({ seed: Number(e.target.value) })}
                              className="settings-input"
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </Card>

              {downloadModalOpen && (
                <div
                  className="settings-modal-backdrop settings-model-download-backdrop"
                  role="presentation"
                  onClick={(event) => {
                    if (event.target === event.currentTarget && !downloadBusy) setDownloadModalOpen(false);
                  }}
                >
                  <div className="settings-model-download-layout">
                    <div
                      className="settings-modal settings-model-download-modal"
                      role="dialog"
                      aria-modal="true"
                      aria-label={t("settings.model.local.downloadTitle")}
                    >
                      <div className="settings-modal-head">
                        <span className="settings-modal-title">
                          {t("settings.model.local.downloadTitle")}
                        </span>
                        <Button variant="ghost" disabled={downloadBusy} onClick={() => setDownloadModalOpen(false)}>
                          {t("common.close")}
                        </Button>
                      </div>

                      <div className="settings-model-download-list" role="listbox" aria-label={t("settings.model.local.available")}>
                      {filteredDownloadModels.length === 0 ? (
                        <Helper>{t("settings.model.local.noModelsMatch")}</Helper>
                      ) : (
                        filteredDownloadModels.map((model) => {
                          const selected = selectedDownloadModel === model.id;
                          const locked = downloadUiStatus === "downloading";
                          const hasInstalled = model.quants.some((q) => q.installed && q.valid);
                          return (
                            <button
                              key={model.id}
                              type="button"
                              role="option"
                              aria-selected={selected}
                              aria-disabled={locked}
                              className={`settings-model-download-item${selected ? " is-selected" : ""}${locked ? " is-disabled" : ""}`}
                              onClick={() => {
                                if (locked) return;
                                setSelectedDownloadModel(model.id);
                                const defaultQuant =
                                  model.quants.find((q) => q.id === "q4_k_m") ?? model.quants[0] ?? null;
                                setSelectedDownloadQuant(defaultQuant?.id ?? null);
                                resetDownloadState();
                              }}
                            >
                              <span className="settings-model-download-item-name">{model.name}</span>
                              <span className="settings-model-download-item-meta">
                                {model.family} · {model.sizeB}B{hasInstalled ? " · ✓" : ""}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="settings-model-download-section">
                      <div className="settings-model-download-quants" role="radiogroup" aria-label={t("settings.model.local.quantization")}>
                        {(selectedDownloadModelInfo?.quants ?? [
                          { id: "placeholder-q4", label: "Q4_K_M", gb: 0, installed: false, valid: false, path: "" },
                          { id: "placeholder-q5", label: "Q5_K_M", gb: 0, installed: false, valid: false, path: "" },
                          { id: "placeholder-q8", label: "Q8_0", gb: 0, installed: false, valid: false, path: "" },
                        ]).map((quant) => {
                          const checked = selectedDownloadQuant === quant.id;
                          const disabled = !selectedDownloadModelInfo || downloadUiStatus === "downloading";
                          const isInstalled = "installed" in quant && quant.installed && "valid" in quant && quant.valid;
                          return (
                            <label
                              key={quant.id}
                              className={`settings-model-download-quant${checked ? " is-selected" : ""}${disabled ? " is-disabled" : ""}`}
                              aria-disabled={disabled}
                              title={isInstalled ? t("settings.model.local.fileFound") : undefined}
                            >
                              <input
                                type="radio"
                                name="download-quant"
                                className="settings-model-download-radio"
                                checked={checked}
                                disabled={disabled}
                                onChange={() => {
                                  if (disabled) return;
                                  setSelectedDownloadQuant(quant.id);
                                  resetDownloadState();
                                }}
                              />
                              <span className="settings-model-download-quant-label">
                                {quant.label}{isInstalled ? " ✓" : ""}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {downloadError ? <Helper tone="error">{downloadError}</Helper> : null}

                    <div className="settings-model-download-footer">
                      <div className="settings-model-download-summary">
                        <span className="settings-model-download-summary-label">
                          {t("settings.model.local.totalSize")}
                        </span>
                        {downloadUiStatus !== "idle" ? (
                          <div className="settings-model-download-progress-wrap">
                            <div className="settings-progress settings-model-download-progress">
                              <div
                                className="settings-progress-fill"
                                style={{ width: `${downloadUiProgress ?? 0}%` }}
                              />
                            </div>
                            <span className="settings-model-download-progress-text">
                              {downloadUiProgress ?? 0}%
                            </span>
                          </div>
                        ) : (
                          <span className="settings-model-download-summary-value">
                            {selectedDownloadQuantInfo ? `${selectedDownloadQuantInfo.gb.toFixed(2)} GB` : "—"}
                          </span>
                        )}
                      </div>
                      <Button
                        variant={downloadUiStatus === "downloading" ? "secondary" : "primary"}
                        disabled={downloadUiStatus === "idle" && (!selectedDownloadModelInfo || !selectedDownloadQuantInfo)}
                        onClick={() => {
                          if (downloadUiStatus === "downloading") {
                            void cancelRealDownload();
                            return;
                          }
                          if (downloadUiStatus === "done") {
                            void finishRealDownload();
                            return;
                          }
                          void startRealDownload();
                        }}
                      >
                        {downloadUiStatus === "downloading"
                          ? t("common.cancel")
                          : downloadUiStatus === "done"
                            ? t("common.done")
                            : t("settings.model.local.download")}
                      </Button>
                    </div>
                    </div>

                    <div className="settings-model-download-side">
                      <aside className="settings-modal settings-model-download-filters-panel" aria-label={t("settings.model.local.filters")}>
                        <div className="settings-model-download-filters-head">
                          <span className="settings-subhead settings-model-download-filter-label">
                            {t("settings.model.local.filters")}
                          </span>
                        </div>

                        <div className="settings-model-download-filter-block">
                          <div className="settings-model-download-filter-row">
                            <span className="settings-label settings-model-download-size-caption">
                              {t("settings.model.local.maxSize")}
                            </span>
                            <span className="settings-model-download-size-value">≤ {downloadSizeMax}B</span>
                          </div>
                          <input
                            type="range"
                            min={4}
                            max={30}
                            step={1}
                            value={downloadSizeMax}
                            onChange={(e) => {
                              setDownloadSizeMax(Number(e.target.value));
                            }}
                            className="settings-range settings-model-download-range"
                            aria-label={t("settings.model.local.maxSize")}
                          />
                        </div>

                        <div className="settings-model-download-filter-block">
                          <label className="settings-label settings-model-download-size-caption" htmlFor="download-family-select">
                            {t("settings.model.local.family")}
                          </label>
                          <select
                            id="download-family-select"
                            className="settings-select"
                            value={downloadFamily}
                            onChange={(e) => setDownloadFamily(e.target.value)}
                          >
                            <option value="all">{t("settings.model.local.allFamilies")}</option>
                            {downloadFamilies.map((family) => (
                              <option key={family} value={family}>
                                {family}
                              </option>
                            ))}
                          </select>
                        </div>

                        <label className="settings-model-download-checkbox">
                          <input
                            type="checkbox"
                            className="settings-model-download-checkbox-input"
                            checked={downloadUncensoredOnly}
                            onChange={(e) => {
                              setDownloadUncensoredOnly(e.target.checked);
                              setSelectedDownloadModel(null);
                              setSelectedDownloadQuant(null);
                              resetDownloadState();
                            }}
                          />
                          <span className="settings-model-download-checkbox-label">
                            {t("settings.model.local.uncensoredOnly")}
                          </span>
                        </label>

                        <Helper className="settings-model-download-note">
                          {selectedDownloadModelInfo?.description ?? t("settings.model.local.downloadHint")}
                        </Helper>
                      </aside>

                      <Button
                        className="settings-model-download-model-page"
                        variant="secondary"
                        disabled={!selectedDownloadModelInfo}
                        onClick={() => {
                          const url = selectedDownloadModelInfo?.hfUrl;
                          if (!url) return;
                          window.open(url, "_blank", "noopener,noreferrer");
                        }}
                      >
                        {t("settings.model.local.modelPage")}
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {section === "api" && (
            <div className="settings-stack">
              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.model.api.title")}
                  </span>
                </div>
                <FieldLabel>{t("settings.model.api.preset")}</FieldLabel>
                <select
                  value=""
                  onChange={(event) => {
                    const preset = API_PRESETS.find(
                      (item) => item.label === event.target.value,
                    );
                    if (!preset) return;
                    void updateApi({ baseUrl: preset.baseUrl, model: preset.model });
                    setApiModels([]);
                    setApiNotice("");
                  }}
                  className="settings-select"
                >
                  <option value="">{t("settings.model.api.presetPlaceholder")}</option>
                  {API_PRESETS.map((item) => (
                    <option key={item.label} value={item.label}>
                      {item.labelKey ? t(item.labelKey) : item.label}
                    </option>
                  ))}
                </select>

                <div className="settings-divider" />

                <FieldLabel>Base URL</FieldLabel>
                <input
                  value={settings.api?.baseUrl ?? ""}
                  onChange={(event) => void updateApi({ baseUrl: event.target.value })}
                  placeholder="https://api.openai.com/v1"
                  className="settings-input"
                />
                <Helper className="mt-1">
                  {t("settings.model.api.baseUrlSuffix")}
                </Helper>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.model.api.model")}</FieldLabel>
                {apiModels.length > 0 && (
                  <select
                    value=""
                    onChange={(event) => {
                      if (event.target.value) void updateApi({ model: event.target.value });
                    }}
                    className="settings-select mb-2"
                  >
                    <option value="">{t("settings.model.api.modelPlaceholder")}</option>
                    {apiModels.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  value={settings.api?.model ?? ""}
                  onChange={(event) => void updateApi({ model: event.target.value })}
                  placeholder="gpt-4o-mini"
                  className="settings-input"
                />

                <div className="settings-divider" />

                <FieldLabel>{t("settings.model.api.key")}</FieldLabel>
                <div className="settings-field-row">
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={settings.api?.apiKey ?? ""}
                    onChange={(event) => void updateApi({ apiKey: event.target.value })}
                    placeholder="sk-…"
                    className="settings-input"
                  />
                  <Button onClick={() => setShowApiKey((value) => !value)}>
                    {showApiKey
                      ? t("settings.model.api.hide")
                      : t("settings.model.api.show")}
                  </Button>
                </div>
                <Helper className="mt-1">
                  {t("settings.model.api.keyHelper")}
                </Helper>

                <div className="settings-actions mt-4">
                  <Button
                    variant="primary"
                    disabled={
                      apiBusy ||
                      !settings.api?.baseUrl?.trim() ||
                      !settings.api?.model?.trim()
                    }
                    onClick={() => void runApiCheck(false)}
                  >
                    {t("settings.model.api.test")}
                  </Button>
                  <Button
                    disabled={apiBusy || !settings.api?.baseUrl?.trim()}
                    onClick={() => void runApiCheck(true)}
                  >
                    {t("settings.model.api.fetchModels")}
                  </Button>
                </div>
                {apiNotice && (
                  <Notice
                    tone={
                      apiNotice.startsWith(t("common.error"))
                        ? "error"
                        : "success"
                    }
                  >
                    {apiNotice}
                  </Notice>
                )}

                <div className="settings-divider" />

                <ToggleRow
                  label={t("settings.model.api.vision")}
                  description={t("settings.model.api.visionDescription")}
                  checked={settings.apiVision ?? false}
                  onChange={(value) => void updateSettings({ apiVision: value })}
                />
              </Card>
            </div>
          )}

          {section === "vrm" && (
            <div className="settings-stack">
              <Card className="settings-characters-appearance settings-vrm-library">
                <input
                  ref={vrmFileInputRef}
                  type="file"
                  accept=".vrm"
                  multiple
                  className="hidden"
                  onChange={addVrmModels}
                />

                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">{t("settings.vrm.title")}</span>
                  <Button onClick={() => vrmFileInputRef.current?.click()}>
                    <UploadIcon className="settings-button-icon" />
                    {t("common.upload")}
                  </Button>
                </div>

                {previewProgress && (
                  <Helper>
                    {t("settings.vrm.preparing", {
                      done: previewProgress.done,
                      total: previewProgress.total,
                    })}
                  </Helper>
                )}
                {modelNotice && <Notice>{modelNotice}</Notice>}

                <div
                  className="settings-background-grid settings-model-picker"
                  role="group"
                  aria-label={t("settings.vrm.title")}
                >
                  {Array.from(new Set([DEFAULT_MODEL_ID, ...customModels])).map((name) => {
                    const builtin = name === DEFAULT_MODEL_ID;
                    const label = builtin
                      ? t("settings.vrm.builtin")
                      : name.replace(/\.vrm$/i, "");
                    const preview = previews[name];
                    const error = previewErrors[name];
                    return (
                      <div className="settings-background-tile" key={name}>
                        <div className="settings-background-image">
                          {preview ? (
                            <img
                              src={preview}
                              alt=""
                              draggable={false}
                              className="settings-media-image is-contain"
                            />
                          ) : (
                            <span className="settings-media-placeholder">
                              {previewProgress
                                ? t("settings.vrm.rendering")
                                : t("settings.vrm.noPreview")}
                            </span>
                          )}
                        </div>
                        <span className="settings-background-label" title={label}>
                          {label}
                        </span>
                        {error && (
                          <button
                            type="button"
                            onClick={() => void regeneratePreview(name)}
                            className="settings-media-badge settings-vrm-retry"
                            title={error}
                          >
                            {t("common.retry")}
                          </button>
                        )}
                        {!builtin && (
                          <div className="settings-vrm-actions">
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingModel(name);
                                setRenameDraft(label);
                              }}
                              className="settings-vrm-action"
                              aria-label={t("settings.vrm.renameTitle")}
                              title={t("settings.vrm.renameTitle")}
                            >
                              <EditIcon className="settings-vrm-action-icon" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeVrmModel(name)}
                              className="settings-vrm-action is-danger"
                              aria-label={t("settings.vrm.confirmDelete", { name: label })}
                              title={t("common.delete")}
                            >
                              <TrashIcon className="settings-vrm-action-icon" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {customModels.length === 0 && (
                  <Helper className="mt-2">{t("settings.vrm.empty")}</Helper>
                )}
              </Card>
            </div>
          )}

          {section === "backgrounds" && (
            <div className="settings-stack">
              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.backgrounds.title")}
                  </span>
                  <Button onClick={() => backgroundFileInputRef.current?.click()}>
                    {t("common.upload")}
                  </Button>
                </div>
                <input
                  ref={backgroundFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleBackgroundFileChange}
                />
                {backgroundNotice && <Notice>{backgroundNotice}</Notice>}

                <div className="settings-media-grid">
                  {backgrounds.map((item) => {
                    const usage = Object.values(charBackgrounds).filter((state) =>
                      state.attachedIds.includes(item.id),
                    ).length;
                    const url = backgroundUrls[item.id];
                    return (
                      <div className="settings-media-card" key={item.id}>
                        <div className="settings-media-preview">
                          {url ? (
                            <img
                              src={url}
                              alt={item.name}
                              draggable={false}
                              className="settings-media-image"
                            />
                          ) : (
                            <div className="settings-media-placeholder">
                              {t("common.loading")}
                            </div>
                          )}
                          {usage > 0 && (
                            <span className="settings-media-badge">
                              {t("common.usage", { count: usage })}
                            </span>
                          )}
                        </div>
                        <div className="settings-media-footer">
                          {renamingBackground === item.id ? (
                            <>
                              <input
                                autoFocus
                                value={backgroundRenameDraft}
                                onChange={(event) =>
                                  setBackgroundRenameDraft(event.target.value)
                                }
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") void commitBackgroundRename(item.id);
                                  if (event.key === "Escape") setRenamingBackground(null);
                                }}
                                className="settings-input is-compact"
                              />
                              <div className="settings-mini-actions">
                                <Button
                                  variant="secondary"
                                  onClick={() => void commitBackgroundRename(item.id)}
                                >
                                  {t("common.ok")}
                                </Button>
                                <Button
                                  variant="ghost"
                                  onClick={() => setRenamingBackground(null)}
                                >
                                  {t("common.cancel")}
                                </Button>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="settings-media-name" title={item.name}>
                                {item.name || t("common.unnamed")}
                              </div>
                              <div className="settings-mini-actions">
                                <Button
                                  variant="ghost"
                                  onClick={() => {
                                    setRenamingBackground(item.id);
                                    setBackgroundRenameDraft(item.name);
                                  }}
                                >
                                  {t("common.name")}
                                </Button>
                                <Button
                                  variant="danger"
                                  onClick={() => void removeBackground(item)}
                                >
                                  {t("common.delete")}
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {backgrounds.length === 0 && (
                  <Notice>{t("settings.backgrounds.empty")}</Notice>
                )}
              </Card>
            </div>
          )}

          {section === "characters" && (
            <div className="settings-stack">
              <Card className="settings-characters-panel">
                <div className="settings-character-strip">
                  {characters.map((character) => (
                    <button
                      key={character.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(character.id);
                        setAvatarError("");
                        setChatNotice("");
                      }}
                      className={`settings-character-chip${
                        selectedId === character.id ? " is-active" : ""
                      }`}
                      title={character.name}
                    >
                      <span className="settings-character-avatar">
                        {character.avatar ? (
                          <img
                            src={character.avatar}
                            alt=""
                            draggable={false}
                            className="settings-media-image"
                          />
                        ) : (
                          <span className="settings-character-initial">
                            {character.name.slice(0, 1).toUpperCase() || "?"}
                          </span>
                        )}
                      </span>
                      <span className="settings-character-name">{character.name}</span>
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={addCharacter}
                    className="settings-character-chip is-add"
                  >
                    <span className="settings-character-avatar">
                      <svg
                        className="settings-character-add"
                        width="48"
                        height="48"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        aria-hidden="true"
                      >
                        <circle
                          cx="12"
                          cy="8"
                          r="4"
                          fill="currentColor"
                          fillOpacity="0.25"
                        />
                        <path
                          d="M12 13C8.33033 13 5.32016 15.4204 5.02395 18.5004C4.99752 18.7753 5.22389 19 5.50003 19H18.5C18.7762 19 19.0025 18.7753 18.9761 18.5004C18.6799 15.4204 15.6697 13 12 13Z"
                          fill="currentColor"
                          fillOpacity="0.25"
                          fillRule="evenodd"
                          clipRule="evenodd"
                        />
                        <path
                          d="M18.5 13.5V19.5"
                          stroke="currentColor"
                          strokeLinecap="round"
                        />
                        <path
                          d="M15.5 16.5H21.5"
                          stroke="currentColor"
                          strokeLinecap="round"
                        />
                      </svg>
                    </span>
                    <span className="settings-character-name">
                      {t("common.add")}
                    </span>
                  </button>
                </div>
              </Card>

              {selected && (
                <Card className="settings-characters-general">
                  <div className="settings-general-profile">
                    <button
                      type="button"
                      className="settings-general-avatar"
                      onClick={() => avatarFileInputRef.current?.click()}
                      title={t("settings.characters.avatar")}
                    >
                      {selected.avatar ? (
                        <img
                          src={selected.avatar}
                          alt=""
                          className="settings-media-image"
                          draggable={false}
                        />
                      ) : (
                        <span className="settings-character-initial">
                          {selected.name.slice(0, 1).toUpperCase() || "?"}
                        </span>
                      )}
                      <span className="settings-general-avatar-overlay" aria-hidden="true">
                        <CameraIcon className="settings-general-avatar-icon" />
                      </span>
                    </button>

                    <div className="settings-general-fields">
                      <FieldLabel>{t("settings.characters.name")}</FieldLabel>
                      <input
                        value={selected.name}
                        onChange={(event) => updateCharacter({ name: event.target.value })}
                        className="settings-input"
                      />
                      <div className="settings-general-toggles">
                        <ToggleRow
                          label={t("settings.characters.realTime")}
                          description={t("settings.characters.realTimeDescription")}
                          checked={selected.realTime ?? true}
                          onChange={(value) => updateCharacter({ realTime: value })}
                        />
                        <ToggleRow
                          label={t("settings.characters.idle")}
                          description={t("settings.characters.idleDescription")}
                          checked={selected.idleActivity ?? true}
                          onChange={(value) => updateCharacter({ idleActivity: value })}
                        />
                        <ToggleRow
                          label={t("settings.characters.proactive")}
                          description={t("settings.characters.proactiveDescription")}
                          checked={selected.proactive ?? true}
                          onChange={(value) => {
                            updateCharacter({ proactive: value });
                            if (value) void requestNotificationAccess();
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={uploadAvatar}
                  />
                  {avatarError && <Helper tone="error">{avatarError}</Helper>}

                  <div className="settings-divider" />

                  <div className="settings-field-block">
                    <FieldLabel>{t("settings.characters.descriptionLabel")}</FieldLabel>
                    <textarea
                      value={selected.prompt}
                      onChange={(event) => updateCharacter({ prompt: event.target.value })}
                      rows={5}
                      placeholder={t("settings.characters.descriptionPlaceholder")}
                      className="settings-textarea"
                    />
                    <PromptTokenCount value={selected.prompt} />
                  </div>

                  <div className="settings-field-block">
                    <FieldLabel>{t("settings.characters.examples")}</FieldLabel>
                    <textarea
                      value={selected.examples ?? ""}
                      onChange={(event) => updateCharacter({ examples: event.target.value })}
                      rows={5}
                      placeholder={t("settings.characters.examplesPlaceholder", {
                        name: selected.name,
                      })}
                      className="settings-textarea"
                    />
                    <PromptTokenCount value={selected.examples ?? ""} />
                    <Helper className="mt-1">
                      {t("settings.characters.examplesHelper")}
                    </Helper>
                  </div>
                </Card>
              )}

              {selected && (
                <Card className="settings-characters-appearance">
                  <FieldLabel>{t("settings.characters.models")}</FieldLabel>
                  <div className="settings-background-grid settings-model-picker">
                    {Array.from(new Set([DEFAULT_MODEL_ID, ...selectedModelIds])).map(
                      (fileName) => {
                        const builtin = fileName === DEFAULT_MODEL_ID;
                        const label = builtin
                          ? t("settings.vrm.builtin")
                          : fileName.replace(/\.vrm$/i, "");
                        const active = selected.modelId === fileName;
                        const preview = previews[fileName];
                        return (
                          <div
                            key={fileName}
                            className={`settings-background-tile${active ? " is-active" : ""}`}
                          >
                            <button
                              type="button"
                              onClick={() => updateCharacter({ modelId: fileName })}
                              className="settings-background-button"
                              title={label}
                            >
                              <span className="settings-background-image">
                                {preview ? (
                                  <img
                                    src={preview}
                                    alt=""
                                    draggable={false}
                                    className="settings-media-image is-contain"
                                  />
                                ) : (
                                  <span className="settings-media-placeholder">3D</span>
                                )}
                              </span>
                              <span className="settings-background-label">{label}</span>
                              {active && (
                                <CheckRingIcon className="settings-background-check" />
                              )}
                            </button>
                            {!builtin && (
                              <button
                                type="button"
                                aria-label={t("settings.characters.detachModel", {
                                  name: label,
                                })}
                                title={t("settings.characters.detachModel", { name: label })}
                                onClick={() => toggleCharacterModel(fileName)}
                                className="settings-background-detach"
                              >
                                <CloseRoundIcon className="settings-background-detach-icon" />
                              </button>
                            )}
                          </div>
                        );
                      },
                    )}
                  </div>

                  {selectedModelIds.length === 0 && (
                    <Helper className="mt-2">{t("settings.characters.noModels")}</Helper>
                  )}

                  {availableModelIds.length > 0 && (
                    <>
                      <div className="settings-subhead is-spaced">
                        {t("settings.characters.availableModels")}
                      </div>
                      <div className="settings-background-grid settings-model-picker settings-model-picker-available">
                        {availableModelIds.map((fileName) => {
                          const label = fileName.replace(/\.vrm$/i, "");
                          const preview = previews[fileName];
                          return (
                            <div key={fileName} className="settings-background-tile">
                              <button
                                type="button"
                                onClick={() => attachAndSelectCharacterModel(fileName)}
                                className="settings-background-button"
                                title={label}
                              >
                                <span className="settings-background-image">
                                  {preview ? (
                                    <img
                                      src={preview}
                                      alt=""
                                      draggable={false}
                                      className="settings-media-image is-contain"
                                    />
                                  ) : (
                                    <span className="settings-media-placeholder">3D</span>
                                  )}
                                </span>
                                <span className="settings-background-label">{label}</span>
                                <AddBadgeIcon className="settings-model-add" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}

                  <div className="settings-divider" />

                  <FieldLabel>{t("settings.characters.backgrounds")}</FieldLabel>
                  <div className="settings-background-grid settings-model-picker">
                    <div
                      className={`settings-background-tile${
                        characterBackgroundState.activeId === DEFAULT_BACKGROUND_ID
                          ? " is-active"
                          : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => activateCharacterBackground(DEFAULT_BACKGROUND_ID)}
                        className="settings-background-button"
                        title={t("settings.characters.defaultBgTitle")}
                      >
                        <span className="settings-background-image is-default" />
                        <span className="settings-background-label">
                          {t("settings.characters.grey")}
                        </span>
                        {characterBackgroundState.activeId === DEFAULT_BACKGROUND_ID && (
                          <CheckRingIcon className="settings-background-check" />
                        )}
                      </button>
                    </div>

                    {attachedBackgrounds.map((item) => {
                      const active = characterBackgroundState.activeId === item.id;
                      const url = backgroundUrls[item.id];
                      return (
                        <div
                          key={item.id}
                          className={`settings-background-tile${active ? " is-active" : ""}`}
                        >
                          <button
                            type="button"
                            onClick={() => activateCharacterBackground(item.id)}
                            className="settings-background-button"
                            title={item.name}
                          >
                            <span className="settings-background-image">
                              {url ? (
                                <img
                                  src={url}
                                  alt=""
                                  draggable={false}
                                  className="settings-media-image"
                                />
                              ) : (
                                <span className="settings-media-placeholder">…</span>
                              )}
                            </span>
                            <span className="settings-background-label">
                              {item.name || t("settings.characters.backgroundFallback")}
                            </span>
                            {active && (
                              <CheckRingIcon className="settings-background-check" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={t("settings.characters.detachBgAria", {
                              name: item.name || item.id,
                            })}
                            title={t("settings.characters.detachBgTitle")}
                            onClick={() => toggleCharacterBackground(item.id)}
                            className="settings-background-detach"
                          >
                            <CloseRoundIcon className="settings-background-detach-icon" />
                          </button>
                        </div>
                      );
                    })}

                    {attachedBackgrounds.length === 0 && (
                      <Helper className="col-span-6">
                        {t("settings.characters.noBackgrounds")}
                      </Helper>
                    )}
                  </div>

                  {availableBackgrounds.length > 0 && (
                    <>
                      <div className="settings-subhead is-spaced">
                        {t("settings.characters.availableBackgrounds")}
                      </div>
                      <div className="settings-background-grid settings-model-picker settings-model-picker-available">
                        {availableBackgrounds.map((item) => {
                          const url = backgroundUrls[item.id];
                          const label = item.name || t("settings.characters.backgroundFallback");
                          return (
                            <div key={item.id} className="settings-background-tile">
                              <button
                                type="button"
                                onClick={() => attachAndActivateCharacterBackground(item.id)}
                                className="settings-background-button"
                                title={label}
                              >
                                <span className="settings-background-image">
                                  {url ? (
                                    <img
                                      src={url}
                                      alt=""
                                      draggable={false}
                                      className="settings-media-image"
                                    />
                                  ) : (
                                    <span className="settings-media-placeholder">…</span>
                                  )}
                                </span>
                                <span className="settings-background-label">{label}</span>
                                <AddBadgeIcon className="settings-model-add" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </Card>
              )}

              {selected && (
                <div className="settings-card settings-actions-card">
                  <div className="settings-actions">
                    <Button variant="danger" onClick={() => void clearSelectedChat()}>
                      <ChatIcon className="settings-button-icon" />
                      {t("settings.characters.clearChat")}
                    </Button>
                    <Button
                      variant="danger"
                      disabled={characters.length <= 1}
                      onClick={deleteCharacter}
                    >
                      <TrashIcon className="settings-button-icon" />
                      {t("common.delete")}
                    </Button>
                  </div>
                </div>
              )}

              {chatNotice && <Notice>{chatNotice}</Notice>}
            </div>
          )}

          {section === "persona" && (
            <div className="settings-stack">
              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.persona.title")}
                  </span>
                </div>
                <FieldLabel>{t("settings.persona.name")}</FieldLabel>
                <input
                  value={settings.persona?.name ?? ""}
                  onChange={(event) => void updatePersona({ name: event.target.value })}
                  placeholder={t("settings.persona.namePlaceholder")}
                  className="settings-input"
                />
                <Helper className="mt-1">
                  {t("settings.persona.nameHelperPrefix")}{" "}
                  <code className="settings-code">{'{{user}}'}</code>{" "}
                  {t("settings.persona.nameHelperMiddle")}{" "}
                  <code className="settings-code">User</code>.
                </Helper>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.persona.descriptionLabel")}</FieldLabel>
                <textarea
                  value={settings.persona?.description ?? ""}
                  onChange={(event) =>
                    void updatePersona({ description: event.target.value })
                  }
                  rows={8}
                  placeholder={t("settings.persona.descriptionPlaceholder")}
                  className="settings-textarea"
                />
                <PromptTokenCount value={settings.persona?.description ?? ""} />
                <Helper className="mt-1">
                  {t("settings.persona.descriptionHelper")}
                </Helper>

                <div className="settings-highlight">
                  <div className="settings-subhead">
                    {t("settings.persona.preview")}
                  </div>
                  <p className="settings-highlight-text">
                    <code className="settings-code">{'You are a good friend of {{user}}'}</code>
                    <span className="settings-arrow" aria-hidden="true">→</span>
                    <code className="settings-code">{`You are a good friend of ${personaPreviewName}`}</code>
                  </p>
                </div>
              </Card>
            </div>
          )}

          {section === "group" && (
            <div className="settings-stack">
              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.group.title")}
                  </span>
                </div>
                <FieldLabel>{t("settings.group.rules")}</FieldLabel>
                <textarea
                  value={settings.group.rules}
                  onChange={(event) => void updateGroup({ rules: event.target.value })}
                  rows={4}
                  placeholder={t("settings.group.rulesPlaceholder")}
                  className="settings-textarea"
                />
                <PromptTokenCount value={settings.group.rules} />
                <Helper className="mt-1">{t("settings.group.rulesHelper")}</Helper>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.group.length")}</FieldLabel>
                <Segmented
                  values={GROUP_LENGTHS}
                  value={settings.group.responseLength}
                  labels={groupLengthLabels}
                  onChange={(responseLength) => void updateGroup({ responseLength })}
                />

                <div className="settings-divider" />

                <div className="settings-toggle-list">
                  <ToggleRow
                    label={t("settings.group.reactions")}
                    description={t("settings.group.reactionsDescription")}
                    checked={settings.group.reactions}
                    onChange={(value) => void updateGroup({ reactions: value })}
                  />
                  <ToggleRow
                    label={t("settings.group.examples")}
                    description={t("settings.group.examplesDescription")}
                    checked={settings.group.useExamples}
                    onChange={(value) => void updateGroup({ useExamples: value })}
                  />
                </div>

                <div className="settings-divider" />

                <div className="settings-number-grid">
                  <label className="block">
                    <span className="settings-label">
                      {t("settings.group.historyDepth")}
                    </span>
                    <input
                      type="number"
                      min={4}
                      max={200}
                      value={settings.group.historyDepth}
                      onBlur={(event) =>
                        void updateGroup({
                          historyDepth: clamp(Number(event.target.value) || 24, 4, 200),
                        })
                      }
                      className="settings-input"
                    />
                  </label>
                  <label className="block">
                    <span className="settings-label">
                      {t("settings.group.summaryThreshold")}
                    </span>
                    <input
                      type="number"
                      min={25}
                      max={200}
                      value={settings.group.summaryThreshold}
                      onBlur={(event) =>
                        void updateGroup({
                          summaryThreshold: clamp(Number(event.target.value) || 32, 25, 200),
                        })
                      }
                      className="settings-input"
                    />
                  </label>
                </div>
              </Card>

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.group.historyTitle")}
                  </span>
                </div>
                {groupChats.length ? (
                  <div className="settings-history-list">
                    {groupChats.map((item) => {
                      const ids = item.key.slice("group:".length).split(":");
                      const names = ids.map(
                        (id) =>
                          characters.find((character) => character.id === id)?.name ??
                          t("settings.group.deletedCharacter"),
                      );
                      const date = item.lastAt
                        ? new Date(item.lastAt).toLocaleString(locale, {
                            day: "2-digit",
                            month: "2-digit",
                            year: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : "—";
                      return (
                        <div className="settings-history-row" key={item.key}>
                          <div className="min-w-0">
                            <p className="settings-history-name">{names.join(" + ")}</p>
                            <p className="settings-history-meta">
                              {t("settings.group.messageCount", {
                                count: item.messageCount,
                              })}{" "}
                              · {date}
                            </p>
                          </div>
                          <Button
                            variant="danger"
                            className="settings-mini"
                            onClick={() => void deleteGroupChat(item.key)}
                          >
                            {t("common.delete")}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <Helper>{t("settings.group.empty")}</Helper>
                )}
                {groupNotice && <Notice>{groupNotice}</Notice>}
              </Card>
            </div>
          )}

          {section === "memory" && (
            <div className="settings-stack">
              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.memory.title")}
                  </span>
                </div>
                <div className="settings-toggle-list">
                  <ToggleRow
                    label={t("settings.memory.autoTitle")}
                    description={t("settings.memory.autoDescription")}
                    checked={memorySettings.enabled}
                    onChange={(value) => void updateMemory({ enabled: value })}
                  />
                  <ToggleRow
                    label={t("settings.memory.useTitle")}
                    description={t("settings.memory.useDescription")}
                    checked={memorySettings.useInReplies}
                    onChange={(value) => void updateMemory({ useInReplies: value })}
                  />
                </div>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.memory.maxItems")}</FieldLabel>
                <input
                  key={memorySettings.maxItems}
                  type="number"
                  min={20}
                  max={500}
                  defaultValue={memorySettings.maxItems}
                  onBlur={(event) =>
                    void updateMemory({
                      maxItems: clamp(Number(event.target.value) || 120, 20, 500),
                    })
                  }
                  className="settings-input is-narrow"
                />
                <Helper className="mt-1">{t("settings.memory.maxItemsHelper")}</Helper>
              </Card>

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.memory.listTitle")}
                  </span>
                  <Button
                    variant="ghost"
                    className="settings-mini"
                    disabled={!memoryCharacterId || !memoryItems.length}
                    onClick={() => void forgetAllMemories()}
                  >
                    {t("settings.memory.forgetAll")}
                  </Button>
                </div>
                <FieldLabel>{t("settings.memory.character")}</FieldLabel>
                <select
                  value={memoryCharacterId ?? ""}
                  onChange={(event) => setMemoryCharacterId(event.target.value)}
                  className="settings-select"
                >
                  {characters.map((character) => (
                    <option key={character.id} value={character.id}>
                      {character.name}
                    </option>
                  ))}
                </select>
                <Helper className="mt-1">
                  {t("settings.memory.count", {
                    count: memoryItems.length,
                    max: memorySettings.maxItems,
                  })}
                </Helper>

                <div className="settings-divider" />

                {memoryLoading ? (
                  <Helper>…</Helper>
                ) : memoryError ? (
                  <Helper>{t("settings.memory.loadFailed")}</Helper>
                ) : memoryItems.length === 0 ? (
                  <Helper>{t("settings.memory.empty")}</Helper>
                ) : (
                  <div className="settings-memory-list">
                    {MEMORY_SCOPE_ORDER.map((scope) => {
                      const scoped = memoryItems.filter((item) => item.scope === scope);
                      if (!scoped.length) return null;
                      return (
                        <div key={scope} className="settings-memory-group">
                          <div className="settings-subhead">
                            {t(MEMORY_SCOPE_LABELS[scope])}
                          </div>
                          {scoped.map((item) => (
                            <div
                              key={item.id}
                              className={`settings-memory-row${item.pinned ? " is-pinned" : ""}`}
                            >
                              <input
                                value={item.text}
                                onChange={(event) =>
                                  editMemoryText(item.id, event.target.value)
                                }
                                onBlur={() => commitMemoryText(item.id)}
                                className="settings-input"
                                aria-label={t(MEMORY_SCOPE_LABELS[item.scope])}
                              />
                              <div className="settings-memory-meta">
                                <span className="settings-chip is-muted">
                                  {t(MEMORY_KIND_LABELS[item.kind])}
                                </span>
                                <span className="settings-memory-confidence">
                                  {Math.round(item.confidence * 100)}%
                                </span>
                                {item.pinned && (
                                  <span className="settings-chip is-info">
                                    {t("settings.memory.pinned")}
                                  </span>
                                )}
                                <div className="settings-mini-actions">
                                  <Button
                                    variant={item.pinned ? "primary" : "ghost"}
                                    className="settings-mini"
                                    onClick={() => toggleMemoryPin(item.id)}
                                  >
                                    {item.pinned
                                      ? t("settings.memory.unpin")
                                      : t("settings.memory.pin")}
                                  </Button>
                                  <Button
                                    variant="danger"
                                    className="settings-mini"
                                    onClick={() => removeMemoryItem(item.id)}
                                  >
                                    {t("common.delete")}
                                  </Button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                )}

                {memoryNotice && <Notice>{memoryNotice}</Notice>}
              </Card>
            </div>
          )}

          {section === "speech" && (
            <div className="settings-stack">
              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.speech.mic.title")}
                  </span>
                </div>
                <ToggleRow
                  label={t("settings.speech.mic.label")}
                  description={t("settings.speech.mic.labelDescription")}
                  checked={settings.speech.enabled}
                  onChange={(value) => void updateSpeech({ enabled: value })}
                />

                <div className="settings-divider" />

                <FieldLabel>{t("settings.speech.engine")}</FieldLabel>
                <Segmented
                  values={visibleSpeechEngines.map((item) => item.value)}
                  value={effectiveSpeechEngine}
                  labels={Object.fromEntries(
                    visibleSpeechEngines.map((item) => [
                      item.value,
                      item.labelKey ? t(item.labelKey) : (item.label ?? item.value),
                    ]),
                  )}
                  onChange={(value) => void selectEngine(value)}
                />
                <Helper className="mt-2">
                  {localEngine
                    ? t("settings.speech.engineHelperLocal")
                    : t("settings.speech.engineHelperWeb")}
                </Helper>
                {!localSpeechSupported && (
                  <Helper tone="warning" className="mt-2">
                    {t("settings.speech.engineLocalUnsupported")}
                  </Helper>
                )}

                <div className="settings-divider" />

                <FieldLabel>{t("settings.speech.language")}</FieldLabel>
                <select
                  value={settings.speech.language}
                  onChange={(event) => void updateSpeech({ language: event.target.value })}
                  className="settings-select"
                >
                  {visibleLanguages.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
                {localEngine && (
                  <Helper tone="warning" className="mt-2">
                    {t("settings.speech.parakeetNote")}
                  </Helper>
                )}

                <div className="settings-divider" />

                <div className="settings-toggle-list">
                  <ToggleRow
                    label={t("settings.speech.continuous")}
                    description={t("settings.speech.continuousDescription")}
                    checked={settings.speech.continuous}
                    onChange={(value) => void updateSpeech({ continuous: value })}
                  />
                  <ToggleRow
                    label={t("settings.speech.autoSend")}
                    description={t("settings.speech.autoSendDescription")}
                    checked={settings.speech.autoSend}
                    onChange={(value) => void updateSpeech({ autoSend: value })}
                  />
                  <ToggleRow
                    label={t("settings.speech.autoRepeat")}
                    description={t("settings.speech.autoRepeatDescription")}
                    checked={settings.speech.autoRestart}
                    onChange={(value) => void updateSpeech({ autoRestart: value })}
                  />
                  <ToggleRow
                    label={t("settings.speech.showStatus")}
                    description={t("settings.speech.showStatusDescription")}
                    checked={settings.speech.showStatus}
                    onChange={(value) => void updateSpeech({ showStatus: value })}
                  />
                </div>
              </Card>

              {localEngine && (
                <Card className="settings-characters-general">
                  <div className="settings-card-toolbar">
                    <span className="settings-card-heading">
                      {t("settings.speech.local.title")}
                    </span>
                  </div>
                  <Helper>
                    {t("settings.speech.local.runnerVersion", {
                      version: speechRuntime?.version ?? "—",
                    })}
                  </Helper>
                  <FieldLabel>{t("settings.speech.local.quant")}</FieldLabel>
                  <div className="settings-segmented is-wrap">
                    {SPEECH_QUANTS.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={settings.speech.localQuant === item.value}
                        onClick={() => void selectQuant(item.value)}
                        className={`settings-segment${
                          settings.speech.localQuant === item.value ? " is-active" : ""
                        }`}
                      >
                        {item.label} · {t(item.sizeKey)}
                      </button>
                    ))}
                  </div>
                  <Helper className="mt-2">
                    {speechModel?.exists
                      ? speechModel.valid
                        ? t("settings.speech.local.fileFound", {
                            name: speechModel.fileName,
                          })
                        : t("settings.speech.local.sizeMismatch", {
                            actual: speechModel.size,
                            expected: speechModel.expectedSize,
                          })
                      : t("settings.speech.local.notDownloaded")}
                  </Helper>
                  {speechDownload && !speechDownload.done && (
                    <div className="mt-3">
                      <div className="settings-progress">
                        <div
                          className="settings-progress-fill"
                          style={{ width: `${speechDownload.percent}%` }}
                        />
                      </div>
                      <Helper className="mt-1">
                        {speechDownload.percent}% ·{" "}
                        {Math.round(speechDownload.loaded / 1024 / 1024)} /{" "}
                        {Math.round(speechDownload.total / 1024 / 1024)}{" "}
                        {t("common.mb")}
                      </Helper>
                    </div>
                  )}
                  <div className="settings-actions mt-3">
                    <Button
                      variant="primary"
                      disabled={!!speechDownload && !speechDownload.done}
                      onClick={() => void downloadModel()}
                    >
                      {t("settings.speech.local.download")}
                    </Button>
                    {speechDownload && !speechDownload.done && (
                      <Button variant="ghost" onClick={() => void cancelSpeechDownload()}>
                        {t("common.cancel")}
                      </Button>
                    )}
                    {speechModel?.exists && (
                      <Button variant="danger" onClick={() => void removeModel()}>
                        {t("common.delete")}
                      </Button>
                    )}
                  </div>
                </Card>
              )}

              {localEngine && (
                <Card className="settings-characters-general">
                  <div className="settings-card-toolbar">
                    <span className="settings-card-heading">
                      {t("settings.speech.stt.title")}
                    </span>
                  </div>
                  <div className="settings-card-inline-head">
                    <Helper>
                      {sttState.message || t("settings.speech.stt.startingHint")}
                    </Helper>
                    <StatusChip
                      tone={
                        sttState.status === "loaded"
                          ? "success"
                          : sttState.status === "error"
                            ? "error"
                            : "neutral"
                      }
                    >
                      {sttState.status}
                    </StatusChip>
                  </div>
                  <label className="settings-inline-field">
                    <span className="settings-label">{t("settings.speech.stt.port")}</span>
                    <input
                      type="number"
                      min={1024}
                      max={65535}
                      value={settings.speech.sttPort}
                      onChange={(event) => {
                        const port = clamp(Number(event.target.value) || 8082, 1024, 65535);
                        if (port === settings.port || port === settings.tts.port) {
                          setSpeechNotice(t("settings.speech.stt.portConflict"));
                          return;
                        }
                        void updateSpeech({ sttPort: port });
                      }}
                      className="settings-input is-narrow"
                    />
                  </label>
                  <div className="settings-actions mt-3">
                    <Button variant="primary" disabled={sttBusy} onClick={() => void startStt()}>
                      {t("common.start")}
                    </Button>
                    <Button disabled={sttBusy} onClick={() => void stopStt()}>
                      {t("common.stop")}
                    </Button>
                  </div>
                </Card>
              )}

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.speech.test.title")}
                  </span>
                </div>
                <Helper>{t("settings.speech.test.hint")}</Helper>
                <div className="settings-actions mt-3">
                  <Button
                    variant="primary"
                    onClick={
                      speechTestState === "listening" ? stopSpeechTest : () => void startSpeechTest()
                    }
                  >
                    {speechTestState === "listening"
                      ? t("common.stop")
                      : t("common.check")}
                  </Button>
                  {speechTestText && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        speechTestTextRef.current = "";
                        setSpeechTestText("");
                      }}
                    >
                      {t("common.clear")}
                    </Button>
                  )}
                </div>
                {speechTestText && (
                  <div className="settings-highlight is-result">{speechTestText}</div>
                )}
                {speechTestError && <Notice tone="error">{speechTestError}</Notice>}
              </Card>

              {speechNotice && <Notice>{speechNotice}</Notice>}
              {!localEngine && (
                <Helper>{t("settings.speech.webSpeechNote")}</Helper>
              )}
            </div>
          )}

          {section === "tts" && (
            <div className="settings-stack">
              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.tts.enabled.title")}
                  </span>
                </div>
                <ToggleRow
                  label={t("settings.tts.enabled.label")}
                  description={t("settings.tts.enabled.labelDescription")}
                  checked={settings.tts.enabled}
                  onChange={(value) => void updateTts({ enabled: value })}
                />

                <div className="settings-divider" />

                <FieldLabel>{t("settings.tts.mode")}</FieldLabel>
                <div className="settings-segmented" role="group">
                  {TTS_SPEAK_MODES.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={settings.tts.speakMode === item.value}
                      onClick={() => void updateTts({ speakMode: item.value })}
                      className={`settings-segment${
                        settings.tts.speakMode === item.value ? " is-active" : ""
                      }`}
                    >
                      {t(item.labelKey)}
                    </button>
                  ))}
                </div>
                <Helper className="mt-2">{t("settings.tts.mode.helper")}</Helper>

                <div className="settings-divider" />

                <label className="settings-inline-field">
                  <span className="settings-label">{t("settings.tts.volume")}</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.tts.volume ?? 1}
                    onChange={(event) =>
                      void updateTts({ volume: clamp(Number(event.target.value), 0, 1) })
                    }
                    className="settings-input"
                  />
                </label>
              </Card>

              <Card className="settings-characters-general is-model-select">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.tts.model.title")}
                  </span>
                </div>
                {(() => {
                  const selected = ttsModelOption(settings.tts.modelId);
                  const info = ttsModels.find((model) => model.id === selected.id);
                  const installed = Boolean(info?.modelValid && info?.mmprojValid);
                  const downloading =
                    !!ttsDownload && !ttsDownload.done && ttsDownload.modelId === selected.id;
                  const busy = !!ttsDownload && !ttsDownload.done;
                  return (
                    <>
                      <TtsModelDropdown
                        models={ttsModels}
                        selectedId={settings.tts.modelId}
                        download={ttsDownload}
                        onSelect={(id) => void selectTtsModel(id)}
                      />
                      <Helper className="mt-2">
                        {t(selected.hintKey)} ·{" "}
                        {Math.round((info?.expectedSize ?? 0) / 1024 / 1024)}{" "}
                        {t("common.mb")}
                        {info?.size && !installed
                          ? ` · ${t("settings.tts.model.damaged", {
                              size: `${Math.round(info.size / 1024 / 1024)} ${t("common.mb")}`,
                            })}`
                          : ""}
                      </Helper>
                      {downloading && (
                        <div className="mt-3">
                          <div className="settings-progress">
                            <div
                              className="settings-progress-fill"
                              style={{ width: `${ttsDownload.percent}%` }}
                            />
                          </div>
                          <Helper className="mt-1">
                            {ttsDownload.file}: {ttsDownload.percent}% ·{" "}
                            {Math.round(ttsDownload.loaded / 1024 / 1024)} /{" "}
                            {Math.round(ttsDownload.total / 1024 / 1024)}{" "}
                            {t("common.mb")}
                          </Helper>
                        </div>
                      )}
                      <div className="settings-actions mt-3">
                        {!installed && (
                          <Button
                            variant="primary"
                            disabled={busy}
                            onClick={() => void downloadTts(selected.id)}
                          >
                            {t("common.download")}
                          </Button>
                        )}
                        {installed && (
                          <Button
                            variant="danger"
                            disabled={busy}
                            onClick={() => void removeTts(selected.id)}
                          >
                            {t("common.delete")}
                          </Button>
                        )}
                        {downloading && (
                          <Button variant="ghost" onClick={() => void cancelTtsDownload()}>
                            {t("common.cancel")}
                          </Button>
                        )}
                      </div>
                    </>
                  );
                })()}
              </Card>

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.tts.server.title")}
                  </span>
                </div>
                <Helper>
                  {ttsRunner?.exists
                    ? `${ttsRunner.message}${ttsRunner.version ? ` · ${ttsRunner.version}` : ""}`
                    : t("settings.tts.server.missing")}
                </Helper>
                {settings.tts.runnerPath && (
                  <div className="settings-highlight mt-3">{settings.tts.runnerPath}</div>
                )}
                {ttsDownload && !ttsDownload.done && ttsDownload.modelId === "runner" && (
                  <div className="mt-3">
                    <div className="settings-progress">
                      <div
                        className="settings-progress-fill"
                        style={{ width: `${ttsDownload.percent}%` }}
                      />
                    </div>
                    <Helper className="mt-1">
                      {ttsDownload.file}: {ttsDownload.percent}%
                    </Helper>
                  </div>
                )}
                <div className="settings-actions mt-3">
                  <Button
                    variant="primary"
                    disabled={!!ttsDownload && !ttsDownload.done}
                    onClick={() => void installTtsRunner()}
                  >
                    {t("settings.tts.server.download")}
                  </Button>
                  <Button onClick={() => void selectTtsRunner()}>
                    {t("common.choose")}
                  </Button>
                  {settings.tts.runnerPath && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        void updateTts({ runnerPath: "" });
                        void refreshTtsState();
                      }}
                    >
                      {t("settings.tts.server.reset")}
                    </Button>
                  )}
                  {ttsRunner?.exists && (
                    <Button variant="danger" onClick={() => void removeTtsRunner()}>
                      {t("common.delete")}
                    </Button>
                  )}
                  {ttsDownload && !ttsDownload.done && ttsDownload.modelId === "runner" && (
                    <Button variant="ghost" onClick={() => void cancelTtsDownload()}>
                      {t("common.cancel")}
                    </Button>
                  )}
                </div>
                {ttsRunner?.exists && !ttsRunner.supported && (
                  <Notice>{t("settings.tts.server.old")}</Notice>
                )}
              </Card>

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.tts.params.title")}
                  </span>
                </div>
                <div className="settings-stack">
                  {(() => {
                    const selected = ttsModelOption(settings.tts.modelId);
                    const selectedInfo = ttsModels.find((model) => model.id === selected.id);
                    const installed = Boolean(selectedInfo?.modelValid && selectedInfo?.mmprojValid);
                    const supportsLanguage = ttsSupportsLanguage(selected);
                    const supportsVoice = ttsSupportsVoice(selected);
                    const supportsReference = ttsSupportsReference(selected);
                    const supportsPauses = ttsSupportsPauses(selected);
                    const language = selected.languages.includes(settings.tts.language ?? "")
                      ? settings.tts.language!
                      : selected.defaultLanguage;
                    const persistedVoice = settings.tts.voice?.trim() ?? "";
                    const voiceOptions = ttsVoiceOptions(selected, ttsVoices);
                    const allVoiceOptions =
                      persistedVoice && !voiceOptions.includes(persistedVoice)
                        ? [...voiceOptions, persistedVoice]
                        : voiceOptions;
                    const voice = allVoiceOptions.includes(persistedVoice) ? persistedVoice : "";
                    const hasReference = Boolean(settings.tts.referencePath);
                    return (
                      <>
                        <TtsOptionBlock
                          title={t("settings.tts.language")}
                          badge={ttsOptionBadge({ supported: supportsLanguage, installed })}
                        >
                          {supportsLanguage ? (
                            <>
                              <select
                                value={language}
                                disabled={!installed}
                                onChange={(event) => void updateTts({ language: event.target.value })}
                                className="settings-select"
                              >
                                {selected.languages.map((value) => (
                                  <option key={value} value={value}>
                                    {LANGUAGE_LABELS[value] ?? value}
                                  </option>
                                ))}
                              </select>
                              {!installed && (
                                <Helper tone="warning" className="mt-1">
                                  {t("settings.tts.language.downloadFirst")}
                                </Helper>
                              )}
                            </>
                          ) : (
                            <Helper>{t("settings.tts.language.englishOnly")}</Helper>
                          )}
                        </TtsOptionBlock>

                        <TtsOptionBlock
                          title={t("settings.tts.voice")}
                          badge={ttsOptionBadge({
                            supported: supportsVoice,
                            installed,
                            note:
                              hasReference && supportsVoice
                                ? t("settings.tts.voice.ignored")
                                : undefined,
                          })}
                        >
                          {supportsVoice ? (
                            <>
                              <select
                                value={voice}
                                disabled={!installed || hasReference}
                                onChange={(event) => void updateTts({ voice: event.target.value })}
                                className="settings-select"
                              >
                                <option value="">
                                  {t("settings.tts.voice.default")}
                                  {selected.voice ? ` (${selected.voice})` : ""}
                                </option>
                                {allVoiceOptions.map((value) => (
                                  <option key={value} value={value}>
                                    {value}
                                  </option>
                                ))}
                              </select>
                              {hasReference && (
                                <Helper tone="warning" className="mt-1">
                                  {t("settings.tts.voice.referenceNote")}
                                </Helper>
                              )}
                              {!hasReference && ttsVoicesLoading && (
                                <Helper className="mt-1">
                                  {t("settings.tts.voice.loading")}
                                </Helper>
                              )}
                              {!hasReference &&
                                !ttsVoicesLoading &&
                                ttsVoices.length === 0 &&
                                selected.dynamicVoices && (
                                  <Helper tone="warning" className="mt-1">
                                    {t("settings.tts.voice.none")}
                                  </Helper>
                                )}
                              {!installed && (
                                <Helper tone="warning" className="mt-1">
                                  {t("settings.tts.voice.downloadFirst")}
                                </Helper>
                              )}
                            </>
                          ) : (
                            <Helper>{t("settings.tts.voice.noBuiltIn")}</Helper>
                          )}
                        </TtsOptionBlock>

                        <TtsOptionBlock
                          title={t("settings.tts.reference")}
                          badge={ttsOptionBadge({ supported: supportsReference, installed })}
                        >
                          <Helper>
                            {supportsReference
                              ? t("settings.tts.reference.helper")
                              : t("settings.tts.reference.noClone")}
                          </Helper>
                          <div className="settings-actions mt-3">
                            <Button
                              variant="primary"
                              disabled={!supportsReference || !installed}
                              onClick={() => void selectTtsReference()}
                            >
                              {t("settings.tts.reference.choose")}
                            </Button>
                            {settings.tts.referencePath && (
                              <Button
                                variant="ghost"
                                onClick={() => {
                                  setTtsReferenceNotice("");
                                  void updateTts({ referencePath: "" });
                                }}
                              >
                                {t("common.clear")}
                              </Button>
                            )}
                          </div>
                          {ttsReferenceNotice && <Notice>{ttsReferenceNotice}</Notice>}
                          {settings.tts.referencePath && (
                            <div className="settings-highlight is-result mt-3">
                              {settings.tts.referencePath}
                            </div>
                          )}
                        </TtsOptionBlock>

                        <TtsOptionBlock
                          title={t("settings.tts.pauses")}
                          badge={ttsOptionBadge({ supported: supportsPauses, installed })}
                        >
                          {supportsPauses ? (
                            <>
                              <ToggleRow
                                label={t("settings.tts.pauses.label")}
                                description={t("settings.tts.pauses.description")}
                                checked={settings.tts.compactPauses ?? true}
                                onChange={(value) => void updateTts({ compactPauses: value })}
                              />
                              <Helper className="mt-2">
                                {t("settings.tts.pauses.helper")}
                              </Helper>
                            </>
                          ) : (
                            <Helper>{t("settings.tts.pauses.none")}</Helper>
                          )}
                        </TtsOptionBlock>
                      </>
                    );
                  })()}
                </div>
              </Card>

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.tts.localServer.title")}
                  </span>
                </div>
                <div className="settings-card-inline-head">
                  <Helper>
                    {ttsState.message || t("settings.tts.localServer.hint")}
                  </Helper>
                  <StatusChip
                    tone={
                      ttsState.status === "loaded"
                        ? "success"
                        : ttsState.status === "error"
                          ? "error"
                          : "neutral"
                    }
                  >
                    {ttsState.status}
                  </StatusChip>
                </div>
                <label className="settings-inline-field">
                  <span className="settings-label">{t("settings.tts.port")}</span>
                  <input
                    type="number"
                    min={1024}
                    max={65535}
                    value={settings.tts.port || 8083}
                    onChange={(event) => {
                      const port = clamp(Number(event.target.value) || 8083, 1024, 65535);
                      if (port === settings.port || port === settings.speech.sttPort) {
                        setTtsNotice(t("settings.tts.portConflict"));
                        return;
                      }
                      void updateTts({ port });
                    }}
                    className="settings-input is-narrow"
                  />
                </label>
                <div className="settings-actions mt-3">
                  <Button variant="primary" disabled={ttsBusy} onClick={() => void startTts()}>
                    {t("common.start")}
                  </Button>
                  <Button disabled={ttsBusy} onClick={() => void stopTts()}>
                    {t("common.stop")}
                  </Button>
                </div>
              </Card>

              <Card className="settings-characters-general">
                <div className="settings-card-toolbar">
                  <span className="settings-card-heading">
                    {t("settings.tts.test.title")}
                  </span>
                </div>
                <input
                  value={ttsTestText}
                  onChange={(event) => setTtsTestText(event.target.value)}
                  className="settings-input"
                  placeholder="Hello! This is a voice test."
                />
                <div className="settings-actions mt-3">
                  <Button
                    variant="primary"
                    onClick={ttsTesting ? stopTtsTest : () => void testTts()}
                  >
                    {ttsTesting ? t("common.stop") : t("common.check")}
                  </Button>
                </div>
                {ttsNotice && <Notice>{ttsNotice}</Notice>}
              </Card>
            </div>
          )}

        </div>
      </main>

      {backgroundCropSource && (
        <div className="settings-modal-backdrop">
          <div
            ref={backgroundCropDialogRef}
            className="settings-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("settings.crop.backgroundAria")}
          >
            <div className="settings-modal-head">
              <span className="settings-modal-title">
                {t("settings.crop.backgroundTitle")}
              </span>
              <StatusChip>9:16</StatusChip>
            </div>
            <div
              className="settings-crop-frame"
              style={{ width: AVATAR_CROP_W, height: AVATAR_CROP_H }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                backgroundCropDragRef.current = {
                  x: event.clientX - backgroundCropPos.x,
                  y: event.clientY - backgroundCropPos.y,
                };
              }}
              onPointerMove={(event) => {
                if (!backgroundCropDragRef.current) return;
                setBackgroundCropPos(
                  clampBackgroundCropPos(backgroundCropZoom, {
                    x: event.clientX - backgroundCropDragRef.current.x,
                    y: event.clientY - backgroundCropDragRef.current.y,
                  }),
                );
              }}
              onPointerUp={() => {
                backgroundCropDragRef.current = null;
              }}
              onPointerCancel={() => {
                backgroundCropDragRef.current = null;
              }}
            >
              <img
                src={backgroundCropSource}
                alt=""
                draggable={false}
                className="settings-crop-image"
                style={{
                  left: (AVATAR_CROP_W - backgroundCropDisplayW) / 2 + backgroundCropPos.x,
                  top: (AVATAR_CROP_H - backgroundCropDisplayH) / 2 + backgroundCropPos.y,
                  width: backgroundCropDisplayW,
                  height: backgroundCropDisplayH,
                  maxWidth: "none",
                  maxHeight: "none",
                }}
              />
            </div>
            <label className="settings-zoom-row">
              <span className="settings-label">{t("settings.crop.scale")}</span>
              <input
                type="range"
                min="1"
                max="3"
                step="0.01"
                value={backgroundCropZoom}
                onChange={(event) => {
                  const zoom = Number(event.target.value);
                  setBackgroundCropZoom(zoom);
                  setBackgroundCropPos((pos) => clampBackgroundCropPos(zoom, pos));
                }}
                className="settings-range"
              />
            </label>
            <div className="settings-modal-actions">
              <Button variant="ghost" onClick={() => setBackgroundCropSource(null)}>
                {t("common.cancel")}
              </Button>
              <Button
                variant="primary"
                disabled={!backgroundCropSize}
                onClick={applyBackgroundCrop}
              >
                {t("common.apply")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {avatarCropSource && (
        <div className="settings-modal-backdrop">
          <div
            ref={avatarCropDialogRef}
            className="settings-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("settings.crop.avatarAria")}
          >
            <div className="settings-modal-head">
              <span className="settings-modal-title">
                {t("settings.crop.avatarTitle")}
              </span>
              <StatusChip>9:16</StatusChip>
            </div>
            <div
              className="settings-crop-frame"
              style={{ width: AVATAR_CROP_W, height: AVATAR_CROP_H }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                avatarDragRef.current = {
                  x: event.clientX - avatarCropPos.x,
                  y: event.clientY - avatarCropPos.y,
                };
              }}
              onPointerMove={(event) => {
                if (!avatarDragRef.current) return;
                setAvatarCropPos(
                  clampAvatarPos(avatarCropZoom, {
                    x: event.clientX - avatarDragRef.current.x,
                    y: event.clientY - avatarDragRef.current.y,
                  }),
                );
              }}
              onPointerUp={() => {
                avatarDragRef.current = null;
              }}
              onPointerCancel={() => {
                avatarDragRef.current = null;
              }}
            >
              <img
                src={avatarCropSource}
                alt=""
                draggable={false}
                className="settings-crop-image"
                style={{
                  left: (AVATAR_CROP_W - avatarDisplayW) / 2 + avatarCropPos.x,
                  top: (AVATAR_CROP_H - avatarDisplayH) / 2 + avatarCropPos.y,
                  width: avatarDisplayW,
                  height: avatarDisplayH,
                  maxWidth: "none",
                  maxHeight: "none",
                }}
              />
            </div>
            <label className="settings-zoom-row">
              <span className="settings-label">{t("settings.crop.scale")}</span>
              <input
                type="range"
                min="1"
                max="3"
                step="0.01"
                value={avatarCropZoom}
                onChange={(event) => {
                  const zoom = Number(event.target.value);
                  setAvatarCropZoom(zoom);
                  setAvatarCropPos((pos) => clampAvatarPos(zoom, pos));
                }}
                className="settings-range"
              />
            </label>
            {avatarError && <Notice tone="error">{avatarError}</Notice>}
            <div className="settings-modal-actions">
              <Button
                variant="ghost"
                onClick={() => {
                  setAvatarCropSource(null);
                  setAvatarError("");
                }}
              >
                {t("common.cancel")}
              </Button>
              <Button
                variant="primary"
                disabled={!avatarCropSize}
                onClick={applyAvatarCrop}
              >
                {t("common.apply")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {renamingModel && (
        <div className="settings-modal-backdrop">
          <div
            ref={renameModelDialogRef}
            className="settings-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("settings.vrm.renameTitle")}
          >
            <div className="settings-modal-head">
              <span className="settings-modal-title">
                {t("settings.vrm.renameTitle")}
              </span>
            </div>
            <input
              value={renameDraft}
              onChange={(event) => setRenameDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void commitRename(renamingModel);
                if (event.key === "Escape") setRenamingModel(null);
              }}
              className="settings-input"
              aria-label={t("common.name")}
            />
            <div className="settings-modal-actions">
              <Button variant="ghost" onClick={() => setRenamingModel(null)}>
                {t("common.cancel")}
              </Button>
              <Button
                variant="primary"
                disabled={!renameDraft.trim()}
                onClick={() => void commitRename(renamingModel)}
              >
                {t("common.ok")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
