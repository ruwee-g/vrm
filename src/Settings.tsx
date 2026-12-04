import { useEffect, useRef, useState } from "react";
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
  isLocalSpeechSupported,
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
import { applyTheme, isTheme, listenThemeChanges, writeTheme } from "./theme";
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
  cancelModelDownload,
  cancelTtsDownload,
  characterModelIds,
  clearChat,
  dataUrlBytes,
  deleteBackground,
  deleteMemories,
  deleteRecommendedModel,
  deleteSpeechModel,
  deleteTtsModel,
  deleteTtsRunner,
  deleteVrmModel,
  downloadLlmRunner,
  downloadRecommendedModel,
  downloadSpeechModel,
  downloadTtsModel,
  downloadTtsRunner,
  emptyCharacterBackgrounds,
  findMmproj,
  inspectGguf,
  listBackgrounds,
  listGroupChats,
  listRecommendedModels,
  listVrmModels,
  llmRunnerInfo,
  modelStatus,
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
  runnerInfo,
  saveBackground,
  saveVrmModel,
  saveVrmPreview,
  setActiveCharacter,
  speechDebug,
  speechModelInfo,
  speechRuntimeInfo,
  startModel,
  sttStart,
  sttStatus,
  sttStop,
  stopModel,
  transcribeAudio,
  ttsModelsInfo,
  ttsReferenceBase64,
  ttsRunnerInfo,
  ttsStart,
  ttsStatus,
  ttsStop,
  validateGguf,
  validateRunner,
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
  type ContextMode,
  type GgufInfo,
  type GroupChatInfo,
  type GroupResponseLength,
  type GroupSettings,
  type IdleIntensity,
  type KvCache,
  type MemorySettings,
  type ModelMode,
  type ModelStatus,
  type NavbarVisibility,
  type PersonaSettings,
  type Reasoning,
  type RunnerFlavor,
  type RunnerInfo,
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
  formatBytes,
  quantById,
  quantTier,
  sortFamilies,
  sortQuants,
  type ModelDownloadProgress,
  type QuantTier,
  type RecommendedModelFamily,
} from "./modelCatalog";
import {
  isWindows,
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

const CONTEXT_SIZES = [2048, 4096, 8192, 16384, 32768, 65536];
const KV_CACHES: KvCache[] = ["f16", "q8_0"];
const REASONINGS: Reasoning[] = ["off", "low", "medium", "high"];
const CONTEXT_MODES: ContextMode[] = ["auto", "manual"];
const RUNNER_FLAVORS: RunnerFlavor[] = ["cpu", "cuda"];
const CONTEXT_MODE_LABELS: Record<ContextMode, TranslationKey> = {
  auto: "settings.model.local.contextAuto",
  manual: "settings.model.local.contextManual",
};
const RUNNER_FLAVOR_LABELS: Record<RunnerFlavor, TranslationKey> = {
  cpu: "settings.model.local.runnerFlavorCpu",
  cuda: "settings.model.local.runnerFlavorCuda",
};
const QUANT_TIER_LABELS: Record<QuantTier, TranslationKey> = {
  compact: "settings.model.local.tier.compact",
  balanced: "settings.model.local.tier.balanced",
  quality: "settings.model.local.tier.quality",
};
const GROUP_LENGTHS: GroupResponseLength[] = ["short", "normal", "detailed"];
const GROUP_LENGTH_LABELS: Record<GroupResponseLength, TranslationKey> = {
  short: "settings.group.length.short",
  normal: "settings.group.length.normal",
  detailed: "settings.group.length.detailed",
};
const MODEL_MODES: ModelMode[] = ["local", "api"];
const MODEL_MODE_LABELS: Record<ModelMode, TranslationKey> = {
  local: "settings.model.mode.local",
  api: "settings.model.mode.api",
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
  | "vrm"
  | "backgrounds"
  | "characters"
  | "persona"
  | "group"
  | "memory"
  | "speech"
  | "tts"
  | "credits";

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
  {
    id: "credits",
    labelKey: "settings.nav.credits",
    descriptionKey: "settings.nav.creditsDescription",
  },
];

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

function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  small = false,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`settings-switch${checked ? " is-on" : ""}${small ? " is-small" : ""}`}
    >
      <span className="settings-switch-knob" />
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

function InlineToggle({
  label,
  checked,
  onChange,
  disabled = false,
  note,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  note?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="settings-inline-toggle"
    >
      <SwitchTrack checked={checked} small />
      <span>{label}</span>
      {note && <span className="settings-note">{note}</span>}
    </button>
  );
}

function Segmented<T extends string>({
  values,
  value,
  onChange,
  labels,
}: {
  values: T[];
  value: T;
  onChange: (next: T) => void;
  labels?: Partial<Record<T, string>>;
}) {
  return (
    <div className="settings-segmented" role="group">
      {values.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={value === item}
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

function SectionHeader({
  title,
  description,
  badge,
}: {
  title: string;
  description: string;
  badge?: React.ReactNode;
}) {
  return (
    <header className="settings-topbar">
      <div className="settings-topbar-inner">
        <div className="min-w-0">
          <h2 className="settings-section-title">{title}</h2>
          <p className="settings-section-subtitle">{description}</p>
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
    </header>
  );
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
  const [runnerExists, setRunnerExists] = useState<boolean | null>(null);
  const [catalogFamilies, setCatalogFamilies] = useState<RecommendedModelFamily[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [familyId, setFamilyId] = useState("");
  const [quantId, setQuantId] = useState("");
  const [modelDownload, setModelDownload] = useState<ModelDownloadProgress | null>(null);
  const [llmRunner, setLlmRunner] = useState<RunnerInfo | null>(null);
  const [runnerBusy, setRunnerBusy] = useState(false);
  const [ggufInfo, setGgufInfo] = useState<GgufInfo | null>(null);
  const [autoMmproj, setAutoMmproj] = useState<string | null>(null);
  const [platformCaps, setPlatformCaps] = useState<PlatformCapabilities | null>(null);
  const [platformIsWindows, setPlatformIsWindows] = useState(false);
  const [status, setStatus] = useState<ModelStatus>({ status: "idle", message: "" });
  const [loading, setLoading] = useState(false);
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
  const speechTestRef = useRef<Recognition | null>(null);
  const speechTestTextRef = useRef("");
  const speechTestRunRef = useRef(0);
  const ttsTestRunRef = useRef(0);
  const catalogSelectionTouchedRef = useRef(false);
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
    void readSettings()
      .then((value) => {
        setSettings(value);
        applyTheme(isTheme(value.theme) ? value.theme : "light");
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
    void modelStatus()
      .then(setStatus)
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
    if (section !== "vrm") return;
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
    if (status.status === "loading") return;
    const timer = window.setInterval(() => {
      void modelStatus()
        .then((next) => {
          setStatus((current) =>
            current.status === "loading"
              ? current
              : current.status === next.status && current.message === next.message
                ? current
                : next,
          );
        })
        .catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [status.status]);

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
    if (!settings.runnerPath) {
      setRunnerExists(null);
      return;
    }
    void validateRunner(settings.runnerPath)
      .then(setRunnerExists)
      .catch(() => setRunnerExists(false));
  }, [settings.runnerPath]);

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
      setPlatformIsWindows(isWindows(info));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!catalogFamilies.length || catalogSelectionTouchedRef.current) return;
    const match = settings.ggufPath
      ? findQuantByPath(catalogFamilies, settings.ggufPath)
      : null;
    const family = match?.family ?? catalogFamilies[0];
    const quant = match?.quant ?? sortQuants(family.files)[0] ?? null;
    setFamilyId(family.id);
    setQuantId(quant?.id ?? "");
  }, [catalogFamilies, settings.ggufPath]);

  useEffect(() => {
    if (!settings.ggufPath) {
      setGgufInfo(null);
      setAutoMmproj(null);
      return;
    }
    let active = true;
    void inspectGguf(settings.ggufPath)
      .then((info) => {
        if (active) setGgufInfo(info);
      })
      .catch(() => {
        if (active) setGgufInfo(null);
      });
    void findMmproj(settings.ggufPath)
      .then((found) => {
        if (active) setAutoMmproj(found);
      })
      .catch(() => {
        if (active) setAutoMmproj(null);
      });
    return () => {
      active = false;
    };
  }, [settings.ggufPath]);

  useEffect(() => {
    let active = true;
    const request = settings.runnerPath
      ? runnerInfo(settings.runnerPath)
      : llmRunnerInfo();
    void request
      .then((info) => {
        if (active) setLlmRunner(info);
      })
      .catch(() => {
        if (active) setLlmRunner(null);
      });
    return () => {
      active = false;
    };
  }, [settings.runnerPath]);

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
      idleIntensity: "medium",
      musicReactivity: true,
      interactionResponses: true,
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
      if (typeof path === "string") updateSettings({ ggufPath: path });
    } catch (error) {
      console.error("Не удалось выбрать файл модели", error);
    }
  };

  const pickRunner = async () => {
    try {
      const path = await open({
        multiple: false,
        title: t("settings.model.local.pickRunnerTitle"),
      });
      if (typeof path === "string") updateSettings({ runnerPath: path });
    } catch (error) {
      console.error("Не удалось выбрать llama-server", error);
    }
  };

  const pickMmproj = async () => {
    try {
      const path = await open({
        multiple: false,
        title: t("settings.model.local.pickMmprojTitle"),
        filters: [
          {
            name: t("settings.model.local.pickMmprojFilter"),
            extensions: ["gguf"],
          },
        ],
      });
      if (typeof path === "string") updateSettings({ mmprojPath: path });
    } catch (error) {
      console.error("Не удалось выбрать файл mmproj", error);
    }
  };

  const selectCatalogFamily = (id: string) => {
    const family = catalogFamilies.find((item) => item.id === id);
    catalogSelectionTouchedRef.current = true;
    setFamilyId(id);
    setQuantId(family ? (sortQuants(family.files)[0]?.id ?? "") : "");
  };

  const selectCatalogQuant = (id: string) => {
    catalogSelectionTouchedRef.current = true;
    setQuantId(id);
  };

  const downloadSelectedModel = async () => {
    if (!familyId || !quantId) return;
    try {
      const payload = await downloadRecommendedModel(familyId, quantId);
      setCatalogFamilies(sortFamilies(payload.families));
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const cancelSelectedDownload = async () => {
    try {
      await cancelModelDownload();
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const useSelectedModel = () => {
    const family = catalogFamilies.find((item) => item.id === familyId);
    const quant = family ? quantById(family, quantId) : null;
    if (!family || !quant) return;
    updateSettings({
      ggufPath: quant.path,
      localVision: family.vision,
      mmprojPath: family.vision ? (family.mmproj?.path ?? "") : "",
    });
    setStatus({ status: "idle", message: "" });
    setModelNotice(t("settings.model.local.selectedNotice"));
  };

  const removeSelectedModel = async () => {
    if (!familyId || !quantId) return;
    try {
      const payload = await deleteRecommendedModel(familyId, quantId);
      setCatalogFamilies(sortFamilies(payload.families));
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const installLlmRunner = async () => {
    setRunnerBusy(true);
    setModelNotice("");
    try {
      const info = await downloadLlmRunner();
      setLlmRunner(info);
      updateSettings({ runnerPath: info.path });
    } catch (error) {
      setModelNotice(error instanceof Error ? error.message : String(error));
    } finally {
      setRunnerBusy(false);
    }
  };

  const loadModel = async () => {
    setLoading(true);
    setStatus({ status: "loading", message: t("settings.model.local.loading") });
    try {
      setStatus(await startModel());
    } catch (error) {
      setStatus({ status: "error", message: String(error) });
    } finally {
      setLoading(false);
    }
  };

  const unloadModel = async () => {
    setLoading(true);
    try {
      setStatus(await stopModel());
    } catch (error) {
      setStatus({ status: "error", message: String(error) });
    } finally {
      setLoading(false);
    }
  };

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

  const attachCharacterModel = (fileName: string) => {
    if (!selected || characterModelIds(selected).includes(fileName)) return;
    updateCharacter({
      modelIds: [...characterModelIds(selected), fileName],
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
  const modelModeLabels = Object.fromEntries(
    MODEL_MODES.map((value) => [value, t(MODEL_MODE_LABELS[value])]),
  ) as Record<ModelMode, string>;

  const selected = characters.find((character) => character.id === selectedId) ?? null;
  const memorySettings = { ...DEFAULT_MEMORY_SETTINGS, ...settings.memory };
  const characterBackgroundState = selected
    ? normalizeCharacterBackgrounds(
        charBackgrounds[selected.id] ?? emptyCharacterBackgrounds(),
      )
    : emptyCharacterBackgrounds();
  const selectedModelIds = selected ? characterModelIds(selected) : [];
  const attachedBackgrounds = backgrounds.filter((item) =>
    characterBackgroundState.attachedIds.includes(item.id),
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
  const selectedFamily =
    catalogFamilies.find((family) => family.id === familyId) ?? null;
  const selectedQuants = selectedFamily ? sortQuants(selectedFamily.files) : [];
  const selectedQuant = selectedFamily ? quantById(selectedFamily, quantId) : null;
  const selectedFileDownloading =
    modelDownload &&
    !modelDownload.done &&
    modelDownload.familyId === (selectedFamily?.id ?? "") &&
    modelDownload.file === (selectedQuant?.file ?? "");
  const activeDownload = selectedFileDownloading ? modelDownload : null;
  const runningDownload = modelDownload && !modelDownload.done ? modelDownload : null;
  const runnerFlags = llmRunner?.flags
    ? Object.entries(llmRunner.flags)
        .filter(([, enabled]) => enabled)
        .map(([flag]) => flag)
    : [];
  const formatContextTokens = (value: number): string =>
    value >= 1000 ? `${Math.round(value / 1000)}k` : String(value);
  const localEngine = effectiveSpeechEngine === "localParakeet";
  const visibleLanguages = localEngine
    ? SPEECH_LANGUAGES.filter((item) => isParakeetLanguage(item.value))
    : SPEECH_LANGUAGES;

  const activeSection = SECTIONS.find((item) => item.id === section) ?? SECTIONS[0];
  const sectionBadge =
    section === "characters" ? (
      <StatusChip>{characters.length}</StatusChip>
    ) : section === "speech" ? (
      <StatusChip
        tone={
          localEngine
            ? speechRuntime?.available && isLocalSpeechSupported()
              ? "success"
              : "error"
            : getSpeechRecognitionConstructor()
              ? "success"
              : "error"
        }
      >
        {localEngine
          ? speechRuntime?.available && isLocalSpeechSupported()
            ? t("settings.badge.parakeetReady")
            : t("settings.badge.parakeetUnavailable")
          : getSpeechRecognitionConstructor()
            ? t("settings.badge.webSpeechReady")
            : t("settings.badge.webSpeechUnavailable")}
      </StatusChip>
    ) : null;

  return (
    <div className="settings-shell">
      <aside className="settings-sidebar">
        <div className="settings-brand">
          <span className="settings-brand-mark" aria-hidden="true" />
          <h1 className="settings-brand-title">{t("settings.title")}</h1>
        </div>

        <nav className="settings-nav" aria-label={t("settings.navAria")}>
          {SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={section === item.id ? "page" : undefined}
              onClick={() => setSection(item.id)}
              className={`settings-nav-item${section === item.id ? " is-active" : ""}`}
            >
              <span className="settings-nav-dot" aria-hidden="true" />
              <span>{t(item.labelKey)}</span>
            </button>
          ))}
        </nav>

        <div className="settings-sidebar-footer">
          <Button
            variant="ghost"
            className="settings-data-button"
            title={t("settings.dataFolderTitle")}
            onClick={() => {
              setDataDirError("");
              void openDataDir().catch(() =>
                setDataDirError(t("settings.dataFolderError")),
              );
            }}
          >
            {t("settings.dataFolder")}
          </Button>
          {dataDirError && <p className="settings-error-text">{dataDirError}</p>}
          <span className="settings-version">
            {appVersion
              ? t("settings.version", { version: appVersion })
              : t("settings.versionLoading")}
          </span>
        </div>
      </aside>

      <main className="settings-main settings-scroll">
        <SectionHeader
          title={
            section === "model"
              ? t("settings.sectionHeader.model")
              : t(activeSection.labelKey)
          }
          description={t(activeSection.descriptionKey)}
          badge={sectionBadge}
        />

        <div className="settings-content">
          {section === "general" && (
            <div className="settings-stack">
              {IS_PRERELEASE && (
                <Card
                  title={t("settings.general.updates.title")}
                  description={t("settings.general.updates.currentVersion", {
                    version: appVersion || "…",
                  })}
                  action={
                    <Button
                      variant="secondary"
                      disabled={updateBusy}
                      onClick={() => void manualUpdateCheck()}
                    >
                      {t("settings.general.updates.check")}
                    </Button>
                  }
                >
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
                    <Helper>{t("settings.general.updates.upToDate")}</Helper>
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

              <Card
                title={t("settings.general.appearance.title")}
                description={t("settings.general.appearance.description")}
              >
                <FieldLabel>{t("settings.general.language.label")}</FieldLabel>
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
                <Helper className="mt-2">
                  {t("settings.general.language.helper")}
                </Helper>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.general.theme.label")}</FieldLabel>
                <Segmented
                  values={["light", "dark"] as Theme[]}
                  value={settings.theme ?? "light"}
                  onChange={(next) => {
                    setSettings((current) => ({ ...current, theme: next }));
                    void writeTheme(next).catch((error) =>
                      console.error("Не удалось сохранить тему", error),
                    );
                  }}
                  labels={{
                    light: t("settings.general.theme.light"),
                    dark: t("settings.general.theme.dark"),
                  }}
                />
                <Helper className="mt-2">
                  {t("settings.general.theme.helper")}
                </Helper>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.general.chatAppearance.label")}</FieldLabel>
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
                <Helper className="mt-2">
                  {t("settings.general.chatAppearance.helper")}
                </Helper>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.general.navbarVisibility.label")}</FieldLabel>
                <Segmented
                  values={["always", "hover", "hidden"] as NavbarVisibility[]}
                  value={settings.navbarVisibility ?? "always"}
                  onChange={(next) => void updateSettings({ navbarVisibility: next })}
                  labels={{
                    always: t("settings.general.navbarVisibility.always"),
                    hover: t("settings.general.navbarVisibility.hover"),
                    hidden: t("settings.general.navbarVisibility.hidden"),
                  }}
                />
                <Helper className="mt-2">
                  {t("settings.general.navbarVisibility.helper")}
                </Helper>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.general.navbarButtons.label")}</FieldLabel>
                <div className="settings-toggle-grid mt-2">
                  {NAVBAR_BUTTONS.map((button) => {
                    const locked = isLockedNavbarButton(button.id);
                    const checked = isNavbarButtonVisible(
                      button.id,
                      settings.hiddenNavbarButtons ?? [],
                    );
                    return (
                      <InlineToggle
                        key={button.id}
                        label={t(button.labelKey)}
                        checked={checked}
                        disabled={locked}
                        note={
                          locked
                            ? t("settings.general.navbarButtons.locked")
                            : undefined
                        }
                        onChange={(value) => toggleNavbarButton(button.id, value)}
                      />
                    );
                  })}
                </div>
                <Helper className="mt-2">
                  {t("settings.general.navbarButtons.helper")}
                </Helper>

                <div className="settings-divider" />

                <div className="settings-toggle-list">
                  <div>
                    <ToggleRow
                      label={t("settings.general.systemAudio.label")}
                      description={t("settings.general.systemAudio.description")}
                      checked={settings.systemAudioDance ?? false}
                      disabled={!systemAudioSupported}
                      onChange={(value) => void toggleSystemAudioDance(value)}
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
                    checked={settings.manualMusic ?? false}
                    onChange={(value) => void updateSettings({ manualMusic: value })}
                  />
                </div>
              </Card>

              <Card
                title={t("settings.general.notifications.title")}
                description={t("settings.general.notifications.description")}
              >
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

              <Card
                title={t("settings.general.startup.title")}
                description={t("settings.general.startup.description")}
              >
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
              <Card
                title={t("settings.model.use.title")}
                description={t("settings.model.use.description")}
              >
                <Segmented
                  values={MODEL_MODES}
                  value={settings.modelMode ?? "local"}
                  labels={modelModeLabels}
                  onChange={(modelMode) => updateSettings({ modelMode })}
                />
              </Card>

              <Card
                title={t("settings.model.local.title")}
                description={t("settings.model.local.description")}
                className={(settings.modelMode ?? "local") === "local" ? "is-current" : ""}
              >
                <div className="settings-subhead">
                  {t("settings.model.local.recommended")}
                </div>
                {catalogError && (
                  <Helper tone="error">
                    {t("settings.model.local.catalogError", { error: catalogError })}
                  </Helper>
                )}
                {catalogLoading ? (
                  <Helper>{t("settings.model.local.catalogLoading")}</Helper>
                ) : (
                  <>
                    <FieldLabel>{t("settings.model.local.family")}</FieldLabel>
                    <select
                      value={familyId}
                      onChange={(event) => selectCatalogFamily(event.target.value)}
                      className="settings-select"
                    >
                      {!catalogFamilies.length && (
                        <option value="">
                          {t("settings.model.local.familyPlaceholder")}
                        </option>
                      )}
                      {catalogFamilies.map((family) => (
                        <option key={family.id} value={family.id}>
                          {family.name} · {family.params}
                        </option>
                      ))}
                    </select>

                    <div className="mt-3">
                      <FieldLabel>{t("settings.model.local.quant")}</FieldLabel>
                    </div>
                    <select
                      value={quantId}
                      onChange={(event) => selectCatalogQuant(event.target.value)}
                      className="settings-select"
                      disabled={!selectedQuants.length}
                    >
                      {!selectedQuants.length && (
                        <option value="">
                          {t("settings.model.local.quantPlaceholder")}
                        </option>
                      )}
                      {selectedQuants.map((quant) => (
                        <option key={quant.id} value={quant.id}>
                          {quant.quant} · {formatBytes(quant.size)} ·{" "}
                          {selectedFamily
                            ? t(QUANT_TIER_LABELS[quantTier(selectedFamily, quant)])
                            : ""}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                {selectedFamily && selectedQuant && (
                  <>
                    <Helper className="mt-2">
                      {[
                        formatBytes(selectedQuant.size),
                        t("settings.model.local.infoRam", {
                          ram: selectedFamily.minRamGb,
                        }),
                        selectedFamily.contextLength
                          ? t("settings.model.local.infoContext", {
                              size: formatContextTokens(selectedFamily.contextLength),
                            })
                          : null,
                        selectedFamily.vision
                          ? t("settings.model.local.infoVision")
                          : null,
                        selectedFamily.multilingual
                          ? t("settings.model.local.infoMultilingual")
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Helper>
                    <Helper
                      tone={
                        activeDownload
                          ? "muted"
                          : selectedQuant.installed && selectedQuant.valid
                            ? "success"
                            : selectedQuant.installed || selectedQuant.partial
                              ? "warning"
                              : "muted"
                      }
                    >
                      {activeDownload
                        ? t("settings.model.local.statusDownloading", {
                            percent: activeDownload.percent,
                          })
                        : selectedQuant.installed && selectedQuant.valid
                          ? t("settings.model.local.statusDownloaded")
                          : selectedQuant.installed
                            ? t("settings.model.local.statusDamaged")
                            : selectedQuant.partial
                              ? t("settings.model.local.statusPartial")
                              : t("settings.model.local.statusMissing")}
                    </Helper>
                    {runningDownload && (
                      <Helper className="mt-1">
                        {runningDownload.file} ·{" "}
                        {t("settings.model.local.statusDownloading", {
                          percent: runningDownload.percent,
                        })}
                      </Helper>
                    )}
                    {runningDownload && (
                      <div className="settings-progress">
                        <div
                          className="settings-progress-fill"
                          style={{ width: `${runningDownload.percent}%` }}
                        />
                      </div>
                    )}
                    <div className="settings-actions mt-3">
                      {runningDownload ? (
                        <Button onClick={() => void cancelSelectedDownload()}>
                          {t("settings.model.local.cancelDownload")}
                        </Button>
                      ) : (
                        <Button
                          variant="primary"
                          disabled={selectedQuant.installed && selectedQuant.valid}
                          onClick={() => void downloadSelectedModel()}
                        >
                          {t("settings.model.local.download")}
                        </Button>
                      )}
                      {selectedQuant.installed && selectedQuant.valid && (
                        <Button variant="primary" onClick={useSelectedModel}>
                          {t("settings.model.local.use")}
                        </Button>
                      )}
                      {(selectedQuant.installed || selectedQuant.partial) && (
                        <Button
                          disabled={Boolean(runningDownload)}
                          onClick={() => void removeSelectedModel()}
                        >
                          {t("settings.model.local.delete")}
                        </Button>
                      )}
                    </div>
                  </>
                )}

                <div className="settings-divider" />

                <div className="settings-subhead">
                  {t("settings.model.local.custom")}
                </div>
                <FieldLabel>{t("settings.model.local.gguf")}</FieldLabel>
                <div className="settings-field-row">
                  <input
                    readOnly
                    value={fileName}
                    placeholder={t("settings.model.local.noFile")}
                    className="settings-input"
                  />
                  <Button onClick={() => void pickGguf()}>{t("common.choose")}</Button>
                </div>
                {settings.ggufPath && (
                  <Helper tone={ggufExists ? "success" : "error"}>
                    {ggufExists
                      ? t("settings.model.local.fileFound")
                      : t("settings.model.local.fileMissing")}
                  </Helper>
                )}
                {ggufInfo && (
                  <div className="settings-chips mt-2">
                    <span className="settings-chip is-muted">
                      {t("settings.model.local.chipArchitecture", {
                        value: ggufInfo.architecture || "?",
                      })}
                    </span>
                    {ggufInfo.quant && (
                      <span className="settings-chip is-info">
                        {t("settings.model.local.chipQuant", {
                          value: ggufInfo.quant,
                        })}
                      </span>
                    )}
                    {ggufInfo.contextLength && (
                      <span className="settings-chip">
                        {t("settings.model.local.chipContext", {
                          value: formatContextTokens(ggufInfo.contextLength),
                        })}
                      </span>
                    )}
                    {ggufInfo.hasVisionEncoder && (
                      <span className="settings-chip is-success">
                        {t("settings.model.local.chipVision")}
                      </span>
                    )}
                    {(ggufInfo.splitCount ?? 0) > 1 && (
                      <span className="settings-chip is-warning">
                        {t("settings.model.local.chipSplit", {
                          index: (ggufInfo.splitIndex ?? 0) + 1,
                          count: ggufInfo.splitCount ?? 0,
                        })}
                      </span>
                    )}
                  </div>
                )}
                {autoMmproj && autoMmproj !== settings.mmprojPath && (
                  <>
                    <Helper className="mt-2">
                      {t("settings.model.local.mmprojFound", {
                        file: autoMmproj.split(/[\\/]/).pop() ?? autoMmproj,
                      })}
                    </Helper>
                    <div className="settings-actions mt-1">
                      <Button
                        onClick={() =>
                          updateSettings({
                            mmprojPath: autoMmproj,
                            localVision: true,
                          })
                        }
                      >
                        {t("settings.model.local.mmprojUse")}
                      </Button>
                    </div>
                  </>
                )}

                <div className="settings-divider" />

                <div className="settings-subhead">
                  {t("settings.model.local.runner")}
                </div>
                <Helper
                  tone={
                    llmRunner?.supported
                      ? "success"
                      : llmRunner?.exists
                        ? "error"
                        : "muted"
                  }
                >
                  {!llmRunner
                    ? t("settings.model.local.catalogLoading")
                    : !llmRunner.exists
                      ? t("settings.model.local.runnerMissingStatus")
                      : llmRunner.supported
                        ? t("settings.model.local.runnerReady")
                        : t("settings.model.local.runnerUnsupported")}
                </Helper>
                {llmRunner?.exists && (
                  <Helper>
                    {llmRunner.version}
                    {llmRunner.build
                      ? ` · ${t("settings.model.local.runnerBuild", {
                          build: llmRunner.build,
                        })}`
                      : ""}
                  </Helper>
                )}
                {llmRunner?.exists && (
                  <Helper>
                    {t("settings.model.local.runnerFlags", {
                      flags: runnerFlags.length
                        ? runnerFlags.join(", ")
                        : t("settings.model.local.runnerFlagsNone"),
                    })}
                  </Helper>
                )}
                {platformIsWindows && (
                  <div className="mt-3">
                    <FieldLabel>{t("settings.model.local.runnerFlavor")}</FieldLabel>
                    <Segmented
                      values={RUNNER_FLAVORS}
                      value={settings.runnerFlavor ?? "cpu"}
                      labels={Object.fromEntries(
                        RUNNER_FLAVORS.map((value) => [
                          value,
                          t(RUNNER_FLAVOR_LABELS[value]),
                        ]),
                      ) as Record<RunnerFlavor, string>}
                      onChange={(runnerFlavor) => updateSettings({ runnerFlavor })}
                    />
                  </div>
                )}
                <div className="mt-3">
                  <FieldLabel>{t("settings.model.local.runnerPath")}</FieldLabel>
                </div>
                <div className="settings-field-row">
                  <input
                    readOnly
                    value={settings.runnerPath}
                    title={settings.runnerPath}
                    placeholder={t("settings.model.local.runnerPlaceholder")}
                    className="settings-input"
                  />
                  <Button onClick={() => void pickRunner()}>{t("common.choose")}</Button>
                </div>
                {settings.runnerPath && (
                  <Helper tone={runnerExists ? "success" : "error"}>
                    {runnerExists
                      ? t("settings.model.local.runnerFound")
                      : t("settings.model.local.runnerMissing")}
                  </Helper>
                )}
                <div className="settings-actions mt-3">
                  <Button
                    variant="primary"
                    disabled={runnerBusy}
                    onClick={() => void installLlmRunner()}
                  >
                    {runnerBusy
                      ? t("settings.model.local.runnerDownloading")
                      : llmRunner?.exists
                        ? t("settings.model.local.runnerReinstall")
                        : t("settings.model.local.runnerInstall")}
                  </Button>
                </div>

                <div className="settings-divider" />

                <div className="settings-subhead">
                  {t("settings.model.local.advanced")}
                </div>
                <FieldLabel>{t("settings.model.local.contextMode")}</FieldLabel>
                <Segmented
                  values={CONTEXT_MODES}
                  value={settings.contextMode ?? "auto"}
                  labels={Object.fromEntries(
                    CONTEXT_MODES.map((value) => [
                      value,
                      t(CONTEXT_MODE_LABELS[value]),
                    ]),
                  ) as Record<ContextMode, string>}
                  onChange={(contextMode) => updateSettings({ contextMode })}
                />
                {(settings.contextMode ?? "auto") === "auto" ? (
                  <Helper className="mt-1">
                    {t("settings.model.local.contextAutoHint")}
                  </Helper>
                ) : (
                  <select
                    value={settings.contextSize}
                    onChange={(event) =>
                      updateSettings({ contextSize: Number(event.target.value) })
                    }
                    className="settings-select mt-1"
                  >
                    {CONTEXT_SIZES.map((size) => (
                      <option key={size} value={size}>
                        {t(
                          size === 1
                            ? "settings.model.local.contextOptionOne"
                            : "settings.model.local.contextOption",
                          { size: size.toLocaleString(locale) },
                        )}
                      </option>
                    ))}
                  </select>
                )}

                <div className="mt-3">
                  <FieldLabel>{t("settings.model.local.gpuLayers")}</FieldLabel>
                  <input
                    type="number"
                    min={-1}
                    max={999}
                    value={settings.gpuLayers}
                    onChange={(event) =>
                      updateSettings({
                        gpuLayers: clamp(Number(event.target.value) || 0, -1, 999),
                      })
                    }
                    className="settings-input"
                  />
                </div>

                <div className="mt-3">
                  <FieldLabel>{t("settings.model.local.threads")}</FieldLabel>
                  <input
                    type="number"
                    min={0}
                    max={256}
                    value={settings.threads}
                    onChange={(event) =>
                      updateSettings({
                        threads: clamp(Number(event.target.value) || 0, 0, 256),
                      })
                    }
                    className="settings-input"
                  />
                </div>

                <div className="mt-3">
                  <FieldLabel>{t("settings.model.local.chatTemplate")}</FieldLabel>
                  <input
                    value={settings.chatTemplate}
                    placeholder={t("settings.model.local.chatTemplatePlaceholder")}
                    onChange={(event) =>
                      updateSettings({ chatTemplate: event.target.value })
                    }
                    className="settings-input"
                  />
                </div>

                <div className="settings-divider" />

                <FieldLabel>{t("settings.model.local.kvCache")}</FieldLabel>
                <Segmented
                  values={KV_CACHES}
                  value={settings.kvCache}
                  onChange={(kvCache) => updateSettings({ kvCache })}
                />

                <div className="settings-divider" />

                <FieldLabel>{t("settings.model.local.reasoning")}</FieldLabel>
                <Segmented
                  values={REASONINGS}
                  value={settings.reasoning}
                  onChange={(reasoning) => updateSettings({ reasoning })}
                />

                <div className="settings-divider" />

                <FieldLabel>{t("settings.model.local.port")}</FieldLabel>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={settings.port}
                  onChange={(event) => {
                    const port = clamp(Number(event.target.value) || 8081, 1, 65535);
                    if (port === settings.tts.port || port === settings.speech.sttPort) {
                      setModelNotice(t("settings.model.local.portConflict"));
                      return;
                    }
                    updateSettings({ port });
                  }}
                  className="settings-input"
                />

                <div className="settings-divider" />

                <ToggleRow
                  label={t("settings.model.local.vision")}
                  description={t("settings.model.local.visionDescription")}
                  checked={settings.localVision ?? false}
                  onChange={(value) => void updateSettings({ localVision: value })}
                />
                {settings.localVision && (
                  <div className="mt-3">
                    <FieldLabel>{t("settings.model.local.mmproj")}</FieldLabel>
                    <div className="settings-field-row">
                      <input
                        readOnly
                        value={settings.mmprojPath ?? ""}
                        title={settings.mmprojPath ?? ""}
                        placeholder={t("settings.model.local.mmprojPlaceholder")}
                        className="settings-input"
                      />
                      <Button onClick={() => void pickMmproj()}>{t("common.choose")}</Button>
                    </div>
                    <Helper className="mt-1">
                      {t("settings.model.local.mmprojHelper")}
                    </Helper>
                  </div>
                )}

                <div className="settings-actions mt-4">
                  <Button
                    variant="primary"
                    disabled={
                      loading ||
                      !settings.ggufPath ||
                      !(runnerExists || llmRunner?.supported)
                    }
                    onClick={() => void loadModel()}
                  >
                    {status.status === "loaded"
                      ? t("settings.model.local.reload")
                      : t("settings.model.local.load")}
                  </Button>
                  {status.status !== "idle" && (
                    <Button disabled={loading} onClick={() => void unloadModel()}>
                      {t("common.stop")}
                    </Button>
                  )}
                </div>
                {(status.message || status.status !== "idle") && (
                  <Notice
                    tone={
                      status.status === "error"
                        ? "error"
                        : status.status === "loaded"
                          ? "success"
                          : "neutral"
                    }
                  >
                    {status.status === "idle"
                      ? t("settings.model.local.notLoaded")
                      : status.message}
                  </Notice>
                )}
              </Card>

              <Card
                title={t("settings.model.api.title")}
                description={t("settings.model.api.description")}
                className={(settings.modelMode ?? "local") === "api" ? "is-current" : ""}
              >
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
              <Card
                title={t("settings.vrm.title")}
                action={
                  <Button onClick={() => vrmFileInputRef.current?.click()}>
                    {t("common.upload")}
                  </Button>
                }
              >
                <input
                  ref={vrmFileInputRef}
                  type="file"
                  accept=".vrm"
                  multiple
                  className="hidden"
                  onChange={addVrmModels}
                />
                {modelNotice && <Notice>{modelNotice}</Notice>}
                {previewProgress && (
                  <Helper>
                    {t("settings.vrm.preparing", {
                      done: previewProgress.done,
                      total: previewProgress.total,
                    })}
                  </Helper>
                )}

                <div className="settings-media-grid">
                  {Array.from(new Set([DEFAULT_MODEL_ID, ...customModels])).map((name) => {
                    const builtin = name === DEFAULT_MODEL_ID;
                    const label = builtin
                      ? t("settings.vrm.builtin")
                      : name.replace(/\.vrm$/i, "");
                    const preview = previews[name];
                    const error = previewErrors[name];
                    const usage = builtin
                      ? 0
                      : characters.filter((character) =>
                          characterModelIds(character).includes(name),
                        ).length;
                    return (
                      <div className="settings-media-card" key={name}>
                        <div className="settings-media-preview">
                          {preview ? (
                            <img
                              src={preview}
                              alt={label}
                              draggable={false}
                              className="settings-media-image is-contain"
                            />
                          ) : (
                            <div className="settings-media-placeholder">
                              {previewProgress
                                ? t("settings.vrm.rendering")
                                : t("settings.vrm.noPreview")}
                            </div>
                          )}
                          {error && (
                            <button
                              type="button"
                              onClick={() => void regeneratePreview(name)}
                              className="settings-media-badge is-action"
                              title={error}
                            >
                              {t("common.retry")}
                            </button>
                          )}
                          {usage > 0 && (
                            <span className="settings-media-badge">
                              {t("common.usage", { count: usage })}
                            </span>
                          )}
                        </div>
                        <div className="settings-media-footer">
                          {renamingModel === name ? (
                            <>
                              <input
                                autoFocus
                                value={renameDraft}
                                onChange={(event) => setRenameDraft(event.target.value)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") void commitRename(name);
                                  if (event.key === "Escape") setRenamingModel(null);
                                }}
                                className="settings-input is-compact"
                              />
                              <div className="settings-mini-actions">
                                <Button
                                  variant="secondary"
                                  onClick={() => void commitRename(name)}
                                >
                                  {t("common.ok")}
                                </Button>
                                <Button variant="ghost" onClick={() => setRenamingModel(null)}>
                                  {t("common.cancel")}
                                </Button>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="settings-media-name" title={label}>
                                {label}
                              </div>
                              {!builtin && (
                                <div className="settings-mini-actions">
                                  <Button
                                    variant="ghost"
                                    onClick={() => {
                                      setRenamingModel(name);
                                      setRenameDraft(label);
                                    }}
                                  >
                                    {t("common.name")}
                                  </Button>
                                  <Button
                                    variant="danger"
                                    onClick={() => void removeVrmModel(name)}
                                  >
                                    {t("common.delete")}
                                  </Button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {customModels.length === 0 && (
                  <Notice>{t("settings.vrm.empty")}</Notice>
                )}
              </Card>
            </div>
          )}

          {section === "backgrounds" && (
            <div className="settings-stack">
              <Card
                title={t("settings.backgrounds.title")}
                action={
                  <Button onClick={() => backgroundFileInputRef.current?.click()}>
                    {t("common.upload")}
                  </Button>
                }
              >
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
              <Card
                title={t("settings.characters.title")}
                description={t("settings.characters.description")}
              >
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
                        {settings.activeCharacterId === character.id && (
                          <span className="settings-avatar-active" aria-hidden="true" />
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
                      <span className="settings-character-add">+</span>
                    </span>
                    <span className="settings-character-name">
                      {t("common.add")}
                    </span>
                  </button>
                </div>
              </Card>

              {selected && (
                <Card
                  title={t("settings.characters.main.title")}
                  description={t("settings.characters.main.description")}
                >
                  <FieldLabel>{t("settings.characters.name")}</FieldLabel>
                  <input
                    value={selected.name}
                    onChange={(event) => updateCharacter({ name: event.target.value })}
                    className="settings-input"
                  />

                  <div className="settings-divider" />

                  <FieldLabel>{t("settings.characters.avatar")}</FieldLabel>
                  <div className="settings-avatar-row">
                    <div className="settings-avatar-preview">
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
                    </div>
                    <div className="settings-avatar-actions">
                      <Button onClick={() => avatarFileInputRef.current?.click()}>
                        {t("common.upload")}
                      </Button>
                      {selected.avatar && (
                        <Button
                          variant="danger"
                          onClick={() => {
                            updateCharacter({ avatar: null });
                            setAvatarError("");
                          }}
                        >
                          {t("common.delete")}
                        </Button>
                      )}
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

                  <ToggleRow
                    label={t("settings.characters.realTime")}
                    description={t("settings.characters.realTimeDescription")}
                    checked={selected.realTime ?? true}
                    onChange={(value) => updateCharacter({ realTime: value })}
                  />

                  <div className="settings-divider" />

                  <div className="settings-subhead">
                    {t("settings.characters.liveModel")}
                  </div>
                  <ToggleRow
                    label={t("settings.characters.idle")}
                    description={t("settings.characters.idleDescription")}
                    checked={selected.idleActivity ?? true}
                    onChange={(value) => updateCharacter({ idleActivity: value })}
                  />
                  <div className="settings-field-block">
                    <FieldLabel>{t("settings.characters.intensity")}</FieldLabel>
                    <Segmented
                      values={["low", "medium", "high"] as IdleIntensity[]}
                      value={selected.idleIntensity ?? "medium"}
                      onChange={(next) => updateCharacter({ idleIntensity: next })}
                      labels={{
                        low: t("settings.characters.intensity.low"),
                        medium: t("settings.characters.intensity.medium"),
                        high: t("settings.characters.intensity.high"),
                      }}
                    />
                  </div>
                  <div className="settings-toggle-list">
                    <ToggleRow
                      label={t("settings.characters.music")}
                      description={t("settings.characters.musicDescription")}
                      checked={selected.musicReactivity ?? true}
                      onChange={(value) => updateCharacter({ musicReactivity: value })}
                    />
                    <ToggleRow
                      label={t("settings.characters.interaction")}
                      description={t("settings.characters.interactionDescription")}
                      checked={selected.interactionResponses ?? true}
                      onChange={(value) => updateCharacter({ interactionResponses: value })}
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

                  <div className="settings-divider" />

                  <FieldLabel>{t("settings.characters.systemPrompt")}</FieldLabel>
                  <textarea
                    value={selected.systemPrompt ?? DEFAULT_SYSTEM_PROMPT}
                    onChange={(event) =>
                      updateCharacter({ systemPrompt: event.target.value })
                    }
                    rows={6}
                    placeholder={t("settings.characters.systemPromptPlaceholder")}
                    className="settings-textarea"
                  />
                  <PromptTokenCount value={selected.systemPrompt ?? DEFAULT_SYSTEM_PROMPT} />
                  <Helper className="mt-1">
                    {t("settings.characters.systemPromptHelper")}
                  </Helper>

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
                <Card
                  title={t("settings.characters.appearance.title")}
                  description={t("settings.characters.appearance.description")}
                >
                  <FieldLabel>{t("settings.characters.models")}</FieldLabel>
                  <div className="settings-field-stack">
                    <button
                      type="button"
                      onClick={() => updateCharacter({ modelId: DEFAULT_MODEL_ID })}
                      className={`settings-select-row${
                        selected.modelId === DEFAULT_MODEL_ID ? " is-selected" : ""
                      }`}
                    >
                      <span>{t("settings.vrm.builtin")}</span>
                      {selected.modelId === DEFAULT_MODEL_ID && (
                        <StatusChip tone="success">{t("common.active")}</StatusChip>
                      )}
                    </button>

                    {selectedModelIds.map((fileName) => (
                      <div className="settings-select-row" key={fileName}>
                        <Switch
                          checked
                          label={t("settings.characters.detachModel", { name: fileName })}
                          onChange={() => toggleCharacterModel(fileName)}
                          small
                        />
                        {previews[fileName] ? (
                          <img
                            src={previews[fileName]}
                            alt=""
                            draggable={false}
                            className="settings-model-thumb"
                          />
                        ) : (
                          <span className="settings-model-thumb is-empty">3D</span>
                        )}
                        <span className="settings-row-name" title={fileName}>
                          {fileName.replace(/\.vrm$/i, "")}
                        </span>
                        {selected.modelId === fileName ? (
                          <StatusChip tone="success">{t("common.active")}</StatusChip>
                        ) : (
                          <Button
                            variant="ghost"
                            className="settings-mini"
                            onClick={() => updateCharacter({ modelId: fileName })}
                          >
                            {t("settings.characters.chooseModel")}
                          </Button>
                        )}
                      </div>
                    ))}

                    {selectedModelIds.length === 0 && (
                      <Helper>{t("settings.characters.noModels")}</Helper>
                    )}

                    <select
                      value=""
                      onChange={(event) => {
                        if (event.target.value) attachCharacterModel(event.target.value);
                      }}
                      className="settings-select"
                    >
                      <option value="">{t("settings.characters.attachModel")}</option>
                      {customModels
                        .filter((name) => !selectedModelIds.includes(name))
                        .map((name) => (
                          <option key={name} value={name}>
                            {name.replace(/\.vrm$/i, "")}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="settings-divider" />

                  <FieldLabel>{t("settings.characters.backgrounds")}</FieldLabel>
                  <div className="settings-background-grid">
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
                          <span className="settings-background-check" aria-hidden="true" />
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
                              <span className="settings-background-check" aria-hidden="true" />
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
                            ×
                          </button>
                        </div>
                      );
                    })}

                    {attachedBackgrounds.length === 0 && (
                      <Helper className="col-span-3">
                        {t("settings.characters.noBackgrounds")}
                      </Helper>
                    )}
                  </div>

                  <select
                    value=""
                    onChange={(event) => {
                      if (event.target.value) toggleCharacterBackground(event.target.value);
                    }}
                    className="settings-select mt-2"
                  >
                    <option value="">{t("settings.characters.attachBg")}</option>
                    {backgrounds
                      .filter(
                        (item) => !characterBackgroundState.attachedIds.includes(item.id),
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name || t("common.unnamed")}
                        </option>
                      ))}
                  </select>
                </Card>
              )}

              {selected && (
                <div className="settings-card settings-actions-card">
                  <span className="settings-inline-status">
                    <span
                      className={`settings-status-dot${
                        settings.activeCharacterId === selected.id ? " is-active" : ""
                      }`}
                      aria-hidden="true"
                    />
                    {settings.activeCharacterId === selected.id
                      ? t("settings.characters.activeCharacter")
                      : t("settings.characters.inactive")}
                  </span>
                  <div className="settings-actions">
                    <Button
                      disabled={settings.activeCharacterId === selected.id}
                      onClick={() => {
                        setSettings((current) => ({
                          ...current,
                          activeCharacterId: selected.id,
                        }));
                        void setActiveCharacter(selected.id).catch((error) =>
                          console.error("Не удалось сменить активного персонажа", error),
                        );
                      }}
                    >
                      {settings.activeCharacterId === selected.id
                        ? t("common.active")
                        : t("settings.characters.makeActive")}
                    </Button>
                    <Button variant="ghost" onClick={() => void clearSelectedChat()}>
                      {t("settings.characters.clearChat")}
                    </Button>
                    <Button
                      variant="danger"
                      disabled={characters.length <= 1}
                      onClick={deleteCharacter}
                    >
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
              <Card
                title={t("settings.persona.title")}
                description={t("settings.persona.description")}
              >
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
              <Card
                title={t("settings.group.title")}
                description={t("settings.group.description")}
              >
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

              <Card
                title={t("settings.group.historyTitle")}
                description={t("settings.group.historyDescription")}
              >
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
              <Card
                title={t("settings.memory.title")}
                description={t("settings.memory.description")}
              >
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

              <Card
                title={t("settings.memory.listTitle")}
                description={t("settings.memory.listDescription")}
                action={
                  <Button
                    variant="ghost"
                    className="settings-mini"
                    disabled={!memoryCharacterId || !memoryItems.length}
                    onClick={() => void forgetAllMemories()}
                  >
                    {t("settings.memory.forgetAll")}
                  </Button>
                }
              >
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
              <Card
                title={t("settings.speech.mic.title")}
                description={t("settings.speech.mic.description")}
              >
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
                <Card
                  title={t("settings.speech.local.title")}
                  description={t("settings.speech.local.runnerVersion", {
                    version: speechRuntime?.version ?? "—",
                  })}
                >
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
                <Card
                  title={t("settings.speech.stt.title")}
                  description={t("settings.speech.stt.description")}
                >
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

              <Card
                title={t("settings.speech.test.title")}
                description={t("settings.speech.test.description")}
              >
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
              <Card
                title={t("settings.tts.enabled.title")}
                description={t("settings.tts.enabled.description")}
              >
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

              <Card
                title={t("settings.tts.model.title")}
                className="is-model-select"
                description={t("settings.tts.model.description")}
              >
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

              <Card
                title={t("settings.tts.server.title")}
                description={t("settings.tts.server.description")}
              >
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

              <Card
                title={t("settings.tts.params.title")}
                description={t("settings.tts.params.description")}
              >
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

              <Card
                title={t("settings.tts.localServer.title")}
                description={t("settings.tts.localServer.description")}
              >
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

              <Card
                title={t("settings.tts.test.title")}
                description={t("settings.tts.test.description")}
              >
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

          {section === "credits" && (
            <div className="settings-stack">
              <Card
                title={t("settings.credits.title")}
                description={t("settings.credits.description")}
              >
                <div className="settings-credits">
                  <p>Character animation credits to pixiv Inc.&apos;s VRoid Project</p>
                  <p>キャラクターアニメーション: ピクシブ株式会社 VRoidプロジェクト</p>
                  <p>{t("settings.credits.idle")}</p>
                  <p>{t("settings.credits.speech")}</p>
                  <p>{t("settings.credits.parakeet")}</p>
                  <p>{t("settings.credits.tts")}</p>
                </div>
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
    </div>
  );
}
