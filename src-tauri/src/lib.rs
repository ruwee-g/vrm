// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use futures_util::StreamExt;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, RwLock};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

/// Current interface language. Initialised from `settings.json` on startup and
/// updated whenever the user changes it, so backend messages follow the UI.
static UI_LANGUAGE: RwLock<Option<String>> = RwLock::new(None);

pub(crate) fn set_ui_language(language: &str) {
    if let Ok(mut guard) = UI_LANGUAGE.write() {
        *guard = Some(language.to_string());
    }
}

pub(crate) fn ui_language_is_ru() -> bool {
    UI_LANGUAGE
        .read()
        .ok()
        .and_then(|guard| guard.clone())
        .map(|language| language == "ru")
        .unwrap_or(false)
}

/// Pick the English or Russian wording for a backend message.
macro_rules! tr {
    ($en:literal, $ru:literal $(, $arg:expr)* $(,)?) => {
        if $crate::ui_language_is_ru() {
            format!($ru $(, $arg)*)
        } else {
            format!($en $(, $arg)*)
        }
    };
}

mod system_audio;
mod catalog;
mod model_download;
mod gguf;
mod platform;
mod runner;

const SETTINGS_FILE: &str = "settings.json";
const CHARACTERS_FILE: &str = "characters.json";
const CHARACTERS_BACKUP_FILE: &str = "characters.json.bak";
const AVATARS_DIR: &str = "avatars";
const SCREENSHOTS_DIR: &str = "screenshots";
const CHATS_FILE: &str = "chats.json";
const SUMMARIES_FILE: &str = "summaries.json";
const MEMORY_FILE: &str = "memory.json";
const VIEWS_FILE: &str = "views.json";
const BACKGROUNDS_FILE: &str = "background_library.json";
const CHARACTER_BACKGROUNDS_FILE: &str = "character_backgrounds.json";
const MODEL_LOG_FILE: &str = "llama-server.log";
const MODEL_PID_FILE: &str = "model_process.json";
const STT_LOG_FILE: &str = "crispasr-stt.log";
const STT_DEBUG_FILE: &str = "speech-debug.log";
const STT_PID_FILE: &str = "stt_process.json";
const TTS_LOG_FILE: &str = "chatterbox-tts.log";
const TTS_PID_FILE: &str = "tts_process.json";
const LLM_RUNNER_RELEASE: &str = "b12774";
const LLM_RUNNER_DIR: &str = "llama-b12774";
const MIN_LLM_RUNNER_BUILD: u64 = 12774;

/// Official llama.cpp release archive for one platform / accelerator combo.
struct RunnerAsset {
    archive: &'static str,
    size: u64,
    sha256: &'static str,
}

fn runner_binary_name() -> &'static str {
    if cfg!(windows) {
        "llama-server.exe"
    } else {
        "llama-server"
    }
}

fn runner_asset(flavor: RunnerFlavor) -> Result<RunnerAsset, String> {
    if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        return Ok(RunnerAsset {
            archive: "llama-b12774-bin-macos-arm64.tar.gz",
            size: 16_889_601,
            sha256: "70311c4751ed3221e63f47769327dd088d7400f76dcfb81c66ec843db165814d",
        });
    }
    if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        return Ok(RunnerAsset {
            archive: "llama-b12774-bin-macos-x64.tar.gz",
            size: 12_619_002,
            sha256: "0368e3dbdae70065a928c130aa235efc84090bb7817c3267998f00df4e6ed862",
        });
    }
    if cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        return Ok(match flavor {
            RunnerFlavor::Cpu => RunnerAsset {
                archive: "llama-b12774-bin-win-cpu-x64.zip",
                size: 25_288_075,
                sha256: "44b70b20f3374eec3d16a002beceefef33cc3565678caeb3eea5f6cacba61836",
            },
            RunnerFlavor::Cuda => RunnerAsset {
                archive: "llama-b12774-bin-win-cuda-12.4-x64.zip",
                size: 357_985_904,
                sha256: "7c2f8e99f7ffe244e5cba92e6c2b65f1d04fbabe8d4eb304d3fa200778ccf8f3",
            },
        });
    }
    Err(tr!(
        "Automatic llama-server installation is not available on this platform yet. Choose the binary manually.",
        "Автоматическая установка llama-server для этой платформы пока недоступна. Выберите бинарник вручную."
    ))
}

const MIN_TTS_RUNNER_BUILD: u64 = MIN_LLM_RUNNER_BUILD;
const DEFAULT_TTS_PORT: u16 = 8083;
const IS_PRERELEASE: bool = cfg!(feature = "prerelease");
const DEFAULT_MODEL_ID: &str = "builtin";
const DEFAULT_SYSTEM_PROMPT: &str = "You are not an AI or assistant. You are this person, speaking right now. Stay in character completely.\n\nOutput only spoken dialogue. No narration, stage directions, asterisks or italics for actions, no descriptions of gestures, expressions, thoughts, or the other person. Never speak for the user. Do not summarize or explain the conversation. Show hesitation through word choice and punctuation, not description.\n\nSound human and imperfect, in your own voice. No AI filler or clichés.\n\nA technical tag may be requested after the reply. Output it exactly as instructed and treat it as outside the dialogue.";
const DEFAULT_CHARACTER_ID: &str = "default";
const DEFAULT_BACKGROUND_ID: &str = "default";
const DEFAULT_RUNNER_PATH: &str = "";
const DEFAULT_WINDOW_HEIGHT: u16 = 680;
const MIN_WINDOW_HEIGHT: u16 = 340;
const DEFAULT_CHAT_WIDTH: u16 = 324;
const MAX_CHAT_WIDTH: u16 = 824;
const DEFAULT_PORT: u16 = 8081;
const DEFAULT_STT_PORT: u16 = 8082;
const PARAKEET_REPO: &str = "cstr/parakeet-redux-GGUF";
const CRISPASR_VERSION: &str = "0.8.55";

static SPEECH_DOWNLOAD_ACTIVE: AtomicBool = AtomicBool::new(false);
static SPEECH_DOWNLOAD_CANCELLED: AtomicBool = AtomicBool::new(false);
static TTS_DOWNLOAD_ACTIVE: AtomicBool = AtomicBool::new(false);
static TTS_DOWNLOAD_CANCELLED: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum KvCache {
    F16,
    Q8_0,
}

impl Default for KvCache {
    fn default() -> Self {
        Self::F16
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum Reasoning {
    Off,
    Low,
    Medium,
    High,
    Xhigh,
}

impl Default for Reasoning {
    fn default() -> Self {
        Self::Off
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
enum ContextMode {
    Auto,
    Manual,
}

impl Default for ContextMode {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "lowercase")]
enum RunnerFlavor {
    Cpu,
    Cuda,
}

impl Default for RunnerFlavor {
    fn default() -> Self {
        Self::Cpu
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum GroupResponseLength {
    Short,
    Normal,
    Detailed,
}

impl Default for GroupResponseLength {
    fn default() -> Self {
        Self::Normal
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum ModelMode {
    Local,
    Api,
}

impl Default for ModelMode {
    fn default() -> Self {
        Self::Local
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum ChatAppearance {
    Default,
    Glass,
    Bubbles,
}

impl Default for ChatAppearance {
    fn default() -> Self {
        Self::Default
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum NavbarVisibility {
    Always,
    Hover,
    Hidden,
}

impl Default for NavbarVisibility {
    fn default() -> Self {
        Self::Always
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum ViewMode {
    Default,
    Overlay,
    Fullscreen,
}

impl Default for ViewMode {
    fn default() -> Self {
        Self::Default
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ApiSettings {
    #[serde(default)]
    base_url: String,
    #[serde(default)]
    api_key: String,
    #[serde(default)]
    model: String,
}

impl Default for ApiSettings {
    fn default() -> Self {
        Self {
            base_url: String::new(),
            api_key: String::new(),
            model: String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
enum SpeechEngine {
    WebSpeech,
    LocalParakeet,
}

impl Default for SpeechEngine {
    fn default() -> Self {
        Self::WebSpeech
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq, Eq)]
enum SpeechQuant {
    #[serde(rename = "q4_k")]
    Q4K,
    #[serde(rename = "q8_0")]
    Q8_0,
    #[serde(rename = "f16")]
    F16,
}

impl SpeechQuant {
    fn file_name(self) -> &'static str {
        match self {
            Self::Q4K => "parakeet-redux-q4_k.gguf",
            Self::Q8_0 => "parakeet-redux-q8_0.gguf",
            Self::F16 => "parakeet-redux-f16.gguf",
        }
    }

    fn expected_size(self) -> u64 {
        match self {
            Self::Q4K => 402_226_496,
            Self::Q8_0 => 674_342_400,
            Self::F16 => 1_255_338_880,
        }
    }

    fn sha256(self) -> &'static str {
        match self {
            Self::Q4K => "c07c7a0c76aa573334df88afc3a0c3bed45f90a35f09c22979e811078be30e6d",
            Self::Q8_0 => "606135796d55fd64b5baeb21966b3fcb469b61e6950ba2e0f9269c49cc734ff2",
            Self::F16 => "0b4fe28c72447fd4012ed6072c60887e69b36f6c54bc4c35069cb316acc1c113",
        }
    }
}

impl Default for SpeechQuant {
    fn default() -> Self {
        Self::Q4K
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SpeechSettings {
    enabled: bool,
    language: String,
    continuous: bool,
    auto_send: bool,
    auto_restart: bool,
    show_status: bool,
    #[serde(default)]
    engine: SpeechEngine,
    #[serde(default)]
    local_quant: SpeechQuant,
    #[serde(default = "default_stt_port")]
    stt_port: u16,
}

impl Default for SpeechSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            language: "ru-RU".to_string(),
            continuous: true,
            auto_send: true,
            auto_restart: false,
            show_status: true,
            engine: SpeechEngine::default(),
            local_quant: SpeechQuant::default(),
            stt_port: default_stt_port(),
        }
    }
}

fn default_stt_port() -> u16 {
    DEFAULT_STT_PORT
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum TtsSpeakMode {
    Manual,
    Auto,
}

impl Default for TtsSpeakMode {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TtsSettings {
    enabled: bool,
    speak_mode: TtsSpeakMode,
    port: u16,
    volume: f32,
    reference_path: String,
    #[serde(default)]
    runner_path: String,
    #[serde(default = "default_tts_model_id")]
    model_id: String,
    #[serde(default = "default_tts_language")]
    language: String,
    #[serde(default)]
    voice: String,
    #[serde(default = "default_true")]
    compact_pauses: bool,
}

impl Default for TtsSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            speak_mode: TtsSpeakMode::Auto,
            port: DEFAULT_TTS_PORT,
            volume: 1.0,
            reference_path: String::new(),
            runner_path: String::new(),
            model_id: default_tts_model_id(),
            language: default_tts_language(),
            voice: String::new(),
            compact_pauses: true,
        }
    }
}

fn default_tts_model_id() -> String {
    "chatterbox-turbo".to_string()
}

fn default_tts_language() -> String {
    "en".to_string()
}

fn default_system_prompt() -> String {
    DEFAULT_SYSTEM_PROMPT.to_string()
}

fn default_group_reactions() -> bool {
    true
}

fn default_group_use_examples() -> bool {
    false
}

fn default_true() -> bool {
    true
}

fn default_group_history_depth() -> u32 {
    24
}

fn default_group_summary_threshold() -> u32 {
    32
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct GroupSettings {
    #[serde(default)]
    rules: String,
    #[serde(default)]
    response_length: GroupResponseLength,
    #[serde(default = "default_group_reactions")]
    reactions: bool,
    #[serde(default = "default_group_use_examples")]
    use_examples: bool,
    #[serde(default = "default_group_history_depth")]
    history_depth: u32,
    #[serde(default = "default_group_summary_threshold")]
    summary_threshold: u32,
}

impl Default for GroupSettings {
    fn default() -> Self {
        Self {
            rules: String::new(),
            response_length: GroupResponseLength::default(),
            reactions: default_group_reactions(),
            use_examples: default_group_use_examples(),
            history_depth: default_group_history_depth(),
            summary_threshold: default_group_summary_threshold(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct PersonaSettings {
    #[serde(default)]
    name: String,
    #[serde(default)]
    description: String,
}

impl Default for PersonaSettings {
    fn default() -> Self {
        Self {
            name: String::new(),
            description: String::new(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct MemorySettings {
    #[serde(default = "default_memory_enabled")]
    enabled: bool,
    #[serde(default = "default_memory_use_in_replies")]
    use_in_replies: bool,
    #[serde(default = "default_memory_max_items")]
    max_items: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct LocalLlmSamplingSettings {
    #[serde(default = "default_sampling_temperature")]
    temperature: f32,
    #[serde(default = "default_sampling_top_p")]
    top_p: f32,
    #[serde(default = "default_sampling_top_k")]
    top_k: u32,
    #[serde(default = "default_sampling_min_p")]
    min_p: f32,
    #[serde(default = "default_sampling_repeat_penalty")]
    repeat_penalty: f32,
    #[serde(default = "default_sampling_repeat_last_n")]
    repeat_last_n: i32,
    #[serde(default = "default_sampling_presence_penalty")]
    presence_penalty: f32,
    #[serde(default = "default_sampling_frequency_penalty")]
    frequency_penalty: f32,
    #[serde(default = "default_sampling_max_tokens")]
    max_tokens: u32,
    #[serde(default = "default_sampling_seed")]
    seed: i64,
}

fn default_sampling_temperature() -> f32 { 0.7 }
fn default_sampling_top_p() -> f32 { 0.9 }
fn default_sampling_top_k() -> u32 { 40 }
fn default_sampling_min_p() -> f32 { 0.05 }
fn default_sampling_repeat_penalty() -> f32 { 1.1 }
fn default_sampling_repeat_last_n() -> i32 { 64 }
fn default_sampling_presence_penalty() -> f32 { 0.0 }
fn default_sampling_frequency_penalty() -> f32 { 0.0 }
fn default_sampling_max_tokens() -> u32 { 0 }
fn default_sampling_seed() -> i64 { -1 }

impl Default for LocalLlmSamplingSettings {
    fn default() -> Self {
        Self {
            temperature: default_sampling_temperature(),
            top_p: default_sampling_top_p(),
            top_k: default_sampling_top_k(),
            min_p: default_sampling_min_p(),
            repeat_penalty: default_sampling_repeat_penalty(),
            repeat_last_n: default_sampling_repeat_last_n(),
            presence_penalty: default_sampling_presence_penalty(),
            frequency_penalty: default_sampling_frequency_penalty(),
            max_tokens: default_sampling_max_tokens(),
            seed: default_sampling_seed(),
        }
    }
}

fn default_memory_enabled() -> bool {
    true
}

fn default_memory_use_in_replies() -> bool {
    true
}

fn default_memory_max_items() -> u32 {
    120
}

impl Default for MemorySettings {
    fn default() -> Self {
        Self {
            enabled: default_memory_enabled(),
            use_in_replies: default_memory_use_in_replies(),
            max_items: default_memory_max_items(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, Default)]
#[serde(rename_all = "lowercase")]
enum IdleIntensity {
    Low,
    #[default]
    Medium,
    High,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct AppSettings {
    gguf_path: String,
    context_size: u32,
    #[serde(default = "default_runner_path")]
    runner_path: String,
    #[serde(default = "default_port")]
    port: u16,
    #[serde(default)]
    kv_cache: KvCache,
    #[serde(default)]
    reasoning: Reasoning,
    #[serde(default)]
    context_mode: ContextMode,
    #[serde(default = "default_gpu_layers")]
    gpu_layers: i32,
    #[serde(default)]
    threads: u32,
    #[serde(default)]
    chat_template: String,
    #[serde(default)]
    runner_flavor: RunnerFlavor,
    active_character_id: String,
    #[serde(default = "default_window_height")]
    window_height: u16,
    #[serde(default = "default_chat_width")]
    chat_width: u16,
    #[serde(default)]
    chat_appearance: ChatAppearance,
    #[serde(default)]
    navbar_visibility: NavbarVisibility,
    #[serde(default)]
    hidden_navbar_buttons: Vec<String>,
    #[serde(default)]
    view_mode: ViewMode,
    #[serde(default = "default_theme")]
    theme: String,
    #[serde(default = "default_legacy_ui_language")]
    ui_language: String,
    #[serde(default)]
    manual_music: bool,
    #[serde(default)]
    system_audio_dance: bool,
    #[serde(default)]
    launch_at_login: bool,
    #[serde(default)]
    start_with_chat: bool,
    #[serde(default)]
    start_with_model: bool,
    #[serde(default)]
    start_local_model: bool,
    #[serde(default)]
    local_vision: bool,
    #[serde(default)]
    api_vision: bool,
    #[serde(default)]
    mmproj_path: String,
    #[serde(default)]
    speech: SpeechSettings,
    #[serde(default)]
    tts: TtsSettings,
    #[serde(default)]
    group: GroupSettings,
    #[serde(default)]
    persona: PersonaSettings,
    #[serde(default)]
    memory: MemorySettings,
    #[serde(default)]
    model_mode: ModelMode,
    #[serde(default)]
    api: ApiSettings,
    #[serde(default)]
    local_model_sampling_by_path: std::collections::HashMap<String, LocalLlmSamplingSettings>,
}

fn default_runner_path() -> String {
    DEFAULT_RUNNER_PATH.to_string()
}

fn default_port() -> u16 {
    DEFAULT_PORT
}

fn default_gpu_layers() -> i32 {
    99
}

fn default_window_height() -> u16 {
    DEFAULT_WINDOW_HEIGHT
}

fn default_chat_width() -> u16 {
    DEFAULT_CHAT_WIDTH
}

fn default_theme() -> String {
    "dark".to_string()
}

/// Settings written before localization existed have no `uiLanguage` field.
/// Those installs keep the Russian interface they already had, while a fresh
/// install gets the English default from `AppSettings::default()`.
fn default_legacy_ui_language() -> String {
    "ru".to_string()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            gguf_path: String::new(),
            context_size: 8192,
            runner_path: default_runner_path(),
            port: default_port(),
            kv_cache: KvCache::default(),
            reasoning: Reasoning::default(),
            context_mode: ContextMode::default(),
            gpu_layers: default_gpu_layers(),
            threads: 0,
            chat_template: String::new(),
            runner_flavor: RunnerFlavor::default(),
            active_character_id: DEFAULT_CHARACTER_ID.to_string(),
            window_height: DEFAULT_WINDOW_HEIGHT,
            chat_width: DEFAULT_CHAT_WIDTH,
            chat_appearance: ChatAppearance::default(),
            navbar_visibility: NavbarVisibility::default(),
            hidden_navbar_buttons: Vec::new(),
            view_mode: ViewMode::default(),
            theme: default_theme(),
            ui_language: "en".to_string(),
            manual_music: false,
            system_audio_dance: false,
            launch_at_login: false,
            start_with_chat: false,
            start_with_model: false,
            start_local_model: false,
            local_vision: false,
            api_vision: false,
            mmproj_path: String::new(),
            speech: SpeechSettings::default(),
            tts: TtsSettings::default(),
            group: GroupSettings::default(),
            persona: PersonaSettings::default(),
            memory: MemorySettings::default(),
            model_mode: ModelMode::default(),
            api: ApiSettings::default(),
            local_model_sampling_by_path: std::collections::HashMap::new(),
        }
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ModelStatus {
    status: String,
    message: String,
}

struct ModelProcess {
    child: Option<Child>,
    status: String,
    message: String,
}

#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
struct ModelPid {
    pid: u32,
    port: u16,
}

struct SttProcess {
    child: Option<Child>,
    status: String,
    message: String,
}

#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
struct SttPid {
    pid: u32,
    port: u16,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SpeechModelInfo {
    quant: SpeechQuant,
    file_name: String,
    path: String,
    exists: bool,
    size: u64,
    expected_size: u64,
    valid: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SpeechRuntimeInfo {
    available: bool,
    binary_path: String,
    version: &'static str,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct SpeechDownloadProgress {
    quant: SpeechQuant,
    loaded: u64,
    total: u64,
    percent: u32,
    done: bool,
    cancelled: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TtsModelInfo {
    id: String,
    label: String,
    language_tag: String,
    description: String,
    repo: String,
    model_file: String,
    model_size: u64,
    model_sha256: String,
    mmproj_file: String,
    mmproj_size: u64,
    mmproj_sha256: String,
    model_path: String,
    model_exists: bool,
    model_valid: bool,
    mmproj_path: String,
    mmproj_exists: bool,
    mmproj_valid: bool,
    size: u64,
    expected_size: u64,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TtsDownloadProgress {
    model_id: String,
    file: String,
    loaded: u64,
    total: u64,
    percent: u32,
    done: bool,
    cancelled: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TtsRunnerInfo {
    path: String,
    exists: bool,
    supported: bool,
    version: String,
    message: String,
}

#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(rename_all = "camelCase")]
struct TtsPid {
    pid: u32,
    port: u16,
}

struct TtsProcess {
    child: Option<Child>,
    status: String,
    message: String,
}

impl Default for TtsProcess {
    fn default() -> Self {
        Self {
            child: None,
            status: "idle".to_string(),
            message: String::new(),
        }
    }
}

impl TtsProcess {
    fn status(&self) -> ModelStatus {
        ModelStatus {
            status: self.status.clone(),
            message: self.message.clone(),
        }
    }
}

impl Default for SttProcess {
    fn default() -> Self {
        Self {
            child: None,
            status: "idle".to_string(),
            message: String::new(),
        }
    }
}

impl SttProcess {
    fn status(&self) -> ModelStatus {
        ModelStatus {
            status: self.status.clone(),
            message: self.message.clone(),
        }
    }
}

impl Default for ModelProcess {
    fn default() -> Self {
        Self {
            child: None,
            status: "idle".to_string(),
            message: String::new(),
        }
    }
}

impl ModelProcess {
    fn status(&self) -> ModelStatus {
        ModelStatus {
            status: self.status.clone(),
            message: self.message.clone(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Character {
    id: String,
    name: String,
    #[serde(default = "default_system_prompt")]
    system_prompt: String,
    #[serde(default)]
    prompt: String,
    #[serde(default)]
    examples: String,
    model_id: String,
    #[serde(default)]
    model_ids: Vec<String>,
    #[serde(default)]
    avatar: Option<String>,
    #[serde(default = "default_true")]
    real_time: bool,
    #[serde(default = "default_true")]
    idle_activity: bool,
    #[serde(default)]
    idle_intensity: IdleIntensity,
    #[serde(default = "default_true")]
    music_reactivity: bool,
    #[serde(default = "default_true")]
    interaction_responses: bool,
    #[serde(default = "default_true")]
    proactive: bool,
}

impl Default for Character {
    fn default() -> Self {
        Self {
            id: DEFAULT_CHARACTER_ID.to_string(),
            name: tr!("Character", "Персонаж"),
            system_prompt: default_system_prompt(),
            prompt: String::new(),
            examples: String::new(),
            model_id: DEFAULT_MODEL_ID.to_string(),
            model_ids: Vec::new(),
            avatar: None,
            real_time: true,
            idle_activity: true,
            idle_intensity: IdleIntensity::Medium,
            music_reactivity: true,
            interaction_responses: true,
            proactive: true,
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct StoredCharacter {
    id: String,
    name: String,
    #[serde(default)]
    system_prompt: Option<String>,
    #[serde(default)]
    prompt: String,
    #[serde(default)]
    examples: Option<String>,
    model_id: String,
    #[serde(default)]
    model_ids: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    avatar: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    avatar_file: Option<String>,
    #[serde(default = "default_true")]
    real_time: bool,
    #[serde(default = "default_true")]
    idle_activity: bool,
    #[serde(default)]
    idle_intensity: IdleIntensity,
    #[serde(default = "default_true")]
    music_reactivity: bool,
    #[serde(default = "default_true")]
    interaction_responses: bool,
    #[serde(default = "default_true")]
    proactive: bool,
}

impl From<&Character> for StoredCharacter {
    fn from(character: &Character) -> Self {
        Self {
            id: character.id.clone(),
            name: character.name.clone(),
            system_prompt: Some(character.system_prompt.clone()),
            prompt: character.prompt.clone(),
            examples: Some(character.examples.clone()),
            model_id: character.model_id.clone(),
            model_ids: character.model_ids.clone(),
            avatar: character.avatar.clone(),
            avatar_file: None,
            real_time: character.real_time,
            idle_activity: character.idle_activity,
            idle_intensity: character.idle_intensity,
            music_reactivity: character.music_reactivity,
            interaction_responses: character.interaction_responses,
            proactive: character.proactive,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PrereleaseCharacterSeed {
    id: String,
    name: String,
    #[serde(default = "default_system_prompt")]
    system_prompt: String,
    #[serde(default)]
    prompt: String,
    #[serde(default)]
    examples: String,
    model_id: String,
    model_ids: Vec<String>,
    avatar_file: String,
    #[serde(default = "default_true")]
    real_time: bool,
    #[serde(default = "default_true")]
    idle_activity: bool,
    #[serde(default)]
    idle_intensity: IdleIntensity,
    #[serde(default = "default_true")]
    music_reactivity: bool,
    #[serde(default = "default_true")]
    interaction_responses: bool,
    #[serde(default = "default_true")]
    proactive: bool,
}

fn normalize_character_models(characters: &mut [StoredCharacter]) {
    for character in characters.iter_mut() {
        if character.system_prompt.is_none() {
            character.system_prompt = Some(default_system_prompt());
        }
        if character.examples.is_none() {
            character.examples = Some(String::new());
        }
        if character.model_id.is_empty() {
            character.model_id = DEFAULT_MODEL_ID.to_string();
        }
        if character.model_id != DEFAULT_MODEL_ID
            && !character.model_ids.contains(&character.model_id)
        {
            character.model_ids.insert(0, character.model_id.clone());
        }
        let mut seen = HashSet::new();
        character
            .model_ids
            .retain(|id| id != DEFAULT_MODEL_ID && seen.insert(id.clone()));
    }
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct BackgroundInfo {
    #[serde(default)]
    id: String,
    #[serde(default)]
    file_name: String,
    #[serde(default)]
    name: String,
}

#[derive(Serialize, Deserialize, Default)]
struct BackgroundLibrary {
    #[serde(default)]
    items: Vec<BackgroundInfo>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct CharacterBackgrounds {
    #[serde(default = "default_background_id")]
    active_id: String,
    #[serde(default)]
    attached_ids: Vec<String>,
}

fn default_background_id() -> String {
    DEFAULT_BACKGROUND_ID.to_string()
}

fn normalize_character_backgrounds(state: &mut CharacterBackgrounds) {
    if state.active_id.is_empty() {
        state.active_id = DEFAULT_BACKGROUND_ID.to_string();
    }
    if state.active_id != DEFAULT_BACKGROUND_ID
        && !state.attached_ids.contains(&state.active_id)
    {
        state.attached_ids.insert(0, state.active_id.clone());
    }
    let mut seen = HashSet::new();
    state.attached_ids.retain(|id| {
        id != DEFAULT_BACKGROUND_ID && !id.is_empty() && seen.insert(id.clone())
    });
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "lowercase")]
enum MessageFrom {
    Bot,
    User,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ChatMessage {
    id: String,
    text: String,
    from: MessageFrom,
    #[serde(default)]
    reaction: Option<String>,
    #[serde(default)]
    pending: bool,
    #[serde(default)]
    speaker_id: Option<String>,
    #[serde(default)]
    created_at: Option<u64>,
    #[serde(default)]
    image_file: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ChatSummary {
    text: String,
    up_to_message_id: String,
    updated_at: u64,
}

impl Default for ChatSummary {
    fn default() -> Self {
        Self {
            text: String::new(),
            up_to_message_id: String::new(),
            updated_at: 0,
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct MemoryItem {
    #[serde(default)]
    id: String,
    #[serde(default)]
    scope: String,
    #[serde(default)]
    kind: String,
    #[serde(default)]
    text: String,
    #[serde(default)]
    confidence: f64,
    #[serde(default)]
    created_at: u64,
    #[serde(default)]
    last_seen_at: u64,
    #[serde(default)]
    source_message_id: String,
    #[serde(default)]
    pinned: bool,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ViewTransform {
    yaw: f64,
    pitch: f64,
    offset_x: f64,
    offset_y: f64,
    zoom: f64,
}

impl Default for ViewTransform {
    fn default() -> Self {
        Self {
            yaw: 0.0,
            pitch: 0.0,
            offset_x: 0.0,
            offset_y: 0.0,
            zoom: 1.0,
        }
    }
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|error| error.to_string())
}

fn prerelease_resources_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let mut candidates = Vec::new();
    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("resources").join("prerelease"));
        candidates.push(resource_dir.join("prerelease"));
    }
    if let Ok(current_dir) = std::env::current_dir() {
        candidates.push(current_dir.join("resources/prerelease"));
    }

    for candidate in candidates {
        if candidate.join("default-character.json").is_file()
            && candidate.join("settings.json").is_file()
        {
            return Ok(candidate);
        }
    }
    Err(tr!("Pre-release resources were not found", "Не найдены ресурсы пре-релиза"))
}

fn json_path(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join(name))
}

fn read_json<T: DeserializeOwned>(app: &AppHandle, name: &str, default: T) -> Result<T, String> {
    let path = json_path(app, name)?;
    if !path.exists() {
        return Ok(default);
    }
    let raw = fs::read_to_string(path).map_err(|error| error.to_string())?;
    serde_json::from_str(&raw).map_err(|error| error.to_string())
}

fn write_json<T: Serialize + ?Sized>(app: &AppHandle, name: &str, value: &T) -> Result<(), String> {
    let dir = data_dir(app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let raw = serde_json::to_string_pretty(value).map_err(|error| error.to_string())?;
    fs::write(json_path(app, name)?, raw).map_err(|error| error.to_string())
}

fn models_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("vrm_models"))
}

fn vrm_previews_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("vrm_previews"))
}

fn vrm_preview_file_name(model_id: &str) -> String {
    let safe = safe_file_name(model_id);
    if safe.to_ascii_lowercase().ends_with(".vrm") {
        format!("{}.jpg", &safe[..safe.len() - 4])
    } else {
        format!("{safe}.jpg")
    }
}

fn backgrounds_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("backgrounds"))
}

fn avatars_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join(AVATARS_DIR))
}

fn avatar_extension(mime: &str) -> Option<&'static str> {
    match mime.trim().to_ascii_lowercase().as_str() {
        "image/jpeg" | "image/jpg" => Some("jpg"),
        "image/png" => Some("png"),
        "image/webp" => Some("webp"),
        _ => None,
    }
}

fn avatar_mime(file_name: &str) -> Option<&'static str> {
    let lower = file_name.to_ascii_lowercase();
    if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some("image/jpeg")
    } else if lower.ends_with(".png") {
        Some("image/png")
    } else if lower.ends_with(".webp") {
        Some("image/webp")
    } else {
        None
    }
}

fn safe_avatar_file_name(character_id: &str, extension: &str) -> String {
    let stem: String = character_id
        .chars()
        .map(|char| {
            if char.is_ascii_alphanumeric() || char == '-' || char == '_' {
                char
            } else {
                '_'
            }
        })
        .collect();
    let stem = if stem.is_empty() {
        "avatar".to_string()
    } else {
        stem
    };
    format!("{stem}.{extension}")
}

fn parse_avatar_data_url(data_url: &str) -> Result<(String, Vec<u8>), String> {
    let rest = data_url
        .strip_prefix("data:")
        .ok_or_else(|| tr!("Invalid avatar format", "Некорректный формат аватара"))?;
    let (mime, payload) = rest
        .split_once(";base64,")
        .ok_or_else(|| tr!("Invalid avatar format", "Некорректный формат аватара"))?;
    let extension = avatar_extension(mime)
        .ok_or_else(|| tr!("Unsupported avatar format", "Неподдерживаемый формат аватара"))?;
    let bytes = base64::Engine::decode(&base64::engine::general_purpose::STANDARD, payload)
        .map_err(|error| error.to_string())?;
    if bytes.is_empty() {
        return Err(tr!("Empty avatar file", "Пустой файл аватара"));
    }
    Ok((extension.to_string(), bytes))
}

fn write_avatar_bytes(
    app: &AppHandle,
    character_id: &str,
    extension: &str,
    bytes: &[u8],
) -> Result<String, String> {
    let dir = avatars_dir(app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let file_name = safe_avatar_file_name(character_id, extension);
    let path = dir.join(&file_name);
    fs::write(&path, bytes).map_err(|error| error.to_string())?;
    let written = fs::read(&path).map_err(|error| error.to_string())?;
    if written != bytes {
        return Err(tr!("Couldn't validate the avatar file", "Не удалось проверить файл аватара"));
    }
    Ok(file_name)
}

fn write_avatar_data_url(
    app: &AppHandle,
    character_id: &str,
    data_url: &str,
) -> Result<String, String> {
    let (extension, bytes) = parse_avatar_data_url(data_url)?;
    write_avatar_bytes(app, character_id, &extension, &bytes)
}

fn read_avatar_data_url(app: &AppHandle, file_name: &str) -> Option<String> {
    let safe = safe_avatar_file_name_from_existing(file_name)?;
    let mime = avatar_mime(&safe)?;
    let bytes = fs::read(avatars_dir(app).ok()?.join(&safe)).ok()?;
    Some(format!(
        "data:{mime};base64,{}",
        base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes)
    ))
}

fn safe_avatar_file_name_from_existing(file_name: &str) -> Option<String> {
    let safe: String = file_name
        .chars()
        .map(|char| {
            if char.is_ascii_alphanumeric() || char == '-' || char == '_' || char == '.' {
                char
            } else {
                '_'
            }
        })
        .collect();
    if safe.contains("..") || safe.is_empty() || safe == "." {
        return None;
    }
    Some(safe)
}

fn remove_avatar_file(app: &AppHandle, file_name: &str) {
    if let (Some(safe), Ok(dir)) = (safe_avatar_file_name_from_existing(file_name), avatars_dir(app))
    {
        let _ = fs::remove_file(dir.join(safe));
    }
}

fn screenshots_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join(SCREENSHOTS_DIR))
}

fn safe_screenshot_file_name(file_name: &str) -> Result<String, String> {
    let safe: String = file_name
        .chars()
        .map(|char| {
            if char.is_ascii_alphanumeric() || char == '-' || char == '_' || char == '.' {
                char
            } else {
                '_'
            }
        })
        .collect();
    if safe.is_empty() || safe == "." || safe.contains("..") {
        return Err(tr!("Invalid screenshot file name", "Некорректное имя файла снимка"));
    }
    Ok(safe)
}

#[tauri::command]
fn capture_screen() -> Result<String, String> {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let tmp = std::env::temp_dir().join(format!("vrm-screen-{}-{stamp}.png", std::process::id()));

    #[cfg(target_os = "macos")]
    let output = Command::new("/usr/sbin/screencapture")
        .arg("-x")
        .arg("-t")
        .arg("png")
        .arg(&tmp)
        .output();

    #[cfg(windows)]
    let output = {
        let script = format!(
            "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; \
             $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; \
             $bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height; \
             $graphics = [System.Drawing.Graphics]::FromImage($bmp); \
             $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size); \
             $bmp.Save('{}', [System.Drawing.Imaging.ImageFormat]::Png); \
             $graphics.Dispose(); $bmp.Dispose()",
            tmp.to_string_lossy().replace('\'', "''")
        );
        let mut command = Command::new("powershell");
        command.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ]);
        platform::hide_console(&mut command);
        command.output()
    };

    #[cfg(all(not(target_os = "macos"), not(windows)))]
    return Err(tr!(
        "Screenshots aren't supported on this platform yet",
        "Снимки экрана пока не поддерживаются на этой платформе"
    ));

    #[cfg(any(target_os = "macos", windows))]
    {
        let output = output.map_err(|error| {
            tr!(
                "Couldn't take a screenshot: {error}",
                "Не удалось сделать снимок экрана: {error}"
            )
        })?;
        if !output.status.success() {
            let _ = fs::remove_file(&tmp);
            let detail = String::from_utf8_lossy(&output.stderr).trim().to_string();
            return Err(tr!(
                "Couldn't take a screenshot: {}",
                "Не удалось сделать снимок экрана: {}",
                if detail.is_empty() {
                    output.status.to_string()
                } else {
                    detail
                }
            ));
        }
        let bytes = fs::read(&tmp).map_err(|error| error.to_string())?;
        let _ = fs::remove_file(&tmp);
        Ok(format!(
            "data:image/png;base64,{}",
            base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes)
        ))
    }
}

#[tauri::command]
fn save_chat_image(app: AppHandle, name: String, bytes: Vec<u8>) -> Result<(), String> {
    let safe = safe_screenshot_file_name(&name)?;
    let dir = screenshots_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    fs::write(dir.join(&safe), &bytes).map_err(|error| error.to_string())
}

#[tauri::command]
fn read_chat_image(app: AppHandle, file_name: String) -> Result<String, String> {
    let safe = safe_screenshot_file_name(&file_name)?;
    let bytes = fs::read(screenshots_dir(&app)?.join(&safe)).map_err(|error| error.to_string())?;
    Ok(format!(
        "data:image/jpeg;base64,{}",
        base64::Engine::encode(&base64::engine::general_purpose::STANDARD, bytes)
    ))
}

#[tauri::command]
fn open_chat_image(app: AppHandle, file_name: String) -> Result<(), String> {
    let safe = safe_screenshot_file_name(&file_name)?;
    let path = screenshots_dir(&app)?.join(safe);
    if !path.exists() {
        return Err(tr!("Screenshot file not found", "Файл снимка не найден"));
    }
    Command::new("open")
        .arg(&path)
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

fn prune_avatar_files(app: &AppHandle, keep: &HashSet<String>) -> Result<(), String> {
    let dir = avatars_dir(app)?;
    if !dir.exists() {
        return Ok(());
    }
    for entry in fs::read_dir(dir).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if !entry.path().is_file() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if !keep.contains(&name) {
            fs::remove_file(entry.path()).map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

fn backup_characters(app: &AppHandle) -> Result<(), String> {
    let source = json_path(app, CHARACTERS_FILE)?;
    let backup = json_path(app, CHARACTERS_BACKUP_FILE)?;
    if source.exists() && !backup.exists() {
        fs::copy(source, backup).map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn persist_characters(app: &AppHandle, characters: &[StoredCharacter]) -> Result<(), String> {
    write_json(app, CHARACTERS_FILE, characters)
}

fn speech_models_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("speech_models").join("parakeet-redux"))
}

fn speech_model_path(app: &AppHandle, quant: SpeechQuant) -> Result<PathBuf, String> {
    Ok(speech_models_dir(app)?.join(quant.file_name()))
}

fn crispasr_runtime_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let binary_name = "crispasr";
    let dylib_name = "libc2pa_c.dylib";
    let mut candidates = Vec::new();

    if let Ok(resource_dir) = app.path().resource_dir() {
        candidates.push(resource_dir.join("resources").join("crispasr-macos-arm64"));
        candidates.push(resource_dir.join("crispasr-macos-arm64"));
    }
    if let Ok(current_dir) = std::env::current_dir() {
        candidates.push(current_dir.join("resources/crispasr-macos-arm64"));
    }

    for candidate in candidates {
        if candidate.join(binary_name).is_file() && candidate.join(dylib_name).is_file() {
            return Ok(candidate);
        }
    }

    Err(tr!("Bundled CrispASR not found", "Встроенный CrispASR не найден"))
}

fn safe_file_name(name: &str) -> String {
    let mut result: String = name
        .chars()
        .map(|char| {
            if char.is_ascii_alphanumeric() || char == '-' || char == '_' || char == '.' {
                char
            } else {
                '_'
            }
        })
        .collect();

    while result.contains("..") {
        result = result.replace("..", ".");
    }
    if result.is_empty() || result == "." {
        result = "model".to_string();
    }
    if !result.to_ascii_lowercase().ends_with(".vrm") {
        result.push_str(".vrm");
    }
    result
}

fn safe_background_file_name(name: &str) -> String {
    let mut result: String = name
        .chars()
        .map(|char| {
            if char.is_ascii_alphanumeric() || char == '-' || char == '_' || char == '.' {
                char
            } else {
                '_'
            }
        })
        .collect();
    while result.contains("..") {
        result = result.replace("..", ".");
    }
    if result.is_empty() || result == "." {
        result = "background.jpg".to_string();
    }
    result
}

fn unique_file_name(dir: &Path, name: &str) -> String {
    let base = safe_file_name(name);
    let stem = if base.to_ascii_lowercase().ends_with(".vrm") {
        base[..base.len() - 4].to_string()
    } else {
        base.clone()
    };
    let mut candidate = base;
    let mut index = 1;

    while dir.join(&candidate).exists() {
        candidate = format!("{}-{}.vrm", stem, index);
        index += 1;
    }
    candidate
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

fn seed_prerelease_settings(app: &AppHandle) -> Result<(), String> {
    let dir = prerelease_resources_dir(app)?;
    let raw = fs::read_to_string(dir.join("settings.json")).map_err(|error| error.to_string())?;
    let settings: AppSettings =
        serde_json::from_str(&raw).map_err(|error| error.to_string())?;
    write_json(app, SETTINGS_FILE, &settings)
}

fn seed_prerelease_characters(app: &AppHandle) -> Result<Vec<StoredCharacter>, String> {
    let dir = prerelease_resources_dir(app)?;
    let raw = fs::read_to_string(dir.join("default-character.json"))
        .map_err(|error| error.to_string())?;
    let seed: PrereleaseCharacterSeed =
        serde_json::from_str(&raw).map_err(|error| error.to_string())?;

    let avatar_file = if seed.avatar_file.trim().is_empty() {
        None
    } else {
        let avatar_path = dir.join(&seed.avatar_file);
        if avatar_path.is_file() {
            let avatar_bytes = fs::read(&avatar_path).map_err(|error| error.to_string())?;
            Some(write_avatar_bytes(app, &seed.id, "jpg", &avatar_bytes)?)
        } else {
            None
        }
    };

    let destination = models_dir(app)?;
    fs::create_dir_all(&destination).map_err(|error| error.to_string())?;
    for file_name in &seed.model_ids {
        let source = dir.join(file_name);
        let target = destination.join(safe_file_name(file_name));
        if source.is_file() && !target.exists() {
            fs::copy(source, target).map_err(|error| error.to_string())?;
        }
    }

    let mut characters = vec![StoredCharacter {
        id: if seed.id.is_empty() {
            DEFAULT_CHARACTER_ID.to_string()
        } else {
            seed.id
        },
        name: seed.name,
        system_prompt: Some(seed.system_prompt),
        prompt: seed.prompt,
        examples: Some(seed.examples),
        model_id: if seed.model_id.trim().is_empty() {
            DEFAULT_MODEL_ID.to_string()
        } else {
            seed.model_id
        },
        model_ids: seed.model_ids,
        avatar: None,
        avatar_file,
        real_time: seed.real_time,
        idle_activity: seed.idle_activity,
        idle_intensity: seed.idle_intensity,
        music_reactivity: seed.music_reactivity,
        interaction_responses: seed.interaction_responses,
        proactive: seed.proactive,
    }];
    normalize_character_models(&mut characters);
    Ok(characters)
}

#[tauri::command]
fn read_settings(app: AppHandle) -> Result<AppSettings, String> {
    if IS_PRERELEASE && !json_path(&app, SETTINGS_FILE)?.exists() {
        if let Err(error) = seed_prerelease_settings(&app) {
            eprintln!("Не удалось загрузить настройки пре-релиза: {error}");
        }
    }
    read_json(&app, SETTINGS_FILE, AppSettings::default())
}

#[cfg(desktop)]
fn sync_autostart(app: &AppHandle, enabled: bool) {
    use tauri_plugin_autostart::ManagerExt;
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    if let Err(error) = result {
        eprintln!("Не удалось синхронизировать автозапуск: {error}");
    }
}

#[tauri::command]
fn write_settings(app: AppHandle, settings: AppSettings) -> Result<(), String> {
    if settings.tts.port == settings.port || settings.tts.port == settings.speech.stt_port {
        return Err(tr!(
            "The TTS port must differ from the LLM and STT ports",
            "TTS-порт должен отличаться от портов LLM и STT"
        ));
    }
    write_json(&app, SETTINGS_FILE, &settings)?;
    set_ui_language(&settings.ui_language);
    let _ = app.emit("ui-language-changed", settings.ui_language.clone());
    #[cfg(desktop)]
    sync_autostart(&app, settings.launch_at_login);
    Ok(())
}

#[tauri::command]
async fn api_chat_completion(
    base_url: String,
    api_key: String,
    model: String,
    body: serde_json::Value,
) -> Result<String, String> {
    let base = base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err(tr!("API Base URL is not set", "Не указан Base URL API"));
    }
    if model.trim().is_empty() {
        return Err(tr!("API model is not set", "Не указана модель API"));
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|error| error.to_string())?;
    let mut request = client
        .post(format!("{base}/chat/completions"))
        .header("Content-Type", "application/json");
    if !api_key.trim().is_empty() {
        request = request.header("Authorization", format!("Bearer {}", api_key.trim()));
    }

    let mut payload = body;
    if !payload.is_object() {
        payload = serde_json::json!({});
    }
    if let Some(map) = payload.as_object_mut() {
        map.insert(
            "model".to_string(),
            serde_json::Value::String(model.trim().to_string()),
        );
    }

    let response = request
        .json(&payload)
        .send()
        .await
        .map_err(|error| tr!("API request failed: {error}", "Ошибка запроса к API: {error}"))?;
    if !response.status().is_success() {
        let status = response.status();
        let raw = response.text().await.unwrap_or_default();
        let preview: String = raw.chars().take(300).collect();
        return Err(format!("HTTP {status}: {preview}"));
    }

    let data: serde_json::Value = response
        .json()
        .await
        .map_err(|error| tr!("Couldn't parse the API response: {error}", "Не удалось разобрать ответ API: {error}"))?;
    if let Some(message) = data
        .get("error")
        .and_then(|error| error.get("message"))
        .and_then(|value| value.as_str())
    {
        return Err(message.to_string());
    }
    let content = data
        .get("choices")
        .and_then(|value| value.get(0))
        .and_then(|choice| choice.get("message"))
        .and_then(|message| message.get("content"))
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .to_string();
    Ok(content)
}

#[tauri::command]
async fn api_list_models(base_url: String, api_key: String) -> Result<Vec<String>, String> {
    let base = base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err(tr!("API Base URL is not set", "Не указан Base URL API"));
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|error| error.to_string())?;
    let mut request = client.get(format!("{base}/models"));
    if !api_key.trim().is_empty() {
        request = request.header("Authorization", format!("Bearer {}", api_key.trim()));
    }

    let response = request
        .send()
        .await
        .map_err(|error| tr!("API request failed: {error}", "Ошибка запроса к API: {error}"))?;
    if !response.status().is_success() {
        let status = response.status();
        let raw = response.text().await.unwrap_or_default();
        let preview: String = raw.chars().take(300).collect();
        return Err(format!("HTTP {status}: {preview}"));
    }

    let data: serde_json::Value = response
        .json()
        .await
        .map_err(|error| tr!("Couldn't parse the model list: {error}", "Не удалось разобрать список моделей: {error}"))?;
    if let Some(message) = data
        .get("error")
        .and_then(|error| error.get("message"))
        .and_then(|value| value.as_str())
    {
        return Err(message.to_string());
    }
    let models = data
        .get("data")
        .and_then(|value| value.as_array())
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.get("id").and_then(|id| id.as_str()))
                .map(|id| id.to_string())
                .collect()
        })
        .unwrap_or_default();
    Ok(models)
}

#[tauri::command]
fn write_layout_settings(
    app: AppHandle,
    window_height: u16,
    chat_width: u16,
) -> Result<(), String> {
    let mut settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    settings.window_height = window_height.clamp(MIN_WINDOW_HEIGHT, DEFAULT_WINDOW_HEIGHT);
    settings.chat_width = chat_width.clamp(DEFAULT_CHAT_WIDTH, MAX_CHAT_WIDTH);
    write_json(&app, SETTINGS_FILE, &settings)
}

#[tauri::command]
fn write_theme(app: AppHandle, theme: String) -> Result<(), String> {
    if theme != "light" && theme != "dark" {
        return Err(tr!("Invalid theme", "Недопустимая тема"));
    }
    let mut settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    settings.theme = theme.clone();
    write_json(&app, SETTINGS_FILE, &settings)?;
    let _ = app.emit("theme-changed", theme);
    Ok(())
}

#[tauri::command]
fn write_ui_language(app: AppHandle, language: String) -> Result<(), String> {
    if language != "en" && language != "ru" {
        return Err(tr!(
            "Invalid interface language",
            "Недопустимый язык интерфейса"
        ));
    }
    let mut settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    settings.ui_language = language.clone();
    write_json(&app, SETTINGS_FILE, &settings)?;
    set_ui_language(&language);
    let _ = app.emit("ui-language-changed", language);
    Ok(())
}

#[tauri::command]
fn open_data_dir(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let dir = data_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    app.opener()
        .open_path(dir.to_string_lossy().to_string(), None::<&str>)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn set_active_character(app: AppHandle, character_id: String) -> Result<(), String> {
    let mut settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    settings.active_character_id = character_id;
    write_json(&app, SETTINGS_FILE, &settings)
}

#[tauri::command]
fn read_characters(app: AppHandle) -> Result<Vec<Character>, String> {
    let mut stored = read_json::<Vec<StoredCharacter>>(&app, CHARACTERS_FILE, Vec::new())?;
    if stored.is_empty() {
        let seeded = if IS_PRERELEASE {
            match seed_prerelease_characters(&app) {
                Ok(characters) => characters,
                Err(error) => {
                    eprintln!("Не удалось загрузить персонажа пре-релиза: {error}");
                    vec![StoredCharacter::from(&Character::default())]
                }
            }
        } else {
            vec![StoredCharacter::from(&Character::default())]
        };
        persist_characters(&app, &seeded)?;
        stored = seeded;
    }

    let before = serde_json::to_value(&stored).ok();
    normalize_character_models(&mut stored);
    let mut changed = before != serde_json::to_value(&stored).ok();

    let mut avatars: Vec<Option<String>> = Vec::new();
    for item in &mut stored {
        if let Some(file_name) = item.avatar_file.as_deref() {
            let resolved = read_avatar_data_url(&app, file_name);
            if resolved.is_none() {
                eprintln!("Не найден файл аватара: {file_name}");
            }
            avatars.push(resolved);
        } else if let Some(data_url) = item.avatar.clone() {
            match write_avatar_data_url(&app, &item.id, &data_url) {
                Ok(file_name) => {
                    item.avatar_file = Some(file_name);
                    item.avatar = None;
                    changed = true;
                    avatars.push(Some(data_url));
                }
                Err(error) => {
                    eprintln!("Не удалось перенести аватар файлом: {error}");
                    avatars.push(Some(data_url));
                }
            }
        } else {
            avatars.push(None);
        }
    }

    if changed {
        if let Err(error) = backup_characters(&app) {
            eprintln!("Не удалось сделать резервную копию персонажей: {error}");
        }
        persist_characters(&app, &stored)?;
    }

    Ok(stored
        .iter()
        .zip(avatars.into_iter())
        .map(|(item, avatar)| Character {
            id: item.id.clone(),
            name: item.name.clone(),
            system_prompt: item
                .system_prompt
                .clone()
                .unwrap_or_else(default_system_prompt),
            prompt: item.prompt.clone(),
            examples: item.examples.clone().unwrap_or_default(),
            model_id: item.model_id.clone(),
            model_ids: item.model_ids.clone(),
            avatar,
            real_time: item.real_time,
            idle_activity: item.idle_activity,
            idle_intensity: item.idle_intensity,
            music_reactivity: item.music_reactivity,
            interaction_responses: item.interaction_responses,
            proactive: item.proactive,
        })
        .collect())
}

#[tauri::command]
fn write_characters(app: AppHandle, characters: Vec<Character>) -> Result<(), String> {
    if characters.is_empty() {
        return Err(tr!("At least one character is required", "Нужен хотя бы один персонаж"));
    }

    let previous = read_json::<Vec<StoredCharacter>>(&app, CHARACTERS_FILE, Vec::new())?;
    let mut previous_by_id: HashMap<String, StoredCharacter> =
        previous.into_iter().map(|item| (item.id.clone(), item)).collect();

    let mut next: Vec<StoredCharacter> = Vec::new();
    for character in &characters {
        let old = previous_by_id.remove(&character.id);
        let existing_file = old.as_ref().and_then(|item| item.avatar_file.clone());
        let existing_url = existing_file
            .as_deref()
            .and_then(|file_name| read_avatar_data_url(&app, file_name));

        let mut stored = StoredCharacter::from(character);
        stored.avatar = None;

        match character.avatar.as_deref() {
            Some(url) if Some(url) == existing_url.as_deref() => {
                stored.avatar_file = existing_file;
            }
            Some(url) => match write_avatar_data_url(&app, &character.id, url) {
                Ok(file_name) => {
                    if let Some(old_file) = existing_file.as_ref() {
                        if old_file != &file_name {
                            remove_avatar_file(&app, old_file);
                        }
                    }
                    stored.avatar_file = Some(file_name);
                }
                Err(error) => {
                    eprintln!("Не удалось сохранить аватар файлом: {error}");
                    if old.as_ref().and_then(|item| item.avatar_file.clone()).is_some() {
                        stored.avatar_file = existing_file;
                    } else {
                        stored.avatar = character.avatar.clone();
                    }
                }
            },
            None => {
                if let Some(old_file) = existing_file.as_ref() {
                    remove_avatar_file(&app, old_file);
                }
            }
        }

        next.push(stored);
    }

    normalize_character_models(&mut next);
    let keep: HashSet<String> = next
        .iter()
        .filter_map(|item| item.avatar_file.clone())
        .collect();
    if let Err(error) = prune_avatar_files(&app, &keep) {
        eprintln!("Не удалось удалить лишние файлы аватаров: {error}");
    }
    backup_characters(&app)?;
    persist_characters(&app, &next)
}

#[tauri::command]
fn read_chat(app: AppHandle, character_id: String) -> Result<Vec<ChatMessage>, String> {
    let chats = read_json::<HashMap<String, Vec<ChatMessage>>>(&app, CHATS_FILE, HashMap::new())?;
    Ok(chats.get(&character_id).cloned().unwrap_or_default())
}

#[tauri::command]
fn append_chat_message(
    app: AppHandle,
    character_id: String,
    message: ChatMessage,
) -> Result<(), String> {
    let mut chats =
        read_json::<HashMap<String, Vec<ChatMessage>>>(&app, CHATS_FILE, HashMap::new())?;
    chats.entry(character_id).or_default().push(message);
    write_json(&app, CHATS_FILE, &chats)
}

#[tauri::command]
fn clear_chat(app: AppHandle, character_id: String) -> Result<(), String> {
    let mut chats =
        read_json::<HashMap<String, Vec<ChatMessage>>>(&app, CHATS_FILE, HashMap::new())?;
    chats.remove(&character_id);
    write_json(&app, CHATS_FILE, &chats)?;

    let mut summaries =
        read_json::<HashMap<String, ChatSummary>>(&app, SUMMARIES_FILE, HashMap::new())?;
    summaries.remove(&character_id);
    write_json(&app, SUMMARIES_FILE, &summaries)?;

    let mut memories =
        read_json::<HashMap<String, Vec<MemoryItem>>>(&app, MEMORY_FILE, HashMap::new())?;
    memories.remove(&character_id);
    write_json(&app, MEMORY_FILE, &memories)
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct GroupChatInfo {
    key: String,
    message_count: usize,
    last_at: u64,
}

#[tauri::command]
fn list_group_chats(app: AppHandle) -> Result<Vec<GroupChatInfo>, String> {
    let chats = read_json::<HashMap<String, Vec<ChatMessage>>>(&app, CHATS_FILE, HashMap::new())?;
    let summaries =
        read_json::<HashMap<String, ChatSummary>>(&app, SUMMARIES_FILE, HashMap::new())?;
    let mut result: Vec<GroupChatInfo> = chats
        .into_iter()
        .filter(|(key, messages)| key.starts_with("group:") && !messages.is_empty())
        .map(|(key, messages)| {
            let last_message = messages
                .iter()
                .filter_map(|message| message.created_at)
                .max()
                .unwrap_or(0);
            let last_summary = summaries
                .get(&key)
                .map(|summary| summary.updated_at)
                .unwrap_or(0);
            GroupChatInfo {
                key,
                message_count: messages.len(),
                last_at: last_message.max(last_summary),
            }
        })
        .collect();
    result.sort_by(|a, b| b.last_at.cmp(&a.last_at).then_with(|| a.key.cmp(&b.key)));
    Ok(result)
}

#[tauri::command]
fn mark_chat_messages_read(
    app: AppHandle,
    character_id: String,
    ids: Vec<String>,
) -> Result<(), String> {
    let mut chats =
        read_json::<HashMap<String, Vec<ChatMessage>>>(&app, CHATS_FILE, HashMap::new())?;
    if let Some(messages) = chats.get_mut(&character_id) {
        let wanted: HashSet<String> = ids.into_iter().collect();
        for message in messages.iter_mut() {
            if wanted.contains(&message.id) {
                message.pending = false;
            }
        }
    }
    write_json(&app, CHATS_FILE, &chats)
}

#[tauri::command]
fn read_chat_summary(app: AppHandle, character_id: String) -> Result<ChatSummary, String> {
    let summaries =
        read_json::<HashMap<String, ChatSummary>>(&app, SUMMARIES_FILE, HashMap::new())?;
    Ok(summaries.get(&character_id).cloned().unwrap_or_default())
}

#[tauri::command]
fn write_chat_summary(
    app: AppHandle,
    character_id: String,
    summary: ChatSummary,
) -> Result<(), String> {
    let mut summaries =
        read_json::<HashMap<String, ChatSummary>>(&app, SUMMARIES_FILE, HashMap::new())?;
    summaries.insert(character_id, summary);
    write_json(&app, SUMMARIES_FILE, &summaries)
}

#[tauri::command]
fn read_memories(app: AppHandle, character_id: String) -> Result<Vec<MemoryItem>, String> {
    let memories =
        read_json::<HashMap<String, Vec<MemoryItem>>>(&app, MEMORY_FILE, HashMap::new())?;
    Ok(memories.get(&character_id).cloned().unwrap_or_default())
}

#[tauri::command]
fn write_memories(
    app: AppHandle,
    character_id: String,
    items: Vec<MemoryItem>,
) -> Result<(), String> {
    let mut memories =
        read_json::<HashMap<String, Vec<MemoryItem>>>(&app, MEMORY_FILE, HashMap::new())?;
    if items.is_empty() {
        memories.remove(&character_id);
    } else {
        memories.insert(character_id, items);
    }
    write_json(&app, MEMORY_FILE, &memories)
}

#[tauri::command]
fn delete_memories(app: AppHandle, character_id: String) -> Result<(), String> {
    let mut memories =
        read_json::<HashMap<String, Vec<MemoryItem>>>(&app, MEMORY_FILE, HashMap::new())?;
    memories.remove(&character_id);
    write_json(&app, MEMORY_FILE, &memories)
}

#[tauri::command]
fn read_view_transform(app: AppHandle, character_id: String) -> Result<ViewTransform, String> {
    let views = read_json::<HashMap<String, ViewTransform>>(&app, VIEWS_FILE, HashMap::new())?;
    Ok(views.get(&character_id).cloned().unwrap_or_default())
}

#[tauri::command]
fn write_view_transform(
    app: AppHandle,
    character_id: String,
    transform: ViewTransform,
) -> Result<(), String> {
    let mut views = read_json::<HashMap<String, ViewTransform>>(&app, VIEWS_FILE, HashMap::new())?;
    views.insert(character_id, transform);
    write_json(&app, VIEWS_FILE, &views)
}

fn new_background_id() -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    format!("bg-{}-{}", now, std::process::id())
}

#[tauri::command]
fn list_backgrounds(app: AppHandle) -> Result<Vec<BackgroundInfo>, String> {
    let library =
        read_json::<BackgroundLibrary>(&app, BACKGROUNDS_FILE, BackgroundLibrary::default())?;
    Ok(library.items)
}

#[tauri::command]
fn save_background(app: AppHandle, name: String, bytes: Vec<u8>) -> Result<BackgroundInfo, String> {
    let dir = backgrounds_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let mut library =
        read_json::<BackgroundLibrary>(&app, BACKGROUNDS_FILE, BackgroundLibrary::default())?;

    let mut id = new_background_id();
    while library.items.iter().any(|item| item.id == id) {
        id = new_background_id();
    }
    let file_name = format!("{id}.jpg");
    fs::write(dir.join(&file_name), bytes).map_err(|error| error.to_string())?;

    let item = BackgroundInfo {
        id,
        file_name,
        name: name.trim().to_string(),
    };
    library.items.push(item.clone());
    write_json(&app, BACKGROUNDS_FILE, &library)?;
    Ok(item)
}

#[tauri::command]
fn read_background(app: AppHandle, file_name: String) -> Result<Vec<u8>, String> {
    let safe_name = safe_background_file_name(&file_name);
    if safe_name != file_name {
        return Err(tr!("Invalid background file name", "Недопустимое имя файла фона"));
    }
    fs::read(backgrounds_dir(&app)?.join(safe_name)).map_err(|error| error.to_string())
}

#[tauri::command]
fn rename_background(app: AppHandle, id: String, name: String) -> Result<String, String> {
    let mut library =
        read_json::<BackgroundLibrary>(&app, BACKGROUNDS_FILE, BackgroundLibrary::default())?;
    let item = library
        .items
        .iter_mut()
        .find(|item| item.id == id)
        .ok_or_else(|| tr!("Background not found", "Фон не найден"))?;
    item.name = name.trim().to_string();
    let next = item.name.clone();
    write_json(&app, BACKGROUNDS_FILE, &library)?;
    Ok(next)
}

#[tauri::command]
fn delete_background(app: AppHandle, id: String) -> Result<(), String> {
    let mut library =
        read_json::<BackgroundLibrary>(&app, BACKGROUNDS_FILE, BackgroundLibrary::default())?;
    let index = library
        .items
        .iter()
        .position(|item| item.id == id)
        .ok_or_else(|| tr!("Background not found", "Фон не найден"))?;
    let item = library.items.remove(index);
    let _ = fs::remove_file(backgrounds_dir(&app)?.join(&item.file_name));
    write_json(&app, BACKGROUNDS_FILE, &library)?;

    let mut states = read_json::<HashMap<String, CharacterBackgrounds>>(
        &app,
        CHARACTER_BACKGROUNDS_FILE,
        HashMap::new(),
    )?;
    for state in states.values_mut() {
        state.attached_ids.retain(|value| value != &id);
        if state.active_id == id {
            state.active_id = DEFAULT_BACKGROUND_ID.to_string();
        }
        normalize_character_backgrounds(state);
    }
    write_json(&app, CHARACTER_BACKGROUNDS_FILE, &states)
}

#[tauri::command]
fn read_character_backgrounds(
    app: AppHandle,
    character_id: String,
) -> Result<CharacterBackgrounds, String> {
    let states = read_json::<HashMap<String, CharacterBackgrounds>>(
        &app,
        CHARACTER_BACKGROUNDS_FILE,
        HashMap::new(),
    )?;
    Ok(states
        .get(&character_id)
        .cloned()
        .unwrap_or_else(CharacterBackgrounds::default))
}

#[tauri::command]
fn write_character_backgrounds(
    app: AppHandle,
    character_id: String,
    state: CharacterBackgrounds,
) -> Result<(), String> {
    let mut state = state;
    normalize_character_backgrounds(&mut state);
    let mut states = read_json::<HashMap<String, CharacterBackgrounds>>(
        &app,
        CHARACTER_BACKGROUNDS_FILE,
        HashMap::new(),
    )?;
    states.insert(character_id, state);
    write_json(&app, CHARACTER_BACKGROUNDS_FILE, &states)
}

#[tauri::command]
fn validate_gguf(path: String) -> bool {
    gguf::inspect_gguf(Path::new(&path)).is_ok()
}

#[tauri::command]
fn validate_runner(path: String) -> bool {
    runner::probe_runner_cached(Path::new(&path)).supported
}

#[tauri::command]
fn inspect_gguf(path: String) -> Result<gguf::GgufInfo, String> {
    gguf::inspect_gguf(Path::new(&path))
}

#[tauri::command]
fn runner_info(path: String) -> runner::RunnerInfo {
    runner::probe_runner_cached(Path::new(&path))
}

#[tauri::command]
fn platform_info() -> platform::PlatformInfo {
    platform::platform_info()
}

fn llm_runners_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("runners"))
}

fn llm_runner_binary_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(llm_runners_dir(app)?
        .join(LLM_RUNNER_DIR)
        .join(runner_binary_name()))
}

fn llm_runner_display_path(app: &AppHandle, settings: &AppSettings) -> Result<PathBuf, String> {
    if !settings.runner_path.trim().is_empty() {
        Ok(PathBuf::from(&settings.runner_path))
    } else {
        llm_runner_binary_path(app)
    }
}

/// Look for `mmproj*.gguf` next to a model so vision models work without a
/// second manual file pick.
#[tauri::command]
fn find_mmproj(path: String) -> Option<String> {
    let model = Path::new(&path);
    let dir = model.parent()?;
    let mut candidates: Vec<PathBuf> = fs::read_dir(dir)
        .ok()?
        .filter_map(|entry| entry.ok().map(|item| item.path()))
        .filter(|candidate| {
            let name = candidate
                .file_name()
                .map(|value| value.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            name.starts_with("mmproj") && name.ends_with(".gguf")
        })
        .collect();
    candidates.sort();
    candidates
        .first()
        .map(|candidate| candidate.to_string_lossy().to_string())
}

#[tauri::command]
fn llm_runner_info(app: AppHandle) -> Result<runner::RunnerInfo, String> {
    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    Ok(runner::probe_runner_cached(&llm_runner_display_path(
        &app, &settings,
    )?))
}

#[tauri::command]
async fn download_llm_runner(
    app: AppHandle,
    state: State<'_, Mutex<ModelProcess>>,
) -> Result<runner::RunnerInfo, String> {
    model_download::begin_download()?;
    let result: Result<runner::RunnerInfo, String> = async {
        kill_model_child(&app, state.inner())?;
        let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
        let asset = runner_asset(settings.runner_flavor)?;
        let runners = llm_runners_dir(&app)?;
        let url = format!(
            "https://github.com/ggml-org/llama.cpp/releases/download/{release}/{archive}",
            release = LLM_RUNNER_RELEASE,
            archive = asset.archive
        );
        let archive = model_download::download_file(
            &app,
            "runner",
            "runner",
            "runner",
            &url,
            &runners,
            asset.size,
            asset.sha256,
        )
        .await?;

        let install_dir = runners.join(LLM_RUNNER_DIR);
        if install_dir.exists() {
            fs::remove_dir_all(&install_dir).map_err(|error| error.to_string())?;
        }
        if let Err(error) = platform::unpack_runner(&archive, &runners, LLM_RUNNER_DIR) {
            let _ = fs::remove_file(&archive);
            return Err(error);
        }

        let binary = llm_runner_binary_path(&app)?;
        if !binary.is_file() {
            let _ = fs::remove_file(&archive);
            return Err(tr!(
                "llama-server was not found in the archive",
                "В архиве не найден llama-server"
            ));
        }
        platform::make_executable(&binary)?;
        #[cfg(target_os = "macos")]
        {
            let _ = Command::new("/usr/bin/xattr")
                .arg("-d")
                .arg("-r")
                .arg("com.apple.quarantine")
                .arg(&install_dir)
                .output();
        }

        let info = runner::probe_runner_cached(&binary);
        let _ = fs::remove_file(&archive);
        if !info.supported {
            return Err(tr!(
                "The downloaded runner is not suitable: {}",
                "Скачанный раннер не подходит: {}",
                info.message
            ));
        }

        let mut settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
        settings.runner_path = binary.to_string_lossy().to_string();
        write_settings(app.clone(), settings)?;
        Ok(info)
    }
    .await;

    model_download::finish_download();
    result
}

fn catalog_models_root(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(catalog::models_root(&data_dir(app)?))
}

#[tauri::command]
fn list_recommended_models(app: AppHandle) -> Result<catalog::RecommendedModels, String> {
    catalog::recommended_models(&catalog_models_root(&app)?)
}

#[tauri::command]
async fn download_recommended_model(
    app: AppHandle,
    family_id: String,
    quant_id: String,
) -> Result<catalog::RecommendedModels, String> {
    let (family, file) = catalog::find_quant(&family_id, &quant_id).ok_or_else(|| {
        tr!(
            "The selected model is not in the catalog",
            "Выбранной модели нет в каталоге"
        )
    })?;
    let root = catalog_models_root(&app)?;
    let dir = catalog::family_dir(&root, &family.id);
    model_download::begin_download()?;

    let result: Result<(), String> = async {
        let url = model_download::hf_url(&family.repo, &family.revision, &file.file);
        model_download::download_file(
            &app,
            &family.id,
            &file.file,
            "model",
            &url,
            &dir,
            file.size,
            &file.sha256,
        )
        .await?;

        if let Some(mmproj) = &family.mmproj {
            let url = model_download::hf_url(&family.repo, &family.revision, &mmproj.file);
            model_download::download_file(
                &app,
                &family.id,
                &mmproj.file,
                "mmproj",
                &url,
                &dir,
                mmproj.size,
                &mmproj.sha256,
            )
            .await?;
        }
        Ok(())
    }
    .await;

    model_download::finish_download();
    result?;
    catalog::recommended_models(&root)
}

#[tauri::command]
fn cancel_model_download() -> Result<(), String> {
    model_download::request_cancel()
}

#[tauri::command]
fn delete_recommended_model(
    app: AppHandle,
    family_id: String,
    quant_id: String,
) -> Result<catalog::RecommendedModels, String> {
    let root = catalog_models_root(&app)?;
    let family = catalog::family_by_id(&family_id).ok_or_else(|| {
        tr!(
            "The selected model is not in the catalog",
            "Выбранной модели нет в каталоге"
        )
    })?;
    let file = family
        .files
        .iter()
        .find(|file| file.id == quant_id)
        .ok_or_else(|| {
            tr!(
                "The selected quant is not in the catalog",
                "Выбранного кванта нет в каталоге"
            )
        })?;
    let dir = catalog::family_dir(&root, &family_id);
    for path in [
        dir.join(&file.file),
        dir.join(format!("{}.part", file.file)),
    ] {
        if path.exists() {
            fs::remove_file(&path).map_err(|error| error.to_string())?;
        }
    }
    let any_installed = family
        .files
        .iter()
        .any(|quant| dir.join(&quant.file).is_file());
    if !any_installed {
        if let Some(mmproj) = &family.mmproj {
            for path in [
                dir.join(&mmproj.file),
                dir.join(format!("{}.part", mmproj.file)),
            ] {
                let _ = fs::remove_file(path);
            }
        }
        let _ = fs::remove_dir(&dir);
    }
    catalog::recommended_models(&root)
}

fn log_tail(path: &Path) -> String {
    match fs::read_to_string(path) {
        Ok(raw) => raw
            .chars()
            .rev()
            .take(2000)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect(),
        Err(_) => String::new(),
    }
}

fn append_speech_debug_line(app: &AppHandle, line: &str) {
    let path = match json_path(app, STT_DEBUG_FILE) {
        Ok(path) => path,
        Err(_) => return,
    };
    let previous = fs::read_to_string(&path).unwrap_or_default();
    let mut lines: Vec<&str> = previous.lines().collect();
    lines.push(line);
    while lines.len() > 120 {
        lines.remove(0);
    }
    let mut text = lines.join("\n");
    text.push('\n');
    let _ = fs::write(path, text);
}

#[tauri::command]
fn speech_debug(app: AppHandle, message: String) -> Result<(), String> {
    append_speech_debug_line(&app, &message);
    Ok(())
}

fn set_model_status(
    state: &Mutex<ModelProcess>,
    status: &str,
    message: String,
) -> Result<(), String> {
    let mut process = state.lock().map_err(|error| error.to_string())?;
    process.status = status.to_string();
    process.message = message;
    Ok(())
}

fn port_open(port: u16) -> bool {
    TcpStream::connect(("127.0.0.1", port)).is_ok()
}

fn process_command(pid: u32) -> Option<String> {
    platform::process_command(pid)
}

fn process_matches(pid: u32, marker: &str) -> bool {
    process_command(pid)
        .map(|command| command.contains(marker))
        .unwrap_or(false)
}

fn is_llama_process(pid: u32) -> bool {
    process_matches(pid, "llama-server")
}

fn is_crispasr_process(pid: u32) -> bool {
    process_matches(pid, "crispasr")
}

fn terminate_pid(pid: u32, force: bool) {
    platform::kill_pid(pid, force);
}

fn wait_pid_exit_matching(pid: u32, marker: &str, timeout: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if !process_matches(pid, marker) {
            return true;
        }
        thread::sleep(Duration::from_millis(100));
    }
    false
}

fn wait_pid_exit(pid: u32, timeout: Duration) -> bool {
    wait_pid_exit_matching(pid, "llama-server", timeout)
}

fn listener_pid_matching(port: u16, marker: &str) -> Option<u32> {
    platform::listener_pid(port, marker)
}

fn llama_listener_pid(port: u16) -> Option<u32> {
    listener_pid_matching(port, "llama-server")
}

fn crispasr_listener_pid(port: u16) -> Option<u32> {
    listener_pid_matching(port, "crispasr")
}

fn remove_model_pid(app: &AppHandle) {
    if let Ok(path) = json_path(app, MODEL_PID_FILE) {
        let _ = fs::remove_file(path);
    }
}

fn kill_model_child(app: &AppHandle, state: &Mutex<ModelProcess>) -> Result<(), String> {
    let mut pids = Vec::new();
    if let Some(info) = read_json::<Option<ModelPid>>(app, MODEL_PID_FILE, None)
        .ok()
        .flatten()
    {
        pids.push(info.pid);
    }
    let port = read_json::<AppSettings>(app, SETTINGS_FILE, AppSettings::default())
        .ok()
        .map(|settings| settings.port);
    if let Some(port) = port {
        if let Some(pid) = llama_listener_pid(port) {
            pids.push(pid);
        }
    }

    {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        if let Some(child) = process.child.as_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
        process.child = None;
        process.status = "idle".to_string();
        process.message.clear();
    }

    pids.sort_unstable();
    pids.dedup();
    for pid in pids {
        if !is_llama_process(pid) {
            continue;
        }
        terminate_pid(pid, false);
        if !wait_pid_exit(pid, Duration::from_secs(3)) {
            terminate_pid(pid, true);
            wait_pid_exit(pid, Duration::from_secs(1));
        }
    }

    remove_model_pid(app);
    Ok(())
}

fn spawn_llama(
    runner: &Path,
    args: &[String],
    log_path: &Path,
    append: bool,
) -> Result<Child, String> {
    let mut options = fs::OpenOptions::new();
    options.create(true).write(true);
    if append {
        options.append(true);
    } else {
        options.truncate(true);
    }
    let mut stdout = options.open(log_path).map_err(|error| error.to_string())?;
    if append {
        let _ = writeln!(stdout, "\n--- safe retry ---\n");
    }
    let stderr = stdout.try_clone().map_err(|error| error.to_string())?;
    let mut command = Command::new(runner);
    command
        .current_dir(runner.parent().unwrap_or_else(|| Path::new(".")))
        .args(args)
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr));
    platform::hide_console(&mut command);
    command.spawn().map_err(|error| {
        tr!(
            "Couldn't start llama-server: {error}",
            "Не удалось запустить llama-server: {error}"
        )
    })
}

fn wait_for_model(
    state: &Mutex<ModelProcess>,
    port: u16,
    log_path: &Path,
    deadline: Instant,
) -> Result<(), String> {
    loop {
        {
            let mut process = state.lock().map_err(|error| error.to_string())?;
            match process.child.as_mut() {
                Some(child) => {
                    if let Ok(Some(code)) = child.try_wait() {
                        process.child = None;
                        return Err(tr!(
                            "Process exited ({code}). {}",
                            "Процесс завершился ({code}). {}",
                            log_tail(log_path)
                        ));
                    }
                }
                None => {
                    return Err(tr!(
                        "The model process stopped",
                        "Процесс модели остановился"
                    ));
                }
            }
        }

        if runner::health_ok(port) {
            if runner::smoke_ok(port) {
                return Ok(());
            }
            return Err(tr!(
                "The model loaded but did not answer a test request. {}",
                "Модель загрузилась, но не ответила на тестовый запрос. {}",
                log_tail(log_path)
            ));
        }

        if Instant::now() >= deadline {
            return Err(tr!(
                "Load timeout. {}",
                "Таймаут загрузки. {}",
                log_tail(log_path)
            ));
        }

        thread::sleep(Duration::from_millis(250));
    }
}

fn split_warning(info: &gguf::GgufInfo) -> Option<String> {
    let count = info.split_count?;
    let index = info.split_index?;
    if index != 0 {
        return Some(tr!(
            "This is shard {} of {}. Select the first shard so every part can be found.",
            "Это часть {} из {}. Выберите первую часть, чтобы остальные были найдены.",
            index + 1,
            count
        ));
    }
    let path = Path::new(&info.path);
    let stem = path.file_stem()?.to_string_lossy().to_string();
    let prefix = stem
        .rsplit_once("-of-")
        .map(|(head, _)| head.rsplit_once('-').map(|(prefix, _)| prefix).unwrap_or(head))
        .unwrap_or(stem.as_str());
    let suffix = format!("-of-{count:05}.gguf");
    let found = path
        .parent()
        .and_then(|dir| fs::read_dir(dir).ok())
        .map(|entries| {
            entries
                .filter_map(|entry| entry.ok())
                .filter(|entry| {
                    let name = entry.file_name().to_string_lossy().to_string();
                    name.starts_with(prefix) && name.ends_with(&suffix)
                })
                .count()
        })
        .unwrap_or(0);
    if found < count as usize {
        Some(tr!(
            "{} of {} shards were found next to the model. Download the missing parts.",
            "Рядом с моделью найдено {} из {} частей. Скачайте недостающие.",
            found,
            count
        ))
    } else {
        None
    }
}

#[tauri::command]
fn start_model(
    app: AppHandle,
    state: State<'_, Mutex<ModelProcess>>,
) -> Result<ModelStatus, String> {
    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    if settings.gguf_path.is_empty() {
        return Err(tr!("Select a GGUF file", "Выберите файл GGUF"));
    }
    let gguf_path = PathBuf::from(&settings.gguf_path);
    if !gguf_path.is_file() {
        return Err(tr!("GGUF file not found", "Файл GGUF не найден"));
    }
    let gguf_info = match gguf::inspect_gguf(&gguf_path) {
        Ok(info) => info,
        Err(error) => {
            set_model_status(state.inner(), "error", error.clone()).ok();
            return Err(error);
        }
    };
    let runner_path = if settings.runner_path.trim().is_empty() {
        llm_runner_binary_path(&app)?
    } else {
        PathBuf::from(&settings.runner_path)
    };
    if !runner_path.is_file() {
        let message = tr!(
            "llama-server not found. Install the runner or choose the binary manually.",
            "llama-server не найден. Установите раннер или выберите бинарник вручную."
        );
        set_model_status(state.inner(), "error", message.clone()).ok();
        return Err(message);
    }
    let runner_info = runner::probe_runner_cached(&runner_path);
    if !runner_info.supported {
        let message = tr!(
            "The selected runner is not usable: {}",
            "Выбранный раннер не подходит: {}",
            runner_info.message
        );
        set_model_status(state.inner(), "error", message.clone()).ok();
        return Err(message);
    }
    if settings.port == 0 {
        return Err(tr!("Enter a valid port", "Укажите корректный порт"));
    }
    if settings.local_vision {
        if settings.mmproj_path.trim().is_empty() {
            return Err(tr!("Select an mmproj file for image support", "Выберите файл mmproj для поддержки изображений"));
        }
        if !Path::new(&settings.mmproj_path).is_file() {
            return Err(tr!("mmproj file not found", "Файл mmproj не найден"));
        }
    }

    let warning = split_warning(&gguf_info);
    kill_model_child(&app, state.inner())?;
    set_model_status(state.inner(), "loading", tr!("Loading model…", "Загрузка модели…"))?;

    let config = runner::LaunchConfig {
        gguf_path: settings.gguf_path.clone(),
        mmproj_path: settings.mmproj_path.clone(),
        local_vision: settings.local_vision,
        port: settings.port,
        context_size: settings.context_size,
        context_mode: match settings.context_mode {
            ContextMode::Auto => runner::ContextMode::Auto,
            ContextMode::Manual => runner::ContextMode::Manual,
        },
        kv_cache: match settings.kv_cache {
            KvCache::F16 => runner::KvCacheMode::F16,
            KvCache::Q8_0 => runner::KvCacheMode::Q8_0,
        },
        reasoning: match settings.reasoning {
            Reasoning::Off => runner::ReasoningMode::Off,
            Reasoning::Low => runner::ReasoningMode::Low,
            Reasoning::Medium => runner::ReasoningMode::Medium,
            Reasoning::High => runner::ReasoningMode::High,
            Reasoning::Xhigh => runner::ReasoningMode::XHigh,
        },
        gpu_layers: settings.gpu_layers,
        threads: settings.threads,
        chat_template: settings.chat_template.clone(),
    };

    let log_path = json_path(&app, MODEL_LOG_FILE)?;
    let deadline = Instant::now() + Duration::from_secs(180);

    let plan = runner::build_model_args(
        &config,
        Some(&gguf_info),
        &runner_info.flags,
        runner::LaunchMode::Normal,
    );
    let child = spawn_llama(&runner_path, &plan.args, &log_path, false).map_err(|error| {
        set_model_status(state.inner(), "error", error.clone()).ok();
        error
    })?;
    let pid = child.id();
    {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        process.child = Some(child);
    }
    write_json(
        &app,
        MODEL_PID_FILE,
        &ModelPid {
            pid,
            port: settings.port,
        },
    )
    .ok();

    let first_result = wait_for_model(state.inner(), settings.port, &log_path, deadline);
    if let Ok(()) = first_result {
        let message = plan
            .warning
            .clone()
            .or(warning.clone())
            .unwrap_or_else(|| {
                tr!(
                    "Model loaded on port {} (context {})",
                    "Модель загружена на порту {} (контекст {})",
                    settings.port,
                    plan.context_size
                )
            });
        set_model_status(state.inner(), "loaded", message.clone())?;
        return Ok(ModelStatus {
            status: "loaded".to_string(),
            message,
        });
    }
    kill_model_child(&app, state.inner())?;
    set_model_status(
        state.inner(),
        "loading",
        tr!("Retrying in safe mode…", "Повтор в безопасном режиме…"),
    )?;

    let safe_plan = runner::build_model_args(
        &config,
        Some(&gguf_info),
        &runner_info.flags,
        runner::LaunchMode::Safe,
    );
    let child = spawn_llama(&runner_path, &safe_plan.args, &log_path, true).map_err(|error| {
        set_model_status(state.inner(), "error", error.clone()).ok();
        error
    })?;
    let pid = child.id();
    {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        process.child = Some(child);
    }
    write_json(
        &app,
        MODEL_PID_FILE,
        &ModelPid {
            pid,
            port: settings.port,
        },
    )
    .ok();

    let deadline = Instant::now() + Duration::from_secs(180);
    match wait_for_model(state.inner(), settings.port, &log_path, deadline) {
        Ok(()) => {
            let message = tr!(
                "Model loaded in safe mode on port {} (context {}). {}",
                "Модель загружена в безопасном режиме на порту {} (контекст {}). {}",
                settings.port,
                safe_plan.context_size,
                warning.clone().unwrap_or_default()
            );
            set_model_status(state.inner(), "loaded", message.clone())?;
            Ok(ModelStatus {
                status: "loaded".to_string(),
                message,
            })
        }
        Err(error) => {
            kill_model_child(&app, state.inner())?;
            let hint = runner::hint_for_log(&log_tail(&log_path));
            let message = match hint {
                Some(hint) => tr!(
                    "The model didn't start. {hint} ({error})",
                    "Модель не запустилась. {hint} ({error})"
                ),
                None => tr!(
                    "The model didn't start. {error}",
                    "Модель не запустилась. {error}"
                ),
            };
            set_model_status(state.inner(), "error", message.clone())?;
            Ok(ModelStatus {
                status: "error".to_string(),
                message,
            })
        }
    }
}

#[tauri::command]
fn stop_model(app: AppHandle, state: State<'_, Mutex<ModelProcess>>) -> Result<ModelStatus, String> {
    kill_model_child(&app, state.inner())?;
    Ok(state.lock().map_err(|error| error.to_string())?.status())
}

#[tauri::command]
fn model_status(app: AppHandle, state: State<'_, Mutex<ModelProcess>>) -> Result<ModelStatus, String> {
    let mut process = state.lock().map_err(|error| error.to_string())?;
    if let Some(child) = process.child.as_mut() {
        if let Ok(Some(code)) = child.try_wait() {
            process.child = None;
            process.status = "error".to_string();
            process.message = tr!("Process exited ({code}). Check the log.", "Процесс завершился ({code}). Проверьте лог.");
            remove_model_pid(&app);
        }
    }

    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    if process.status != "loaded" && port_open(settings.port) {
        if let Some(pid) = llama_listener_pid(settings.port) {
            process.status = "loaded".to_string();
            process.message = tr!("Model is already running on port {}", "Модель уже запущена на порту {}", settings.port);
            write_json(
                &app,
                MODEL_PID_FILE,
                &ModelPid {
                    pid,
                    port: settings.port,
                },
            )
            .ok();
        }
    } else if process.status == "loaded" && !port_open(settings.port) {
        process.status = "idle".to_string();
        process.message.clear();
        remove_model_pid(&app);
    }

    Ok(process.status())
}

fn set_stt_status(
    state: &Mutex<SttProcess>,
    status: &str,
    message: String,
) -> Result<(), String> {
    let mut process = state.lock().map_err(|error| error.to_string())?;
    process.status = status.to_string();
    process.message = message;
    Ok(())
}

fn set_tts_status(
    state: &Mutex<TtsProcess>,
    status: &str,
    message: String,
) -> Result<(), String> {
    let mut process = state.lock().map_err(|error| error.to_string())?;
    process.status = status.to_string();
    process.message = message;
    Ok(())
}

fn remove_stt_pid(app: &AppHandle) {
    if let Ok(path) = json_path(app, STT_PID_FILE) {
        let _ = fs::remove_file(path);
    }
}

fn kill_stt_child(app: &AppHandle, state: &Mutex<SttProcess>) -> Result<(), String> {
    let mut pids = Vec::new();
    if let Some(info) = read_json::<Option<SttPid>>(app, STT_PID_FILE, None)
        .ok()
        .flatten()
    {
        pids.push(info.pid);
    }
    let port = read_json::<AppSettings>(app, SETTINGS_FILE, AppSettings::default())
        .ok()
        .map(|settings| settings.speech.stt_port);
    if let Some(port) = port {
        if let Some(pid) = crispasr_listener_pid(port) {
            pids.push(pid);
        }
    }

    {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        if let Some(child) = process.child.as_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
        process.child = None;
        process.status = "idle".to_string();
        process.message.clear();
    }

    pids.sort_unstable();
    pids.dedup();
    for pid in pids {
        if !is_crispasr_process(pid) {
            continue;
        }
        terminate_pid(pid, false);
        if !wait_pid_exit_matching(pid, "crispasr", Duration::from_secs(3)) {
            terminate_pid(pid, true);
            wait_pid_exit_matching(pid, "crispasr", Duration::from_secs(1));
        }
    }

    remove_stt_pid(app);
    Ok(())
}

fn speech_language(language: &str) -> String {
    let code = language
        .split(['-', '_'])
        .next()
        .unwrap_or("en")
        .trim()
        .to_ascii_lowercase();
    const SUPPORTED: [&str; 23] = [
        "bg", "hr", "cs", "da", "nl", "en", "et", "fi", "fr", "de", "el", "hu", "it", "lv",
        "lt", "pl", "pt", "ro", "sk", "sl", "es", "sv", "uk",
    ];
    if SUPPORTED.contains(&code.as_str()) {
        code
    } else {
        "en".to_string()
    }
}

fn emit_download_progress(
    app: &AppHandle,
    quant: SpeechQuant,
    loaded: u64,
    total: u64,
    done: bool,
    cancelled: bool,
) {
    let percent = if total == 0 {
        0
    } else {
        ((loaded * 100) / total).min(100) as u32
    };
    let _ = app.emit_to(
        "settings",
        "speech-download-progress",
        SpeechDownloadProgress {
            quant,
            loaded,
            total,
            percent,
            done,
            cancelled,
        },
    );
}

#[tauri::command]
fn speech_model_info(app: AppHandle, quant: SpeechQuant) -> Result<SpeechModelInfo, String> {
    let path = speech_model_path(&app, quant)?;
    let size = fs::metadata(&path).map(|meta| meta.len()).unwrap_or(0);
    let expected_size = quant.expected_size();
    Ok(SpeechModelInfo {
        quant,
        file_name: quant.file_name().to_string(),
        path: path.to_string_lossy().to_string(),
        exists: path.is_file(),
        valid: path.is_file() && size == expected_size,
        size,
        expected_size,
    })
}

#[tauri::command]
fn speech_runtime_info(app: AppHandle) -> Result<SpeechRuntimeInfo, String> {
    if !cfg!(target_os = "macos") {
        return Ok(SpeechRuntimeInfo {
            available: false,
            binary_path: String::new(),
            version: CRISPASR_VERSION,
        });
    }
    let dir = crispasr_runtime_dir(&app)?;
    Ok(SpeechRuntimeInfo {
        available: dir.join("crispasr").is_file() && dir.join("libc2pa_c.dylib").is_file(),
        binary_path: dir.join("crispasr").to_string_lossy().to_string(),
        version: CRISPASR_VERSION,
    })
}

#[tauri::command]
async fn download_speech_model(app: AppHandle, quant: SpeechQuant) -> Result<String, String> {
    if SPEECH_DOWNLOAD_ACTIVE.load(Ordering::SeqCst) {
        return Err(tr!("A model download is already in progress", "Загрузка модели уже идёт"));
    }
    SPEECH_DOWNLOAD_ACTIVE.store(true, Ordering::SeqCst);
    SPEECH_DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);

    let result: Result<String, String> = async {
        let dir = speech_models_dir(&app)?;
        fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
        let final_path = speech_model_path(&app, quant)?;
        let part_path = dir.join(format!("{}.part", quant.file_name()));
        let expected = quant.expected_size();

        let url = format!(
            "https://huggingface.co/{}/resolve/main/{}?download=true",
            PARAKEET_REPO,
            quant.file_name()
        );
        let client = reqwest::Client::builder()
            .user_agent("vrmapp-parakeet-downloader")
            .build()
            .map_err(|error| error.to_string())?;
        let response = client
            .get(&url)
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?;

        if let Some(content_length) = response.content_length() {
            if content_length != expected {
                return Err(tr!("HF returned {} bytes, expected {}", "HF вернул размер {} байт, ожидалось {}",
                    content_length, expected
                ));
            }
        }

        let mut file = fs::File::create(&part_path).map_err(|error| error.to_string())?;
        let mut hasher = Sha256::new();
        let mut loaded = 0u64;
        let mut last_percent = 0u32;
        let mut stream = response.bytes_stream();

        while let Some(chunk) = stream.next().await {
            if SPEECH_DOWNLOAD_CANCELLED.load(Ordering::SeqCst) {
                let _ = fs::remove_file(&part_path);
                emit_download_progress(&app, quant, loaded, expected, true, true);
                return Err(tr!("Download cancelled", "Загрузка отменена"));
            }
            let chunk = chunk.map_err(|error| error.to_string())?;
            file.write_all(&chunk).map_err(|error| error.to_string())?;
            hasher.update(&chunk);
            loaded += chunk.len() as u64;
            let percent = ((loaded * 100) / expected).min(100) as u32;
            if percent != last_percent {
                last_percent = percent;
                emit_download_progress(&app, quant, loaded, expected, false, false);
            }
        }

        file.flush().map_err(|error| error.to_string())?;
        drop(file);

        if loaded != expected {
            let _ = fs::remove_file(&part_path);
            return Err(tr!("Wrong file size: {} bytes, expected {}", "Неверный размер файла: {} байт, ожидалось {}",
                loaded, expected
            ));
        }
        let digest = format!("{:x}", hasher.finalize());
        if digest != quant.sha256() {
            let _ = fs::remove_file(&part_path);
            return Err(tr!("Model SHA-256 mismatch", "SHA-256 модели не совпал"));
        }

        fs::rename(&part_path, &final_path).map_err(|error| error.to_string())?;
        emit_download_progress(&app, quant, loaded, expected, true, false);
        Ok(final_path.to_string_lossy().to_string())
    }
    .await;

    SPEECH_DOWNLOAD_ACTIVE.store(false, Ordering::SeqCst);
    SPEECH_DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
fn cancel_speech_download() -> Result<(), String> {
    if SPEECH_DOWNLOAD_ACTIVE.load(Ordering::SeqCst) {
        SPEECH_DOWNLOAD_CANCELLED.store(true, Ordering::SeqCst);
    }
    Ok(())
}

#[tauri::command]
fn delete_speech_model(app: AppHandle, quant: SpeechQuant) -> Result<(), String> {
    let path = speech_model_path(&app, quant)?;
    if path.exists() {
        fs::remove_file(path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn stt_status(app: AppHandle, state: State<'_, Mutex<SttProcess>>) -> Result<ModelStatus, String> {
    let mut process = state.lock().map_err(|error| error.to_string())?;
    if let Some(child) = process.child.as_mut() {
        if let Ok(Some(code)) = child.try_wait() {
            process.child = None;
            process.status = "error".to_string();
            process.message = tr!("CrispASR process exited ({code}). {}", "Процесс CrispASR завершился ({code}). {}", log_tail(&json_path(&app, STT_LOG_FILE)?));
            remove_stt_pid(&app);
        }
    }

    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    let port = settings.speech.stt_port;
    if process.status != "loaded" && port_open(port) {
        if let Some(pid) = crispasr_listener_pid(port) {
            process.status = "loaded".to_string();
            process.message = tr!("Local STT is already running on port {port}", "Локальный STT уже запущен на порту {port}");
            write_json(
                &app,
                STT_PID_FILE,
                &SttPid { pid, port },
            )
            .ok();
        }
    } else if process.status == "loaded" && !port_open(port) {
        process.status = "idle".to_string();
        process.message.clear();
        remove_stt_pid(&app);
    }
    Ok(process.status())
}

#[tauri::command]
fn stt_start(
    app: AppHandle,
    state: State<'_, Mutex<SttProcess>>,
) -> Result<ModelStatus, String> {
    if !cfg!(target_os = "macos") {
        return Err(tr!(
            "Local speech recognition isn't available on this platform yet",
            "Локальное распознавание речи пока недоступно на этой платформе"
        ));
    }
    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    let port = settings.speech.stt_port;
    let model_path = speech_model_path(&app, settings.speech.local_quant)?;
    append_speech_debug_line(
        &app,
        &format!(
            "stt_start port={} quant={:?} model_exists={}",
            port,
            settings.speech.local_quant,
            model_path.is_file()
        ),
    );
    if !model_path.is_file() {
        return Err(tr!("The Parakeet model is not downloaded", "Модель Parakeet не скачана"));
    }
    let runtime_dir = crispasr_runtime_dir(&app)?;
    let binary = runtime_dir.join("crispasr");
    if !binary.is_file() {
        return Err(tr!("Bundled CrispASR not found", "Встроенный CrispASR не найден"));
    }
    if port == 0 {
        return Err(tr!("Enter a valid STT port", "Укажите корректный STT-порт"));
    }

    if let Some(pid) = crispasr_listener_pid(port) {
        set_stt_status(
            state.inner(),
            "loaded",
            tr!("Local STT is already running on port {port}", "Локальный STT уже запущен на порту {port}"),
        )?;
        write_json(
            &app,
            STT_PID_FILE,
            &SttPid { pid, port },
        )
        .ok();
        return Ok(state.lock().map_err(|error| error.to_string())?.status());
    }

    kill_stt_child(&app, state.inner())?;
    set_stt_status(state.inner(), "loading", tr!("Loading local STT…", "Загрузка локального STT…"))?;

    let log_path = json_path(&app, STT_LOG_FILE)?;
    let stdout = fs::File::create(&log_path).map_err(|error| error.to_string())?;
    let stderr = stdout.try_clone().map_err(|error| error.to_string())?;
    let language = speech_language(&settings.speech.language);

    let mut command = Command::new(&binary);
    command
        .current_dir(&runtime_dir)
        .env("DYLD_LIBRARY_PATH", &runtime_dir)
        .arg("--server")
        .arg("--backend")
        .arg("parakeet")
        .arg("-m")
        .arg(&model_path)
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(port.to_string())
        .arg("-l")
        .arg(&language)
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr));
    platform::hide_console(&mut command);
    let child = command
        .spawn()
        .map_err(|error| {
            set_stt_status(
                state.inner(),
                "error",
                tr!("Couldn't start CrispASR: {error}", "Не удалось запустить CrispASR: {error}"),
            )
            .ok();
            tr!("Couldn't start CrispASR: {error}", "Не удалось запустить CrispASR: {error}")
        })?;

    let pid = child.id();
    {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        process.child = Some(child);
    }
    write_json(&app, STT_PID_FILE, &SttPid { pid, port }).ok();

    let deadline = Instant::now() + Duration::from_secs(120);
    loop {
        {
            let mut process = state.lock().map_err(|error| error.to_string())?;
            if let Some(child) = process.child.as_mut() {
                if let Ok(Some(code)) = child.try_wait() {
                    process.child = None;
                    process.status = "error".to_string();
                    process.message = tr!("CrispASR process exited ({code}). {}", "Процесс CrispASR завершился ({code}). {}", log_tail(&log_path));
                    remove_stt_pid(&app);
                    return Ok(process.status());
                }
            }
        }
        if port_open(port) {
            let mut process = state.lock().map_err(|error| error.to_string())?;
            process.status = "loaded".to_string();
            process.message = tr!("Local STT is ready on port {port}", "Локальный STT готов на порту {port}");
            return Ok(process.status());
        }
        if Instant::now() >= deadline {
            let mut process = state.lock().map_err(|error| error.to_string())?;
            process.status = "error".to_string();
            process.message = tr!("STT load timeout. {}", "Таймаут загрузки STT. {}", log_tail(&log_path));
            return Ok(process.status());
        }
        thread::sleep(Duration::from_millis(200));
    }
}

#[tauri::command]
fn stt_stop(app: AppHandle, state: State<'_, Mutex<SttProcess>>) -> Result<ModelStatus, String> {
    kill_stt_child(&app, state.inner())?;
    Ok(state.lock().map_err(|error| error.to_string())?.status())
}

const MAX_TTS_REFERENCE_SIZE: u64 = 25 * 1024 * 1024;

struct TtsModelSpec {
    id: &'static str,
    label: &'static str,
    language_tag: &'static str,
    description: &'static str,
    repo: &'static str,
    model_file: &'static str,
    model_size: u64,
    model_sha256: &'static str,
    mmproj_file: &'static str,
    mmproj_size: u64,
    mmproj_sha256: &'static str,
}

static TTS_MODEL_SPECS: [TtsModelSpec; 5] = [
    TtsModelSpec {
        id: "chatterbox-turbo",
        label: "Chatterbox Turbo",
        language_tag: "EN",
        description: "Voice cloning",
        repo: "ggml-org/chatterbox-turbo-GGUF",
        model_file: "chatterbox-turbo-Q8_0.gguf",
        model_size: 481_791_712,
        model_sha256: "c3b93d3c65327ef5affbdf6c7975475782bb29bc70357c7e863e2d564cadf70f",
        mmproj_file: "mmproj-chatterbox-turbo-F16.gguf",
        mmproj_size: 555_371_392,
        mmproj_sha256: "de86b2ead959ba7ffc487ac2ba278e99aed0ef3b5bd04f083352b36c9b86738f",
    },
    TtsModelSpec {
        id: "kokoro-82m",
        label: "Kokoro-82M",
        language_tag: "EN",
        description: "Named voices",
        repo: "ggml-org/Kokoro-82M-GGUF",
        model_file: "Kokoro-82M-F32.gguf",
        model_size: 61_774_240,
        model_sha256: "be19298184f1a2577eb20e4689f1e2b315cbf474c39e113f192991fef3c85c6e",
        mmproj_file: "mmproj-Kokoro-82M-F16.gguf",
        mmproj_size: 208_456_512,
        mmproj_sha256: "071d20f53b7c5d64b08a24bff5dfb77c2ea0df843a7c6c2356998a735ec6929d",
    },
    TtsModelSpec {
        id: "tiny-voca",
        label: "tiny-voca",
        language_tag: "EN",
        description: "Compact model, named voices",
        repo: "ggml-org/tiny-voca-GGUF",
        model_file: "tiny-voca-F32.gguf",
        model_size: 12_169_280,
        model_sha256: "6cc38fe1a32ac312d906da6549a142de8cb6a2d0d1f10e63966a8f7c49be72cc",
        mmproj_file: "mmproj-tiny-voca-F32.gguf",
        mmproj_size: 13_641_888,
        mmproj_sha256: "c70b6ba351335bb72bdd1ae42412f64490816c3accaec2a2c2990fbcfc33c48c",
    },
    TtsModelSpec {
        id: "qwen3-tts-1.7b",
        label: "Qwen3-TTS 1.7B",
        language_tag: "EN+RU · 10 languages",
        description: "Voice cloning",
        repo: "ggml-org/Qwen3-TTS-12Hz-1.7B-Base-GGUF",
        model_file: "Qwen3-TTS-12Hz-1.7B-Base-Q4_K_M.gguf",
        model_size: 1_035_965_280,
        model_sha256: "8d18c94acb2addd042f97da63c98be144eafa76d0d9495177eab65130cf85129",
        mmproj_file: "mmproj-Qwen3-TTS-12Hz-1.7B-Base-Q8_0.gguf",
        mmproj_size: 446_422_912,
        mmproj_sha256: "6fd65188839bcd6ecc91b277ad471e22a0edfada4699a0fe82f1165c18cfcce2",
    },
    TtsModelSpec {
        id: "zonos3-mini",
        label: "ZONOS3 Mini",
        language_tag: "43 languages · EN",
        description: "Voice cloning and named voices",
        repo: "ggml-org/ZONOS3-Mini-GGUF",
        model_file: "ZONOS3-Mini-Q8_0.gguf",
        model_size: 854_726_208,
        model_sha256: "60568efc88e2f9231f4f5c061e246421f575986642d72ab9ae68f77d6cf76be4",
        mmproj_file: "mmproj-ZONOS3-Mini-F32.gguf",
        mmproj_size: 1_142_502_880,
        mmproj_sha256: "aeeb92325b4b6927bef656390b78e1246148065f947d8b59c2663557a809414d",
    },
];

fn tts_model_spec(model_id: &str) -> Result<&'static TtsModelSpec, String> {
    TTS_MODEL_SPECS
        .iter()
        .find(|spec| spec.id == model_id)
        .ok_or_else(|| tr!("Unknown TTS model: {model_id}", "Неизвестная TTS-модель: {model_id}"))
}

fn tts_models_dir(app: &AppHandle, model_id: &str) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("tts_models").join(model_id))
}

fn tts_model_file_path(app: &AppHandle, spec: &TtsModelSpec) -> Result<PathBuf, String> {
    Ok(tts_models_dir(app, spec.id)?.join(spec.model_file))
}

fn tts_mmproj_file_path(app: &AppHandle, spec: &TtsModelSpec) -> Result<PathBuf, String> {
    Ok(tts_models_dir(app, spec.id)?.join(spec.mmproj_file))
}

fn tts_runners_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("tts_runners"))
}

fn tts_runner_install_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(tts_runners_dir(app)?.join(LLM_RUNNER_DIR))
}

fn tts_runner_binary_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(tts_runner_install_dir(app)?.join(runner_binary_name()))
}

fn tts_runner_display_path(app: &AppHandle, settings: &AppSettings) -> Result<PathBuf, String> {
    if !settings.tts.runner_path.trim().is_empty() {
        Ok(PathBuf::from(&settings.tts.runner_path))
    } else {
        tts_runner_binary_path(app)
    }
}

fn resolve_tts_runner(app: &AppHandle, settings: &AppSettings) -> Result<PathBuf, String> {
    if !settings.tts.runner_path.trim().is_empty() {
        let custom = PathBuf::from(&settings.tts.runner_path);
        if !custom.is_file() {
            return Err(tr!("The selected TTS runner was not found", "Указанный TTS-раннер не найден"));
        }
        return Ok(custom);
    }
    let bundled = tts_runner_binary_path(app)?;
    if !bundled.is_file() {
        return Err(tr!(
            "A compatible TTS runner is not installed. Click “Download runner” in the speech settings.",
            "Совместимый TTS-раннер не установлен. Нажмите «Скачать раннер» в настройках озвучки."
        ));
    }
    Ok(bundled)
}

fn build_tts_runner_info(path: PathBuf) -> TtsRunnerInfo {
    let exists = path.is_file();
    let (version, build) = if exists {
        tts_runner_version(&path)
    } else {
        (String::new(), None)
    };
    let supported = build.is_some_and(|value| value >= MIN_TTS_RUNNER_BUILD);
    let message = if !exists {
        tr!("The runner is not installed yet", "Раннер ещё не установлен")
    } else if !supported {
        tr!("The runner is too old for TTS. Build ≥ {MIN_TTS_RUNNER_BUILD} is required.", "Раннер слишком старый для TTS. Нужна сборка ≥ {MIN_TTS_RUNNER_BUILD}.")
    } else {
        tr!("A compatible runner is installed", "Совместимый раннер установлен")
    };
    TtsRunnerInfo {
        path: path.to_string_lossy().to_string(),
        exists,
        supported,
        version,
        message,
    }
}

fn parse_llama_build(version: &str) -> Option<u64> {
    let start = version.find("build ")? + 6;
    let tail = &version[start..];
    let end = tail.find(|c: char| !c.is_ascii_digit()).unwrap_or(tail.len());
    tail[..end].parse::<u64>().ok()
}

fn tts_runner_version(path: &Path) -> (String, Option<u64>) {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let output = Command::new(path)
        .arg("--version")
        .current_dir(parent)
        .output();
    let version = match output {
        Ok(output) if output.status.success() => {
            let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if text.is_empty() {
                String::from_utf8_lossy(&output.stderr).trim().to_string()
            } else {
                text
            }
        }
        Ok(output) => String::from_utf8_lossy(&output.stderr).trim().to_string(),
        Err(error) => tr!("Couldn't check the version: {error}", "Не удалось проверить версию: {error}"),
    };
    let build = parse_llama_build(&version);
    (version, build)
}

fn tts_health_ok(port: u16) -> bool {
    let address = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = match TcpStream::connect_timeout(&address, Duration::from_millis(500)) {
        Ok(stream) => stream,
        Err(_) => return false,
    };
    if stream.set_read_timeout(Some(Duration::from_millis(500))).is_err()
        || stream.set_write_timeout(Some(Duration::from_millis(500))).is_err()
    {
        return false;
    }
    let request = format!(
        "GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    );
    if stream.write_all(request.as_bytes()).is_err() {
        return false;
    }
    let mut buffer = [0u8; 2048];
    let read = stream.read(&mut buffer).unwrap_or(0);
    String::from_utf8_lossy(&buffer[..read]).contains("\"status\":\"ok\"")
}

fn remove_tts_pid(app: &AppHandle) {
    if let Ok(path) = json_path(app, TTS_PID_FILE) {
        let _ = fs::remove_file(path);
    }
}

fn kill_tts_child(app: &AppHandle, state: &Mutex<TtsProcess>) -> Result<(), String> {
    let mut pids = Vec::new();
    if let Some(info) = read_json::<Option<TtsPid>>(app, TTS_PID_FILE, None)
        .ok()
        .flatten()
    {
        pids.push(info.pid);
    }
    {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        if let Some(child) = process.child.as_mut() {
            let _ = child.kill();
            let _ = child.wait();
        }
        process.child = None;
        process.status = "idle".to_string();
        process.message.clear();
    }

    pids.sort_unstable();
    pids.dedup();
    for pid in pids {
        if !is_llama_process(pid) {
            continue;
        }
        terminate_pid(pid, false);
        if !wait_pid_exit(pid, Duration::from_secs(3)) {
            terminate_pid(pid, true);
            wait_pid_exit(pid, Duration::from_secs(1));
        }
    }

    remove_tts_pid(app);
    Ok(())
}

fn emit_tts_download_progress(
    app: &AppHandle,
    model_id: &str,
    file: &str,
    loaded: u64,
    total: u64,
    done: bool,
    cancelled: bool,
) {
    let percent = if total == 0 {
        0
    } else {
        ((loaded * 100) / total).min(100) as u32
    };
    let _ = app.emit_to(
        "settings",
        "tts-download-progress",
        TtsDownloadProgress {
            model_id: model_id.to_string(),
            file: file.to_string(),
            loaded,
            total,
            percent,
            done,
            cancelled,
        },
    );
}

#[tauri::command]
fn tts_models_info(app: AppHandle) -> Result<Vec<TtsModelInfo>, String> {
    TTS_MODEL_SPECS
        .iter()
        .map(|spec| {
            let model_path = tts_model_file_path(&app, spec)?;
            let mmproj_path = tts_mmproj_file_path(&app, spec)?;
            let model_exists = model_path.is_file();
            let mmproj_exists = mmproj_path.is_file();
            let model_size = fs::metadata(&model_path).map(|meta| meta.len()).unwrap_or(0);
            let mmproj_size = fs::metadata(&mmproj_path).map(|meta| meta.len()).unwrap_or(0);
            Ok(TtsModelInfo {
                id: spec.id.to_string(),
                label: spec.label.to_string(),
                language_tag: spec.language_tag.to_string(),
                description: spec.description.to_string(),
                repo: spec.repo.to_string(),
                model_file: spec.model_file.to_string(),
                model_size: spec.model_size,
                model_sha256: spec.model_sha256.to_string(),
                mmproj_file: spec.mmproj_file.to_string(),
                mmproj_size: spec.mmproj_size,
                mmproj_sha256: spec.mmproj_sha256.to_string(),
                model_path: model_path.to_string_lossy().to_string(),
                model_exists,
                model_valid: model_exists && model_size == spec.model_size,
                mmproj_path: mmproj_path.to_string_lossy().to_string(),
                mmproj_exists,
                mmproj_valid: mmproj_exists && mmproj_size == spec.mmproj_size,
                size: model_size + mmproj_size,
                expected_size: spec.model_size + spec.mmproj_size,
            })
        })
        .collect()
}

async fn download_tts_file(
    app: &AppHandle,
    model_id: &str,
    dir: &Path,
    file_name: &str,
    expected: u64,
    sha256_hex: &str,
    label: &str,
    url: &str,
) -> Result<PathBuf, String> {
    fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    let final_path = dir.join(file_name);
    let part_path = dir.join(format!("{file_name}.part"));

    let client = reqwest::Client::builder()
        .user_agent("vrmapp-chatterbox-downloader")
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;

    if let Some(content_length) = response.content_length() {
        if content_length != expected {
            return Err(tr!("HF returned {} bytes, expected {}", "HF вернул размер {} байт, ожидалось {}",
                content_length, expected
            ));
        }
    }

    let mut file = fs::File::create(&part_path).map_err(|error| error.to_string())?;
    let mut hasher = Sha256::new();
    let mut loaded = 0u64;
    let mut last_percent = 0u32;
    let mut stream = response.bytes_stream();

    while let Some(chunk) = stream.next().await {
        if TTS_DOWNLOAD_CANCELLED.load(Ordering::SeqCst) {
            let _ = fs::remove_file(&part_path);
            emit_tts_download_progress(app, model_id, label, loaded, expected, true, true);
            return Err(tr!("Download cancelled", "Загрузка отменена"));
        }
        let chunk = chunk.map_err(|error| error.to_string())?;
        file.write_all(&chunk).map_err(|error| error.to_string())?;
        hasher.update(&chunk);
        loaded += chunk.len() as u64;
        let percent = ((loaded * 100) / expected).min(100) as u32;
        if percent != last_percent {
            last_percent = percent;
            emit_tts_download_progress(app, model_id, label, loaded, expected, false, false);
        }
    }

    file.flush().map_err(|error| error.to_string())?;
    drop(file);

    if loaded != expected {
        let _ = fs::remove_file(&part_path);
        return Err(tr!("Wrong file size: {} bytes, expected {}", "Неверный размер файла: {} байт, ожидалось {}",
            loaded, expected
        ));
    }
    let digest = format!("{:x}", hasher.finalize());
    if digest != sha256_hex {
        let _ = fs::remove_file(&part_path);
        return Err(tr!("Model SHA-256 mismatch", "SHA-256 модели не совпал"));
    }

    fs::rename(&part_path, &final_path).map_err(|error| error.to_string())?;
    emit_tts_download_progress(app, model_id, label, loaded, expected, true, false);
    Ok(final_path)
}

#[tauri::command]
async fn download_tts_model(app: AppHandle, model_id: String) -> Result<String, String> {
    let spec = tts_model_spec(&model_id)?;
    let models_dir = tts_models_dir(&app, spec.id)?;
    if TTS_DOWNLOAD_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(tr!("A model download is already in progress", "Загрузка модели уже идёт"));
    }
    TTS_DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);

    let model_url = format!(
        "https://huggingface.co/{}/resolve/main/{}?download=true",
        spec.repo, spec.model_file
    );
    let mmproj_url = format!(
        "https://huggingface.co/{}/resolve/main/{}?download=true",
        spec.repo, spec.mmproj_file
    );
    let result: Result<String, String> = async {
        let model_path = download_tts_file(
            &app,
            spec.id,
            &models_dir,
            spec.model_file,
            spec.model_size,
            spec.model_sha256,
            "model",
            &model_url,
        )
        .await?;
        let mmproj_path = download_tts_file(
            &app,
            spec.id,
            &models_dir,
            spec.mmproj_file,
            spec.mmproj_size,
            spec.mmproj_sha256,
            "mmproj",
            &mmproj_url,
        )
        .await?;
        Ok(format!(
            "{}|{}",
            model_path.to_string_lossy(),
            mmproj_path.to_string_lossy()
        ))
    }
    .await;

    TTS_DOWNLOAD_ACTIVE.store(false, Ordering::SeqCst);
    TTS_DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
fn cancel_tts_download() -> Result<(), String> {
    if TTS_DOWNLOAD_ACTIVE.load(Ordering::SeqCst) {
        TTS_DOWNLOAD_CANCELLED.store(true, Ordering::SeqCst);
    }
    Ok(())
}

#[tauri::command]
fn delete_tts_model(app: AppHandle, model_id: String) -> Result<(), String> {
    let spec = tts_model_spec(&model_id)?;
    if TTS_DOWNLOAD_ACTIVE.load(Ordering::SeqCst) {
        return Err(tr!("Cancel the model download first", "Сначала отмените загрузку модели"));
    }
    let dir = tts_models_dir(&app, spec.id)?;
    for file in [spec.model_file, spec.mmproj_file] {
        for path in [dir.join(file), dir.join(format!("{file}.part"))] {
            if path.exists() {
                fs::remove_file(path).map_err(|error| error.to_string())?;
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn tts_runner_info(app: AppHandle) -> Result<TtsRunnerInfo, String> {
    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    Ok(build_tts_runner_info(tts_runner_display_path(&app, &settings)?))
}

#[tauri::command]
async fn download_tts_runner(
    app: AppHandle,
    state: State<'_, Mutex<TtsProcess>>,
) -> Result<TtsRunnerInfo, String> {
    if TTS_DOWNLOAD_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(tr!("A TTS download is already in progress", "Загрузка TTS уже идёт"));
    }
    TTS_DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);

    let result: Result<TtsRunnerInfo, String> = async {
        kill_tts_child(&app, state.inner())?;
        let asset = runner_asset(RunnerFlavor::Cpu)?;
        let runners_dir = tts_runners_dir(&app)?;
        let url = format!(
            "https://github.com/ggml-org/llama.cpp/releases/download/{release}/{archive}",
            release = LLM_RUNNER_RELEASE,
            archive = asset.archive
        );
        let archive = download_tts_file(
            &app,
            "runner",
            &runners_dir,
            asset.archive,
            asset.size,
            asset.sha256,
            "runner",
            &url,
        )
        .await?;

        let install_dir = tts_runner_install_dir(&app)?;
        if install_dir.exists() {
            fs::remove_dir_all(&install_dir).map_err(|error| error.to_string())?;
        }
        if let Err(error) = crate::platform::unpack_runner(&archive, &runners_dir, LLM_RUNNER_DIR) {
            let _ = fs::remove_file(&archive);
            return Err(tr!(
                "Couldn't unpack the runner: {error}",
                "Не удалось распаковать раннер: {error}"
            ));
        }

        let binary = tts_runner_binary_path(&app)?;
        if !binary.is_file() {
            let _ = fs::remove_file(&archive);
            return Err(tr!("llama-server was not found in the archive", "В архиве не найден llama-server"));
        }
        crate::platform::make_executable(&binary)?;
        #[cfg(target_os = "macos")]
        {
            let _ = Command::new("/usr/bin/xattr")
                .arg("-d")
                .arg("-r")
                .arg("com.apple.quarantine")
                .arg(&install_dir)
                .output();
        }

        let info = build_tts_runner_info(binary.clone());
        let _ = fs::remove_file(&archive);
        if !info.supported {
            return Err(tr!("The downloaded runner is not suitable: {}", "Скачанный раннер не подходит: {}",
                info.version
            ));
        }

        let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
        let mut settings = settings;
        settings.tts.runner_path = binary.to_string_lossy().to_string();
        write_settings(app.clone(), settings)?;
        emit_tts_download_progress(
            &app,
            "runner",
            "runner",
            asset.size,
            asset.size,
            true,
            false,
        );
        Ok(info)
    }
    .await;

    TTS_DOWNLOAD_ACTIVE.store(false, Ordering::SeqCst);
    TTS_DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);
    result
}

#[tauri::command]
fn delete_tts_runner(
    app: AppHandle,
    state: State<'_, Mutex<TtsProcess>>,
) -> Result<TtsRunnerInfo, String> {
    if TTS_DOWNLOAD_ACTIVE.load(Ordering::SeqCst) {
        return Err(tr!("Cancel the TTS download first", "Сначала отмените загрузку TTS"));
    }
    kill_tts_child(&app, state.inner())?;
    if let (Ok(dir), Ok(asset)) = (tts_runners_dir(&app), runner_asset(RunnerFlavor::Cpu)) {
        for path in [
            dir.join(asset.archive),
            dir.join(format!("{}.part", asset.archive)),
        ] {
            if path.exists() {
                fs::remove_file(path).map_err(|error| error.to_string())?;
            }
        }
    }
    let install_dir = tts_runner_install_dir(&app)?;
    if install_dir.exists() {
        fs::remove_dir_all(&install_dir).map_err(|error| error.to_string())?;
    }
    let mut settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    if !settings.tts.runner_path.trim().is_empty() {
        settings.tts.runner_path = String::new();
        write_settings(app.clone(), settings)?;
    }
    Ok(build_tts_runner_info(tts_runner_binary_path(&app)?))
}

#[tauri::command]
fn tts_reference_base64(path: String) -> Result<String, String> {
    if path.trim().is_empty() {
        return Err(tr!("Provide a path to the audio reference", "Укажите путь к аудио-референсу"));
    }
    let path = Path::new(&path);
    if !path.is_file() {
        return Err(tr!("Audio reference file not found", "Файл аудио-референса не найден"));
    }
    let size = fs::metadata(path).map_err(|error| error.to_string())?.len();
    if size > MAX_TTS_REFERENCE_SIZE {
        return Err(tr!("The audio reference is too large (max 25 MB)", "Аудио-референс слишком большой (максимум 25 МБ)"));
    }
    let bytes = fs::read(path).map_err(|error| error.to_string())?;
    let is_wav = bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WAVE";
    let is_mp3 = bytes.len() >= 3
        && (&bytes[0..3] == b"ID3" || (bytes[0] == 0xFF && (bytes[1] & 0xE0) == 0xE0));
    if !is_wav && !is_mp3 {
        return Err(tr!("Only WAV and MP3 audio files are supported", "Поддерживаются только аудиофайлы WAV и MP3"));
    }
    Ok(base64::Engine::encode(
        &base64::engine::general_purpose::STANDARD,
        bytes,
    ))
}

#[tauri::command]
fn tts_status(app: AppHandle, state: State<'_, Mutex<TtsProcess>>) -> Result<ModelStatus, String> {
    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    let model_label = tts_model_spec(&settings.tts.model_id)
        .map(|spec| spec.label)
        .unwrap_or("TTS");
    let mut process = state.lock().map_err(|error| error.to_string())?;
    if let Some(child) = process.child.as_mut() {
        if let Ok(Some(code)) = child.try_wait() {
            process.child = None;
            process.status = "error".to_string();
            process.message = tr!("The {model_label} process exited ({code}). {}", "Процесс {model_label} завершился ({code}). {}",
                log_tail(&json_path(&app, TTS_LOG_FILE)?)
            );
            remove_tts_pid(&app);
        }
    }

    let port = settings.tts.port;
    if port == settings.port || port == settings.speech.stt_port {
        process.status = "error".to_string();
        process.message = tr!("The TTS port matches the LLM or STT port", "TTS-порт совпадает с портом LLM или STT");
        remove_tts_pid(&app);
        return Ok(process.status());
    }
    if process.status != "loaded" && port_open(port) {
        if let Some(pid) = llama_listener_pid(port) {
            process.status = "loaded".to_string();
            process.message = tr!("{model_label} is already running on port {port}", "{model_label} уже запущен на порту {port}");
            write_json(&app, TTS_PID_FILE, &TtsPid { pid, port }).ok();
        }
    } else if process.status == "loaded" && !port_open(port) {
        process.status = "idle".to_string();
        process.message.clear();
        remove_tts_pid(&app);
    }

    Ok(process.status())
}

#[tauri::command]
fn tts_start(app: AppHandle, state: State<'_, Mutex<TtsProcess>>) -> Result<ModelStatus, String> {
    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    let runner = resolve_tts_runner(&app, &settings)?;
    let port = settings.tts.port;
    if port == 0 {
        return Err(tr!("Enter a valid TTS port", "Укажите корректный TTS-порт"));
    }
    if port == settings.port || port == settings.speech.stt_port {
        return Err(tr!("The TTS port must differ from the LLM and STT ports", "TTS-порт должен отличаться от портов LLM и STT"));
    }
    let spec = tts_model_spec(&settings.tts.model_id)?;
    let model_path = tts_model_file_path(&app, spec)?;
    let mmproj_path = tts_mmproj_file_path(&app, spec)?;
    let model_size = fs::metadata(&model_path).map(|meta| meta.len()).unwrap_or(0);
    let mmproj_size = fs::metadata(&mmproj_path).map(|meta| meta.len()).unwrap_or(0);
    if !model_path.is_file() || model_size != spec.model_size {
        return Err(tr!("The model {} is not downloaded", "Модель {} не скачана", spec.label));
    }
    if !mmproj_path.is_file() || mmproj_size != spec.mmproj_size {
        return Err(tr!("mmproj {} is not downloaded", "mmproj {} не скачан", spec.label));
    }

    kill_tts_child(&app, state.inner())?;
    set_tts_status(
        state.inner(),
        "loading",
        tr!("Loading {}…", "Загрузка {}…", spec.label),
    )?;

    let working_dir = runner.parent().unwrap_or_else(|| Path::new("."));
    let log_path = json_path(&app, TTS_LOG_FILE)?;
    let stdout = fs::File::create(&log_path).map_err(|error| error.to_string())?;
    let stderr = stdout.try_clone().map_err(|error| error.to_string())?;

    let mut command = Command::new(&runner);
    command
        .current_dir(working_dir)
        .arg("-m")
        .arg(&model_path)
        .arg("--mmproj")
        .arg(&mmproj_path)
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(port.to_string())
        .arg("-ngl")
        .arg("99")
        .arg("-c")
        .arg("8196")
        .stdout(Stdio::from(stdout))
        .stderr(Stdio::from(stderr));
    platform::hide_console(&mut command);
    let child = command
        .spawn()
        .map_err(|error| {
            let message = tr!("Couldn't start {}: {error}", "Не удалось запустить {}: {error}", spec.label);
            set_tts_status(state.inner(), "error", message.clone()).ok();
            message
        })?;

    let pid = child.id();
    {
        let mut process = state.lock().map_err(|error| error.to_string())?;
        process.child = Some(child);
    }
    write_json(&app, TTS_PID_FILE, &TtsPid { pid, port }).ok();

    let deadline = Instant::now() + Duration::from_secs(120);
    loop {
        {
            let mut process = state.lock().map_err(|error| error.to_string())?;
            if let Some(child) = process.child.as_mut() {
                if let Ok(Some(code)) = child.try_wait() {
                    process.child = None;
                    process.status = "error".to_string();
                    process.message =
                        tr!("Process exited ({code}). {}", "Процесс завершился ({code}). {}", log_tail(&log_path));
                    remove_tts_pid(&app);
                    return Ok(process.status());
                }
            }
        }

        if tts_health_ok(port) {
            let mut process = state.lock().map_err(|error| error.to_string())?;
            process.status = "loaded".to_string();
            process.message = tr!("{} loaded on port {port}", "{} загружен на порту {port}", spec.label);
            return Ok(process.status());
        }

        if Instant::now() >= deadline {
            let mut process = state.lock().map_err(|error| error.to_string())?;
            process.status = "error".to_string();
            process.message = tr!("TTS load timeout. {}", "Таймаут загрузки TTS. {}", log_tail(&log_path));
            return Ok(process.status());
        }

        thread::sleep(Duration::from_millis(250));
    }
}

#[tauri::command]
fn tts_stop(app: AppHandle, state: State<'_, Mutex<TtsProcess>>) -> Result<ModelStatus, String> {
    kill_tts_child(&app, state.inner())?;
    Ok(state.lock().map_err(|error| error.to_string())?.status())
}

#[tauri::command]
async fn transcribe_audio(app: AppHandle, bytes: Vec<u8>, language: String) -> Result<String, String> {
    let settings = read_json::<AppSettings>(&app, SETTINGS_FILE, AppSettings::default())?;
    let port = settings.speech.stt_port;
    if !port_open(port) {
        return Err(tr!("Local STT is not running", "Локальный STT не запущен"));
    }

    let byte_count = bytes.len();
    if let Ok(path) = json_path(&app, "speech-capture.wav") {
        let _ = fs::write(path, &bytes);
    }
    let part = reqwest::multipart::Part::bytes(bytes)
        .file_name("audio.wav")
        .mime_str("audio/wav")
        .map_err(|error| error.to_string())?;
    let form = reqwest::multipart::Form::new()
        .part("file", part)
        .text("response_format", "json")
        .text("language", speech_language(&language));
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .post(format!("http://127.0.0.1:{port}/v1/audio/transcriptions"))
        .multipart(form)
        .send()
        .await
        .map_err(|error| error.to_string())?;
    let status = response.status();
    let body = response.text().await.map_err(|error| error.to_string())?;
    append_speech_debug_line(
        &app,
        &format!(
            "transcribe bytes={} lang={} status={} body={}",
            byte_count,
            speech_language(&language),
            status,
            body.chars().take(600).collect::<String>()
        ),
    );
    if !status.is_success() {
        return Err(format!("CrispASR: {status} {body}"));
    }
    let value: serde_json::Value =
        serde_json::from_str(&body).map_err(|error| error.to_string())?;
    let text = value
        .get("text")
        .and_then(|item| item.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    Ok(text)
}

#[tauri::command]
fn list_vrm_models(app: AppHandle) -> Result<Vec<String>, String> {
    let dir = models_dir(&app)?;
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut names = Vec::new();
    for entry in fs::read_dir(dir).map_err(|error| error.to_string())? {
        let entry = entry.map_err(|error| error.to_string())?;
        if !entry.path().is_file() {
            continue;
        }
        if let Some(name) = entry.file_name().to_str() {
            if name.to_ascii_lowercase().ends_with(".vrm") {
                names.push(name.to_string());
            }
        }
    }
    names.sort();
    Ok(names)
}

#[tauri::command]
fn save_vrm_model(app: AppHandle, name: String, bytes: Vec<u8>) -> Result<String, String> {
    let dir = models_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;

    let file_name = unique_file_name(&dir, &name);
    fs::write(dir.join(&file_name), bytes).map_err(|error| error.to_string())?;
    Ok(file_name)
}

#[tauri::command]
fn read_vrm_model(app: AppHandle, file_name: String) -> Result<Vec<u8>, String> {
    let safe_name = safe_file_name(&file_name);
    if safe_name != file_name {
        return Err(tr!("Invalid model file name", "Недопустимое имя файла модели"));
    }
    fs::read(models_dir(&app)?.join(safe_name)).map_err(|error| error.to_string())
}

#[tauri::command]
fn read_vrm_model_base64(app: AppHandle, file_name: String) -> Result<String, String> {
    let safe_name = safe_file_name(&file_name);
    if safe_name != file_name {
        return Err(tr!("Invalid model file name", "Недопустимое имя файла модели"));
    }
    let bytes = fs::read(models_dir(&app)?.join(safe_name)).map_err(|error| error.to_string())?;
    Ok(base64::Engine::encode(
        &base64::engine::general_purpose::STANDARD,
        bytes,
    ))
}

#[tauri::command]
fn save_vrm_preview(app: AppHandle, model_id: String, bytes: Vec<u8>) -> Result<(), String> {
    let dir = vrm_previews_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    fs::write(dir.join(vrm_preview_file_name(&model_id)), bytes).map_err(|error| error.to_string())
}

#[tauri::command]
fn read_vrm_preview(app: AppHandle, model_id: String) -> Result<Vec<u8>, String> {
    fs::read(vrm_previews_dir(&app)?.join(vrm_preview_file_name(&model_id)))
        .map_err(|error| error.to_string())
}

fn update_character_model_refs(
    app: &AppHandle,
    from: &str,
    to: Option<&str>,
) -> Result<(), String> {
    let mut characters = read_json::<Vec<StoredCharacter>>(app, CHARACTERS_FILE, Vec::new())?;
    for character in characters.iter_mut() {
        if character.model_id == from {
            character.model_id = to
                .map(str::to_string)
                .unwrap_or_else(|| DEFAULT_MODEL_ID.to_string());
        }
        for id in character.model_ids.iter_mut() {
            if id == from {
                *id = to.unwrap_or_default().to_string();
            }
        }
        character.model_ids.retain(|id| !id.is_empty());
    }
    normalize_character_models(&mut characters);
    persist_characters(app, &characters)
}

#[tauri::command]
fn delete_vrm_model(app: AppHandle, file_name: String) -> Result<(), String> {
    let safe_name = safe_file_name(&file_name);
    if safe_name != file_name {
        return Err(tr!("Invalid model file name", "Недопустимое имя файла модели"));
    }
    fs::remove_file(models_dir(&app)?.join(&safe_name)).map_err(|error| error.to_string())?;
    let _ = fs::remove_file(
        vrm_previews_dir(&app)?.join(vrm_preview_file_name(&safe_name)),
    );
    update_character_model_refs(&app, &safe_name, None)
}

#[tauri::command]
fn rename_vrm_model(
    app: AppHandle,
    old_name: String,
    new_name: String,
) -> Result<String, String> {
    let safe_old = safe_file_name(&old_name);
    if safe_old != old_name {
        return Err(tr!("Invalid model file name", "Недопустимое имя файла модели"));
    }
    let trimmed = new_name.trim();
    if trimmed.is_empty() {
        return Err(tr!("Enter a new model name", "Введите новое имя модели"));
    }

    let dir = models_dir(&app)?;
    let source = dir.join(&safe_old);
    if !source.is_file() {
        return Err(tr!("Model not found", "Модель не найдена"));
    }

    let target_name = unique_file_name(&dir, trimmed);
    if target_name == safe_old {
        return Ok(safe_old);
    }
    fs::rename(&source, dir.join(&target_name)).map_err(|error| error.to_string())?;
    let previews = vrm_previews_dir(&app)?;
    let old_preview = previews.join(vrm_preview_file_name(&safe_old));
    if old_preview.is_file() {
        let _ = fs::rename(old_preview, previews.join(vrm_preview_file_name(&target_name)));
    }
    update_character_model_refs(&app, &safe_old, Some(&target_name))?;
    Ok(target_name)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init());

    #[cfg(feature = "prerelease")]
    {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }

    builder
        .setup(|app| {
            if let Ok(settings) = read_settings(app.handle().clone()) {
                set_ui_language(&settings.ui_language);
            }
            #[cfg(desktop)]
            {
                use tauri_plugin_autostart::MacosLauncher;
                app.handle()
                    .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))?;
                let launch_at_login = read_settings(app.handle().clone())
                    .map(|settings| settings.launch_at_login)
                    .unwrap_or(false);
                sync_autostart(app.handle(), launch_at_login);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            greet,
            read_settings,
            write_settings,
            capture_screen,
            save_chat_image,
            read_chat_image,
            open_chat_image,
            api_chat_completion,
            api_list_models,
            write_layout_settings,
            write_theme,
            write_ui_language,
            open_data_dir,
            quit_app,
            set_active_character,
            read_characters,
            write_characters,
            read_chat,
            append_chat_message,
            clear_chat,
            list_group_chats,
            mark_chat_messages_read,
            read_chat_summary,
            write_chat_summary,
            read_memories,
            write_memories,
            delete_memories,
            read_view_transform,
            write_view_transform,
            list_backgrounds,
            save_background,
            read_background,
            rename_background,
            delete_background,
            read_character_backgrounds,
            write_character_backgrounds,
            validate_gguf,
            validate_runner,
            inspect_gguf,
            runner_info,
            platform_info,
            find_mmproj,
            llm_runner_info,
            download_llm_runner,
            list_recommended_models,
            download_recommended_model,
            cancel_model_download,
            delete_recommended_model,
            start_model,
            stop_model,
            model_status,
            speech_model_info,
            speech_runtime_info,
            download_speech_model,
            cancel_speech_download,
            delete_speech_model,
            stt_status,
            stt_start,
            stt_stop,
            tts_models_info,
            download_tts_model,
            cancel_tts_download,
            delete_tts_model,
            tts_runner_info,
            download_tts_runner,
            delete_tts_runner,
            tts_reference_base64,
            tts_status,
            tts_start,
            tts_stop,
            transcribe_audio,
            speech_debug,
            system_audio::start_system_audio,
            system_audio::stop_system_audio,
            system_audio::system_audio_status,
            list_vrm_models,
            save_vrm_model,
            read_vrm_model,
            read_vrm_model_base64,
            save_vrm_preview,
            read_vrm_preview,
            rename_vrm_model,
            delete_vrm_model
        ])
        .manage(Mutex::new(ModelProcess::default()))
        .manage(Mutex::new(SttProcess::default()))
        .manage(Mutex::new(TtsProcess::default()))
        .manage(system_audio::SystemAudioState::default())
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                let state = app.state::<Mutex<ModelProcess>>();
                kill_model_child(&app, state.inner()).ok();
                let stt_state = app.state::<Mutex<SttProcess>>();
                kill_stt_child(&app, stt_state.inner()).ok();
                let tts_state = app.state::<Mutex<TtsProcess>>();
                kill_tts_child(&app, tts_state.inner()).ok();
                #[cfg(target_os = "macos")]
                {
                    let audio = app.state::<system_audio::SystemAudioState>();
                    if let Some(stream) = audio.stream.lock().ok().and_then(|mut s| s.take()) {
                        stream.stop_capture().ok();
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::{
        parse_llama_build, AppSettings, ContextMode, MemoryItem, MemorySettings, RunnerFlavor,
    };

    #[test]
    fn fresh_settings_default_to_english() {
        assert_eq!(AppSettings::default().ui_language, "en");
    }

    #[test]
    fn memory_settings_default_to_enabled() {
        let memory = MemorySettings::default();
        assert!(memory.enabled);
        assert!(memory.use_in_replies);
        assert_eq!(memory.max_items, 120);
    }

    #[test]
    fn memory_item_deserializes_from_empty_object() {
        let item: MemoryItem = serde_json::from_str("{}").unwrap();
        assert_eq!(item.id, "");
        assert_eq!(item.text, "");
        assert!(!item.pinned);
        assert_eq!(item.confidence, 0.0);
    }

    #[test]
    fn memory_item_round_trips_camel_case() {
        let raw = r#"{
            "id": "mem-1",
            "scope": "user",
            "kind": "fact",
            "text": "Likes coffee",
            "confidence": 0.9,
            "createdAt": 1,
            "lastSeenAt": 2,
            "sourceMessageId": "msg-1",
            "pinned": true
        }"#;
        let item: MemoryItem = serde_json::from_str(raw).unwrap();
        let encoded = serde_json::to_value(&item).unwrap();
        assert_eq!(encoded["createdAt"], 1);
        assert_eq!(encoded["sourceMessageId"], "msg-1");
        assert_eq!(encoded["pinned"], true);
    }

    #[test]
    fn legacy_settings_default_new_runner_fields() {
        let mut value = serde_json::to_value(AppSettings::default()).unwrap();
        {
            let object = value.as_object_mut().unwrap();
            object.remove("contextMode");
            object.remove("gpuLayers");
            object.remove("threads");
            object.remove("chatTemplate");
            object.remove("runnerFlavor");
        }
        let parsed: AppSettings = serde_json::from_value(value).unwrap();
        assert_eq!(parsed.context_mode, ContextMode::Auto);
        assert_eq!(parsed.gpu_layers, 99);
        assert_eq!(parsed.threads, 0);
        assert!(parsed.chat_template.is_empty());
        assert_eq!(parsed.runner_flavor, RunnerFlavor::Cpu);
    }

    #[test]
    fn legacy_settings_without_ui_language_default_to_russian() {
        let mut value = serde_json::to_value(AppSettings::default()).unwrap();
        value.as_object_mut().unwrap().remove("uiLanguage");
        let parsed: AppSettings = serde_json::from_value(value).unwrap();
        assert_eq!(parsed.ui_language, "ru");
    }

    #[test]
    fn ui_language_round_trips_through_settings_json() {
        let mut settings = AppSettings::default();
        settings.ui_language = "ru".to_string();
        let raw = serde_json::to_string(&settings).unwrap();
        let parsed: AppSettings = serde_json::from_str(&raw).unwrap();
        assert_eq!(parsed.ui_language, "ru");
    }

    #[test]
    fn parses_llama_build_from_version_string() {
        assert_eq!(
            parse_llama_build("version: 1.1.0-dev (build 12774, commit 171527522)"),
            Some(12774)
        );
        assert_eq!(
            parse_llama_build("version: 0.7.0-dev (build 12128, commit d7b289683)"),
            Some(12128)
        );
        assert_eq!(parse_llama_build("version unknown"), None);
    }
}
