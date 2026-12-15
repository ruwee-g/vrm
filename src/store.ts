import { invoke } from "@tauri-apps/api/core";
import { IS_PRERELEASE } from "./channel";
import type { UiLanguage } from "./i18n";
import type { MemoryItem } from "./memory";
import type { NavbarButtonId } from "./navbarButtons";
import type { RecommendedModels } from "./modelCatalog";
import type { TtsModelId } from "./ttsModels";
import { DEFAULT_SCENE_ID, DEFAULT_TIME_OF_DAY, normalizeSceneId, normalizeTimeOfDay, type SceneId, type TimeOfDay } from "./scenes";

export type {
  InstalledFileState,
  ModelDownloadProgress,
  RecommendedMmproj,
  RecommendedModelFamily,
  RecommendedModels,
  RecommendedQuant,
} from "./modelCatalog";
export { MODEL_DOWNLOAD_PROGRESS_EVENT } from "./modelCatalog";

export type KvCache = "f16" | "q8_0";
export type Reasoning = "off" | "low" | "medium" | "high" | "xhigh";
export type ModelMode = "local" | "api";
export type ContextMode = "auto" | "manual";
export type RunnerFlavor = "cpu" | "cuda";

export type LocalLlmSamplingSettings = {
  temperature: number;
  topP: number;
  topK: number;
  minP: number;
  repeatPenalty: number;
  repeatLastN: number;
  presencePenalty: number;
  frequencyPenalty: number;
  maxTokens: number;
  seed: number;
};

export const DEFAULT_LOCAL_LLM_SAMPLING: LocalLlmSamplingSettings = {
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
};

export type ApiSettings = {
  baseUrl: string;
  apiKey: string;
  model: string;
};
export type SpeechEngine = "webSpeech" | "localParakeet";
export type SpeechQuant = "q4_k" | "q8_0" | "f16";
export type GroupResponseLength = "short" | "normal" | "detailed";
export type ChatAppearance = "default" | "glass" | "bubbles";
export type NavbarVisibility = "always" | "hover" | "hidden";
export type Theme = "light" | "dark";

export type IdleIntensity = "low" | "medium" | "high";
export type ViewMode = "default" | "overlay" | "fullscreen";

export type GroupSettings = {
  rules: string;
  responseLength: GroupResponseLength;
  reactions: boolean;
  useExamples: boolean;
  historyDepth: number;
  summaryThreshold: number;
};

export type PersonaSettings = {
  name: string;
  description: string;
};

export type MemorySettings = {
  enabled: boolean;
  useInReplies: boolean;
  maxItems: number;
};

export const DEFAULT_MEMORY_SETTINGS: MemorySettings = {
  enabled: true,
  useInReplies: true,
  maxItems: 120,
};

export type SpeechSettings = {
  enabled: boolean;
  language: string;
  continuous: boolean;
  autoSend: boolean;
  autoRestart: boolean;
  showStatus: boolean;
  engine: SpeechEngine;
  localQuant: SpeechQuant;
  sttPort: number;
};

export type TtsSpeakMode = "manual" | "auto";

export type TtsSettings = {
  enabled: boolean;
  speakMode: TtsSpeakMode;
  port: number;
  volume: number;
  referencePath: string;
  runnerPath?: string;
  modelId?: TtsModelId;
  language?: string;
  voice?: string;
  compactPauses?: boolean;
};

export type TtsModelInfo = {
  id: TtsModelId;
  label: string;
  languageTag: string;
  description: string;
  repo: string;
  modelFile: string;
  modelSize: number;
  modelSha256: string;
  mmprojFile: string;
  mmprojSize: number;
  mmprojSha256: string;
  modelPath: string;
  modelExists: boolean;
  modelValid: boolean;
  mmprojPath: string;
  mmprojExists: boolean;
  mmprojValid: boolean;
  size: number;
  expectedSize: number;
};

export type TtsDownloadProgress = {
  modelId: string;
  file: string;
  loaded: number;
  total: number;
  percent: number;
  done: boolean;
  cancelled: boolean;
};

export type TtsRunnerInfo = {
  path: string;
  exists: boolean;
  supported: boolean;
  version: string;
  message: string;
};

export type GgufInfo = {
  path: string;
  fileSize: number;
  version: number;
  architecture: string;
  name: string;
  contextLength: number | null;
  fileType: number | null;
  quant: string | null;
  hasChatTemplate: boolean;
  chatTemplate: string | null;
  splitCount: number | null;
  splitIndex: number | null;
  hasVisionEncoder: boolean;
};

export type RunnerFlags = {
  jinja: boolean;
  flashAttn: boolean;
  noRepack: boolean;
  reasoning: boolean;
  kvCache: boolean;
  chatTemplate: boolean;
  mmproj: boolean;
};

export type RunnerInfo = {
  path: string;
  exists: boolean;
  supported: boolean;
  build: number | null;
  version: string;
  flags: RunnerFlags;
  message: string;
};

export type PlatformInfo = {
  os: string;
  arch: string;
};

export const DEFAULT_TTS_SETTINGS: TtsSettings = {
  enabled: false,
  speakMode: "auto",
  port: 8083,
  volume: 1,
  referencePath: "",
  runnerPath: "",
  modelId: "chatterbox-turbo",
  language: "en",
  voice: "",
  compactPauses: true,
};

export type AppSettings = {
  ggufPath: string;
  contextSize: number;
  runnerPath: string;
  port: number;
  kvCache: KvCache;
  reasoning: Reasoning;
  contextMode: ContextMode;
  gpuLayers: number;
  threads: number;
  chatTemplate: string;
  runnerFlavor: RunnerFlavor;
  activeCharacterId: string;
  windowHeight: number;
  chatWidth: number;
  chatAppearance: ChatAppearance;
  navbarVisibility: NavbarVisibility;
  hiddenNavbarButtons?: NavbarButtonId[];
  sceneId?: SceneId;
  sceneTimeOfDay?: TimeOfDay;
  viewMode: ViewMode;
  theme: Theme;
  uiLanguage?: UiLanguage;
  manualMusic?: boolean;
  systemAudioDance?: boolean;
  launchAtLogin: boolean;
  startWithChat: boolean;
  startWithModel: boolean;
  startLocalModel: boolean;
  localVision: boolean;
  apiVision: boolean;
  mmprojPath: string;
  speech: SpeechSettings;
  tts: TtsSettings;
  group: GroupSettings;
  persona: PersonaSettings;
  memory: MemorySettings;
  modelMode: ModelMode;
  api: ApiSettings;
  localModelSamplingByPath?: Record<string, LocalLlmSamplingSettings>;
};

export type ModelStatus = {
  status: "idle" | "loading" | "loaded" | "error";
  message: string;
};

export type Character = {
  id: string;
  name: string;
  systemPrompt: string;
  prompt: string;
  examples: string;
  modelId: string;
  modelIds?: string[];
  avatar?: string | null;
  realTime: boolean;
  idleActivity?: boolean;
  idleIntensity?: IdleIntensity;
  musicReactivity?: boolean;
  interactionResponses?: boolean;
  proactive?: boolean;
};

export type CharacterActivitySettings = {
  idleActivity: boolean;
  idleIntensity: IdleIntensity;
  musicReactivity: boolean;
  interactionResponses: boolean;
  proactive: boolean;
};

export const characterActivitySettings = (
  character?: Character | null,
): CharacterActivitySettings => ({
  idleActivity: character?.idleActivity ?? true,
  idleIntensity: "medium",
  musicReactivity: true,
  interactionResponses: true,
  proactive: character?.proactive ?? true,
});

export type ChatMessage = {
  id: string;
  text: string;
  from: "bot" | "user";
  reaction?: string;
  pending?: boolean;
  speakerId?: string;
  createdAt?: number;
  imageFile?: string;
};

export type ChatSummary = {
  text: string;
  upToMessageId: string;
  updatedAt: number;
};

export type GroupChatInfo = {
  key: string;
  messageCount: number;
  lastAt: number;
};

export type ViewTransform = {
  yaw: number;
  pitch: number;
  offsetX: number;
  offsetY: number;
  zoom: number;
};

export type BackgroundInfo = {
  id: string;
  fileName: string;
  name: string;
};

export type CharacterBackgrounds = {
  activeId: string;
  attachedIds: string[];
};

export const DEFAULT_VIEW_TRANSFORM: ViewTransform = {
  yaw: 0,
  pitch: 0,
  offsetX: 0,
  offsetY: 0,
  zoom: 1,
};

export const DEFAULT_MODEL_ID = "builtin";
export const DEFAULT_CHARACTER_ID = "default";
export const DEFAULT_BACKGROUND_ID = "default";

export const DEFAULT_SYSTEM_PROMPT = `You are not an AI or assistant. You are this person, speaking right now. Stay in character completely.

Output only spoken dialogue. No narration, stage directions, asterisks or italics for actions, no descriptions of gestures, expressions, thoughts, or the other person. Never speak for the user. Do not summarize or explain the conversation. Show hesitation through word choice and punctuation, not description.

Sound human and imperfect, in your own voice. No AI filler or clichés.

A technical tag may be requested after the reply. Output it exactly as instructed and treat it as outside the dialogue.`;

export function characterModelIds(character: Character): string[] {
  const attached = (character.modelIds ?? []).filter(
    (id) => Boolean(id) && id !== DEFAULT_MODEL_ID,
  );
  if (character.modelId !== DEFAULT_MODEL_ID && !attached.includes(character.modelId)) {
    attached.unshift(character.modelId);
  }
  return attached;
}

export function normalizeCharacterBackgrounds(
  state: CharacterBackgrounds,
): CharacterBackgrounds {
  const attached = state.attachedIds ?? [];
  const next = attached.filter((id) => Boolean(id) && id !== DEFAULT_BACKGROUND_ID);
  if (
    state.activeId !== DEFAULT_BACKGROUND_ID &&
    !next.includes(state.activeId)
  ) {
    next.unshift(state.activeId);
  }
  return {
    activeId: state.activeId || DEFAULT_BACKGROUND_ID,
    attachedIds: Array.from(new Set(next)),
  };
}

export function emptyCharacterBackgrounds(): CharacterBackgrounds {
  return { activeId: DEFAULT_BACKGROUND_ID, attachedIds: [] };
}
export const DEFAULT_RUNNER_PATH = IS_PRERELEASE
  ? ""
  : import.meta.env.VITE_DEV_RUNNER_PATH ?? "";

export const DEFAULT_API_SETTINGS: ApiSettings = {
  baseUrl: "",
  apiKey: "",
  model: "",
};

export const DEFAULT_GROUP_SETTINGS: GroupSettings = {
  rules: "",
  responseLength: "normal",
  reactions: true,
  useExamples: false,
  historyDepth: 24,
  summaryThreshold: 32,
};

export const DEFAULT_PERSONA_SETTINGS: PersonaSettings = {
  name: "",
  description: "",
};

export const DEFAULT_SPEECH_SETTINGS: SpeechSettings = {
  enabled: true,
  language: "ru-RU",
  continuous: true,
  autoSend: true,
  autoRestart: false,
  showStatus: true,
  engine: "webSpeech",
  localQuant: "q4_k",
  sttPort: 8082,
};

export type SpeechModelInfo = {
  quant: SpeechQuant;
  fileName: string;
  path: string;
  exists: boolean;
  size: number;
  expectedSize: number;
  valid: boolean;
};

export type SpeechRuntimeInfo = {
  available: boolean;
  binaryPath: string;
  version: string;
};

export type SpeechDownloadProgress = {
  quant: SpeechQuant;
  loaded: number;
  total: number;
  percent: number;
  done: boolean;
  cancelled: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  ggufPath: "",
  contextSize: 8192,
  runnerPath: DEFAULT_RUNNER_PATH,
  port: 8081,
  kvCache: "f16",
  reasoning: "off",
  contextMode: "auto",
  gpuLayers: 99,
  threads: 0,
  chatTemplate: "",
  runnerFlavor: "cpu",
  activeCharacterId: DEFAULT_CHARACTER_ID,
  windowHeight: 680,
  chatWidth: 324,
  chatAppearance: "default",
  navbarVisibility: "always",
  hiddenNavbarButtons: [],
  sceneId: DEFAULT_SCENE_ID,
  sceneTimeOfDay: DEFAULT_TIME_OF_DAY,
  viewMode: "default",
  theme: "dark",
  uiLanguage: "en",
  manualMusic: false,
  systemAudioDance: false,
  launchAtLogin: false,
  startWithChat: false,
  startWithModel: false,
  startLocalModel: false,
  localVision: false,
  apiVision: false,
  mmprojPath: "",
  speech: DEFAULT_SPEECH_SETTINGS,
  tts: DEFAULT_TTS_SETTINGS,
  group: DEFAULT_GROUP_SETTINGS,
  persona: DEFAULT_PERSONA_SETTINGS,
  memory: DEFAULT_MEMORY_SETTINGS,
  modelMode: "local",
  api: DEFAULT_API_SETTINGS,
  localModelSamplingByPath: {},
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function normalizeLocalLlmSamplingSettings(
  value: unknown,
): LocalLlmSamplingSettings {
  const raw = (value ?? {}) as Partial<Record<keyof LocalLlmSamplingSettings, unknown>>;
  const num = (key: keyof LocalLlmSamplingSettings, fallback: number) => {
    const v = raw[key];
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  };
  return {
    temperature: clamp(num("temperature", DEFAULT_LOCAL_LLM_SAMPLING.temperature), 0, 2),
    topP: clamp(num("topP", DEFAULT_LOCAL_LLM_SAMPLING.topP), 0, 1),
    topK: Math.round(clamp(num("topK", DEFAULT_LOCAL_LLM_SAMPLING.topK), 0, 256)),
    minP: clamp(num("minP", DEFAULT_LOCAL_LLM_SAMPLING.minP), 0, 1),
    repeatPenalty: clamp(
      num("repeatPenalty", DEFAULT_LOCAL_LLM_SAMPLING.repeatPenalty),
      0,
      2,
    ),
    repeatLastN: Math.round(clamp(num("repeatLastN", DEFAULT_LOCAL_LLM_SAMPLING.repeatLastN), 0, 4096)),
    presencePenalty: clamp(num("presencePenalty", DEFAULT_LOCAL_LLM_SAMPLING.presencePenalty), -2, 2),
    frequencyPenalty: clamp(num("frequencyPenalty", DEFAULT_LOCAL_LLM_SAMPLING.frequencyPenalty), -2, 2),
    maxTokens: Math.round(clamp(num("maxTokens", DEFAULT_LOCAL_LLM_SAMPLING.maxTokens), 0, 32768)),
    seed: Math.round(clamp(num("seed", DEFAULT_LOCAL_LLM_SAMPLING.seed), -1, 2147483647)),
  };
}

export function normalizeLocalModelSamplingByPath(
  value: unknown,
): Record<string, LocalLlmSamplingSettings> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, LocalLlmSamplingSettings> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    const path = key.trim();
    if (!path) continue;
    out[path] = normalizeLocalLlmSamplingSettings(entry);
  }
  return out;
}

export async function readSettings(): Promise<AppSettings> {
  const settings = await invoke<AppSettings>("read_settings");
  return {
    ...DEFAULT_SETTINGS,
    ...settings,
    sceneId: normalizeSceneId(settings.sceneId),
    sceneTimeOfDay: normalizeTimeOfDay(settings.sceneTimeOfDay),
    localModelSamplingByPath: normalizeLocalModelSamplingByPath(
      (settings as AppSettings).localModelSamplingByPath,
    ),
    // Public alpha build: keep music-dance features disabled.
    manualMusic: false,
    systemAudioDance: false,
  };
}

export async function writeSettings(settings: AppSettings): Promise<void> {
  await invoke("write_settings", { settings });
}

export async function apiChatCompletion(
  baseUrl: string,
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
): Promise<string> {
  return invoke<string>("api_chat_completion", { baseUrl, apiKey, model, body });
}

export async function apiListModels(
  baseUrl: string,
  apiKey: string,
): Promise<string[]> {
  return invoke<string[]>("api_list_models", { baseUrl, apiKey });
}

export async function writeLayoutSettings(
  windowHeight: number,
  chatWidth: number,
): Promise<void> {
  await invoke("write_layout_settings", { windowHeight, chatWidth });
}

export async function openDataDir(): Promise<void> {
  await invoke("open_data_dir");
}

export async function quitApp(): Promise<void> {
  await invoke("quit_app");
}

export async function setActiveCharacter(characterId: string): Promise<void> {
  await invoke("set_active_character", { characterId });
}

export async function readCharacters(): Promise<Character[]> {
  return invoke<Character[]>("read_characters");
}

export async function writeCharacters(characters: Character[]): Promise<void> {
  await invoke("write_characters", { characters });
}

export async function readChat(characterId: string): Promise<ChatMessage[]> {
  return invoke<ChatMessage[]>("read_chat", { characterId });
}

export async function appendChatMessage(
  characterId: string,
  message: ChatMessage,
): Promise<void> {
  await invoke("append_chat_message", {
    characterId,
    message,
  });
}

export async function clearChat(characterId: string): Promise<void> {
  await invoke("clear_chat", { characterId });
}

export async function listGroupChats(): Promise<GroupChatInfo[]> {
  return invoke<GroupChatInfo[]>("list_group_chats");
}

export async function markChatMessagesRead(
  characterId: string,
  ids: string[],
): Promise<void> {
  await invoke("mark_chat_messages_read", { characterId, ids });
}

export async function readChatSummary(characterId: string): Promise<ChatSummary> {
  return invoke<ChatSummary>("read_chat_summary", { characterId });
}

export async function writeChatSummary(
  characterId: string,
  summary: ChatSummary,
): Promise<void> {
  await invoke("write_chat_summary", { characterId, summary });
}

export async function readMemories(characterId: string): Promise<MemoryItem[]> {
  return invoke<MemoryItem[]>("read_memories", { characterId });
}

export async function writeMemories(
  characterId: string,
  items: MemoryItem[],
): Promise<void> {
  await invoke("write_memories", { characterId, items });
}

export async function deleteMemories(characterId: string): Promise<void> {
  await invoke("delete_memories", { characterId });
}

export const viewTransformKey = (characterId: string, viewMode: ViewMode) =>
  viewMode === "default" ? characterId : `${characterId}:${viewMode}`;

export async function readViewTransform(
  characterId: string,
  viewMode: ViewMode = "default",
): Promise<ViewTransform> {
  return invoke<ViewTransform>("read_view_transform", {
    characterId: viewTransformKey(characterId, viewMode),
  });
}

export async function writeViewTransform(
  characterId: string,
  transform: ViewTransform,
  viewMode: ViewMode = "default",
): Promise<void> {
  await invoke("write_view_transform", {
    characterId: viewTransformKey(characterId, viewMode),
    transform,
  });
}

export async function validateGguf(path: string): Promise<boolean> {
  return invoke<boolean>("validate_gguf", { path });
}

export async function validateRunner(path: string): Promise<boolean> {
  return invoke<boolean>("validate_runner", { path });
}

export async function inspectGguf(path: string): Promise<GgufInfo> {
  return invoke<GgufInfo>("inspect_gguf", { path });
}

export async function runnerInfo(path: string): Promise<RunnerInfo> {
  return invoke<RunnerInfo>("runner_info", { path });
}

export async function platformInfo(): Promise<PlatformInfo> {
  return invoke<PlatformInfo>("platform_info");
}

export async function findMmproj(path: string): Promise<string | null> {
  return invoke<string | null>("find_mmproj", { path });
}

export async function llmRunnerInfo(): Promise<RunnerInfo> {
  return invoke<RunnerInfo>("llm_runner_info");
}

export async function downloadLlmRunner(): Promise<RunnerInfo> {
  return invoke<RunnerInfo>("download_llm_runner");
}

export async function listRecommendedModels(): Promise<RecommendedModels> {
  return invoke<RecommendedModels>("list_recommended_models");
}

export const recommendedModels = listRecommendedModels;

export async function downloadRecommendedModel(
  familyId: string,
  quantId: string,
): Promise<RecommendedModels> {
  return invoke<RecommendedModels>("download_recommended_model", {
    familyId,
    quantId,
  });
}

export async function cancelModelDownload(): Promise<void> {
  await invoke("cancel_model_download");
}

export async function deleteRecommendedModel(
  familyId: string,
  quantId: string,
): Promise<RecommendedModels> {
  return invoke<RecommendedModels>("delete_recommended_model", {
    familyId,
    quantId,
  });
}

export async function startModel(): Promise<ModelStatus> {
  return invoke<ModelStatus>("start_model");
}

export async function stopModel(): Promise<ModelStatus> {
  return invoke<ModelStatus>("stop_model");
}

export async function modelStatus(): Promise<ModelStatus> {
  return invoke<ModelStatus>("model_status");
}

export async function speechModelInfo(quant: SpeechQuant): Promise<SpeechModelInfo> {
  return invoke<SpeechModelInfo>("speech_model_info", { quant });
}

export async function speechRuntimeInfo(): Promise<SpeechRuntimeInfo> {
  return invoke<SpeechRuntimeInfo>("speech_runtime_info");
}

export async function downloadSpeechModel(quant: SpeechQuant): Promise<string> {
  return invoke<string>("download_speech_model", { quant });
}

export async function cancelSpeechDownload(): Promise<void> {
  await invoke("cancel_speech_download");
}

export async function deleteSpeechModel(quant: SpeechQuant): Promise<void> {
  await invoke("delete_speech_model", { quant });
}

export async function sttStatus(): Promise<ModelStatus> {
  return invoke<ModelStatus>("stt_status");
}

export async function sttStart(): Promise<ModelStatus> {
  return invoke<ModelStatus>("stt_start");
}

export async function sttStop(): Promise<ModelStatus> {
  return invoke<ModelStatus>("stt_stop");
}

export async function transcribeAudio(bytes: Uint8Array, language: string): Promise<string> {
  return invoke<string>("transcribe_audio", {
    bytes: Array.from(bytes),
    language,
  });
}

export async function speechDebug(message: string): Promise<void> {
  await invoke("speech_debug", { message });
}

export async function ttsModelsInfo(): Promise<TtsModelInfo[]> {
  return invoke<TtsModelInfo[]>("tts_models_info");
}

export async function downloadTtsModel(modelId: string): Promise<string> {
  return invoke<string>("download_tts_model", { modelId });
}

export async function cancelTtsDownload(): Promise<void> {
  await invoke("cancel_tts_download");
}

export async function deleteTtsModel(modelId: string): Promise<void> {
  await invoke("delete_tts_model", { modelId });
}

export async function ttsRunnerInfo(): Promise<TtsRunnerInfo> {
  return invoke<TtsRunnerInfo>("tts_runner_info");
}

export async function downloadTtsRunner(): Promise<TtsRunnerInfo> {
  return invoke<TtsRunnerInfo>("download_tts_runner");
}

export async function deleteTtsRunner(): Promise<TtsRunnerInfo> {
  return invoke<TtsRunnerInfo>("delete_tts_runner");
}

export async function ttsReferenceBase64(path: string): Promise<string> {
  return invoke<string>("tts_reference_base64", { path });
}

export async function ttsStatus(): Promise<ModelStatus> {
  return invoke<ModelStatus>("tts_status");
}

export async function ttsStart(): Promise<ModelStatus> {
  return invoke<ModelStatus>("tts_start");
}

export async function ttsStop(): Promise<ModelStatus> {
  return invoke<ModelStatus>("tts_stop");
}

export async function listVrmModels(): Promise<string[]> {
  return invoke<string[]>("list_vrm_models");
}

export async function saveVrmModel(name: string, bytes: number[]): Promise<string> {
  return invoke<string>("save_vrm_model", { name, bytes });
}

export async function readVrmModel(fileName: string): Promise<number[]> {
  return invoke<number[]>("read_vrm_model", { fileName });
}

export async function readVrmModelBase64(fileName: string): Promise<string> {
  return invoke<string>("read_vrm_model_base64", { fileName });
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

export async function saveVrmPreview(modelId: string, bytes: number[]): Promise<void> {
  await invoke("save_vrm_preview", { modelId, bytes });
}

export async function readVrmPreview(modelId: string): Promise<number[]> {
  return invoke<number[]>("read_vrm_preview", { modelId });
}

export async function renameVrmModel(
  oldName: string,
  newName: string,
): Promise<string> {
  return invoke<string>("rename_vrm_model", { oldName, newName });
}

export async function deleteVrmModel(fileName: string): Promise<void> {
  await invoke("delete_vrm_model", { fileName });
}

export async function dataUrlBytes(dataUrl: string): Promise<number[]> {
  const response = await fetch(dataUrl);
  const buffer = await response.arrayBuffer();
  return Array.from(new Uint8Array(buffer));
}

export async function captureScreen(): Promise<string> {
  return invoke<string>("capture_screen");
}

export async function saveChatImage(name: string, bytes: number[]): Promise<void> {
  await invoke("save_chat_image", { name, bytes });
}

export async function readChatImage(fileName: string): Promise<string> {
  return invoke<string>("read_chat_image", { fileName });
}

export async function openChatImage(fileName: string): Promise<void> {
  await invoke("open_chat_image", { fileName });
}

export async function listBackgrounds(): Promise<BackgroundInfo[]> {
  return invoke<BackgroundInfo[]>("list_backgrounds");
}

export async function saveBackground(
  name: string,
  bytes: number[],
): Promise<BackgroundInfo> {
  return invoke<BackgroundInfo>("save_background", { name, bytes });
}

export async function readBackground(fileName: string): Promise<number[]> {
  return invoke<number[]>("read_background", { fileName });
}

export async function renameBackground(
  id: string,
  name: string,
): Promise<string> {
  return invoke<string>("rename_background", { id, name });
}

export async function deleteBackground(id: string): Promise<void> {
  await invoke("delete_background", { id });
}

export async function readCharacterBackgrounds(
  characterId: string,
): Promise<CharacterBackgrounds> {
  return invoke<CharacterBackgrounds>("read_character_backgrounds", { characterId });
}

export async function writeCharacterBackgrounds(
  characterId: string,
  state: CharacterBackgrounds,
): Promise<void> {
  await invoke("write_character_backgrounds", { characterId, state });
}
