//! llama-server probing and launch-argument planning.
//!
//! llama.cpp's CLI changes between builds: flags such as `--no-repack` or
//! `--reasoning` only exist in recent releases, and passing an unknown flag
//! makes the server exit before it can load a model. Instead of hard-coding
//! one argument set we probe `--version`/`--help` and build the launch plan
//! from the flags the binary actually advertises.

use crate::gguf::GgufInfo;
use serde::Serialize;
use std::collections::HashMap;
use std::fs;
use std::net::{SocketAddr, TcpStream};
use std::path::Path;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, UNIX_EPOCH};

const AUTO_CONTEXT_CAP: u32 = 16_384;
const CONTEXT_FALLBACK: u32 = 8_192;
const SAFE_CONTEXT_CAP: u32 = 8_192;

#[derive(Serialize, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RunnerFlags {
    pub jinja: bool,
    pub flash_attn: bool,
    pub no_repack: bool,
    pub reasoning: bool,
    pub kv_cache: bool,
    pub chat_template: bool,
    pub mmproj: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RunnerInfo {
    pub path: String,
    pub exists: bool,
    pub supported: bool,
    pub build: Option<u64>,
    pub version: String,
    pub flags: RunnerFlags,
    pub message: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ContextMode {
    Auto,
    Manual,
}

impl Default for ContextMode {
    fn default() -> Self {
        Self::Auto
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KvCacheMode {
    F16,
    Q8_0,
}

impl Default for KvCacheMode {
    fn default() -> Self {
        Self::F16
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReasoningMode {
    Off,
    Low,
    Medium,
    High,
    XHigh,
}

impl Default for ReasoningMode {
    fn default() -> Self {
        Self::Off
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum LaunchMode {
    Normal,
    Safe,
}

#[derive(Clone, Debug)]
pub struct LaunchConfig {
    pub gguf_path: String,
    pub mmproj_path: String,
    pub local_vision: bool,
    pub port: u16,
    pub context_size: u32,
    pub context_mode: ContextMode,
    pub kv_cache: KvCacheMode,
    pub reasoning: ReasoningMode,
    pub gpu_layers: i32,
    pub threads: u32,
    pub chat_template: String,
}

impl Default for LaunchConfig {
    fn default() -> Self {
        Self {
            gguf_path: String::new(),
            mmproj_path: String::new(),
            local_vision: false,
            port: 8081,
            context_size: 8_192,
            context_mode: ContextMode::Auto,
            kv_cache: KvCacheMode::F16,
            reasoning: ReasoningMode::Off,
            gpu_layers: 99,
            threads: 0,
            chat_template: String::new(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModelLaunchPlan {
    pub args: Vec<String>,
    pub context_size: u32,
    pub warning: Option<String>,
}

pub fn parse_llama_build(version: &str) -> Option<u64> {
    let lower = version.to_ascii_lowercase();
    let start = lower.find("build ")? + 6;
    let tail = &version[start..];
    let end = tail
        .find(|character: char| !character.is_ascii_digit())
        .unwrap_or(tail.len());
    tail[..end].parse::<u64>().ok()
}

fn combined_output(path: &Path, argument: &str) -> Option<String> {
    let parent = path.parent().unwrap_or_else(|| Path::new("."));
    let output = Command::new(path)
        .arg(argument)
        .current_dir(parent)
        .output()
        .ok()?;
    let mut text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !stderr.is_empty() {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(&stderr);
    }
    Some(text)
}

fn help_mentions(help: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| help.contains(needle))
}

fn parse_flags(help: &str) -> RunnerFlags {
    RunnerFlags {
        jinja: help_mentions(help, &["--jinja"]),
        flash_attn: help_mentions(help, &["-fa,", "-fa ", "--flash-attn"]),
        no_repack: help_mentions(help, &["--no-repack"]),
        reasoning: help_mentions(help, &["--reasoning"]),
        kv_cache: help_mentions(help, &["-ctk", "--cache-type-k", "--cache-type-v"]),
        chat_template: help_mentions(help, &["--chat-template"]),
        mmproj: help_mentions(help, &["--mmproj"]),
    }
}

/// Probe the runner without caching. Used by tests and by the cached wrapper.
pub fn probe_runner(path: &Path) -> RunnerInfo {
    let exists = path.is_file();
    let path_text = path.to_string_lossy().to_string();
    if !exists {
        return RunnerInfo {
            path: path_text,
            exists: false,
            supported: false,
            build: None,
            version: String::new(),
            flags: RunnerFlags::default(),
            message: tr!(
                "The runner is not installed yet",
                "Раннер ещё не установлен"
            ),
        };
    }

    let version = combined_output(path, "--version").unwrap_or_else(|| {
        tr!(
            "Couldn't read the runner version",
            "Не удалось прочитать версию раннера"
        )
    });
    let build = parse_llama_build(&version);
    let help = combined_output(path, "--help").unwrap_or_default();
    let flags = parse_flags(&help);
    let looks_like_llama = help_mentions(&help, &["llama", "--model", "-m,"]);

    let (supported, message) = if build.is_some() || looks_like_llama {
        match build {
            Some(build) => (
                true,
                tr!(
                    "A compatible runner is installed (build {build})",
                    "Совместимый раннер установлен (сборка {build})"
                ),
            ),
            None => (
                true,
                tr!(
                    "The runner responds but its build number is unknown",
                    "Раннер отвечает, но номер сборки неизвестен"
                ),
            ),
        }
    } else {
        (
            false,
            tr!(
                "This file does not look like llama-server",
                "Этот файл не похож на llama-server"
            ),
        )
    };

    RunnerInfo {
        path: path_text,
        exists,
        supported,
        build,
        version,
        flags,
        message,
    }
}

static RUNNER_CACHE: OnceLock<Mutex<HashMap<String, (u64, RunnerInfo)>>> = OnceLock::new();

fn file_stamp(path: &Path) -> u64 {
    fs::metadata(path)
        .ok()
        .and_then(|meta| meta.modified().ok())
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

/// Probe the runner and reuse the result until the binary's mtime changes.
pub fn probe_runner_cached(path: &Path) -> RunnerInfo {
    let key = path.to_string_lossy().to_string();
    let stamp = file_stamp(path);
    let cache = RUNNER_CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Ok(guard) = cache.lock() {
        if let Some((cached_stamp, info)) = guard.get(&key) {
            if *cached_stamp == stamp {
                return info.clone();
            }
        }
    }

    let info = probe_runner(path);
    if let Ok(mut guard) = cache.lock() {
        guard.insert(key, (stamp, info.clone()));
    }
    info
}

fn desired_context(config: &LaunchConfig, gguf: Option<&GgufInfo>) -> u32 {
    match config.context_mode {
        ContextMode::Auto => gguf
            .and_then(|info| info.context_length)
            .filter(|value| *value > 0)
            .map(|value| value.min(AUTO_CONTEXT_CAP))
            .unwrap_or(CONTEXT_FALLBACK),
        ContextMode::Manual => {
            if config.context_size == 0 {
                CONTEXT_FALLBACK
            } else {
                config.context_size
            }
        }
    }
}

fn context_warning(config: &LaunchConfig, gguf: Option<&GgufInfo>) -> Option<String> {
    if config.context_mode != ContextMode::Manual {
        return None;
    }
    let trained = gguf?.context_length.filter(|value| *value > 0)?;
    if config.context_size > trained {
        Some(tr!(
            "The selected context ({}) is larger than the model was trained for ({}). llama.cpp will reduce it.",
            "Выбранный контекст ({}) больше, чем контекст обучения модели ({}). llama.cpp уменьшит его.",
            config.context_size,
            trained
        ))
    } else {
        None
    }
}

fn push_value(args: &mut Vec<String>, value: impl Into<String>) {
    args.push(value.into());
}

fn push_pair(args: &mut Vec<String>, key: &str, value: impl Into<String>) {
    args.push(key.to_string());
    args.push(value.into());
}

/// Build the full llama-server argument list for the given mode.
pub fn build_model_args(
    config: &LaunchConfig,
    gguf: Option<&GgufInfo>,
    flags: &RunnerFlags,
    mode: LaunchMode,
) -> ModelLaunchPlan {
    let desired = desired_context(config, gguf);
    let context_size = match mode {
        LaunchMode::Normal => desired,
        LaunchMode::Safe => desired.min(SAFE_CONTEXT_CAP),
    };
    let has_chat_template = gguf
        .map(|info| info.has_chat_template)
        .unwrap_or(false);

    let mut args = Vec::new();
    push_pair(&mut args, "-m", config.gguf_path.clone());
    if config.local_vision && !config.mmproj_path.trim().is_empty() && flags.mmproj {
        push_pair(&mut args, "--mmproj", config.mmproj_path.clone());
    }
    push_pair(&mut args, "--host", "127.0.0.1");
    push_pair(&mut args, "--port", config.port.to_string());
    push_pair(&mut args, "-ngl", config.gpu_layers.to_string());
    push_pair(&mut args, "-c", context_size.to_string());

    if mode == LaunchMode::Normal {
        if flags.flash_attn {
            push_pair(&mut args, "-fa", "on");
        }
        if flags.jinja && has_chat_template {
            push_value(&mut args, "--jinja");
        }
        if flags.no_repack {
            push_value(&mut args, "--no-repack");
        }
        if flags.kv_cache && config.kv_cache == KvCacheMode::Q8_0 {
            push_pair(&mut args, "-ctk", "q8_0");
            push_pair(&mut args, "-ctv", "q8_0");
        }
        if flags.reasoning {
            match config.reasoning {
                ReasoningMode::Off => {
                    push_pair(&mut args, "--reasoning", "off");
                }
                ReasoningMode::Low
                | ReasoningMode::Medium
                | ReasoningMode::High
                | ReasoningMode::XHigh => {
                    push_pair(&mut args, "--reasoning", "on");
                    let effort = match config.reasoning {
                        ReasoningMode::Low => "low",
                        ReasoningMode::Medium => "medium",
                        ReasoningMode::High => "high",
                        ReasoningMode::XHigh => "xhigh",
                        ReasoningMode::Off => "off",
                    };
                    push_pair(&mut args, "--reasoning-effort", effort);
                }
            }
        }
        if flags.chat_template && !config.chat_template.trim().is_empty() {
            push_pair(&mut args, "--chat-template", config.chat_template.clone());
        }
    }

    if config.threads > 0 {
        push_pair(&mut args, "-t", config.threads.to_string());
    }

    ModelLaunchPlan {
        args,
        context_size,
        warning: context_warning(config, gguf),
    }
}

/// `GET /health` with a short timeout. A listening port alone is not enough:
/// llama-server opens it before the model finishes loading.
pub fn health_ok(port: u16) -> bool {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = match TcpStream::connect_timeout(&address, Duration::from_millis(500)) {
        Ok(stream) => stream,
        Err(_) => return false,
    };
    if stream.set_read_timeout(Some(Duration::from_millis(500))).is_err()
        || stream
            .set_write_timeout(Some(Duration::from_millis(500)))
            .is_err()
    {
        return false;
    }
    let request = format!(
        "GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    );
    if std::io::Write::write_all(&mut stream, request.as_bytes()).is_err() {
        return false;
    }
    let mut buffer = [0u8; 2048];
    let read = std::io::Read::read(&mut stream, &mut buffer).unwrap_or(0);
    String::from_utf8_lossy(&buffer[..read]).contains("\"status\":\"ok\"")
}

/// One-token chat completion used to verify that the chat template and model
/// actually work after `/health` reports ready.
pub fn smoke_ok(port: u16) -> bool {
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = match TcpStream::connect_timeout(&address, Duration::from_millis(500)) {
        Ok(stream) => stream,
        Err(_) => return false,
    };
    if stream.set_read_timeout(Some(Duration::from_secs(10))).is_err()
        || stream
            .set_write_timeout(Some(Duration::from_secs(5)))
            .is_err()
    {
        return false;
    }

    let body = r#"{"model":"local-model","messages":[{"role":"user","content":"hi"}],"max_tokens":1,"stream":false}"#;
    let request = format!(
        "POST /v1/chat/completions HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    );
    if std::io::Write::write_all(&mut stream, request.as_bytes()).is_err() {
        return false;
    }

    let mut response = String::new();
    let mut buffer = [0u8; 4096];
    loop {
        match std::io::Read::read(&mut stream, &mut buffer) {
            Ok(0) => break,
            Ok(read) => {
                response.push_str(&String::from_utf8_lossy(&buffer[..read]));
                if response.len() > 65_536 {
                    break;
                }
            }
            Err(_) => break,
        }
    }

    let status_ok = response
        .lines()
        .next()
        .map(|line| line.contains(" 200"))
        .unwrap_or(false);
    status_ok && response.contains("\"choices\"")
}

/// Turn a llama-server log tail into an actionable hint.
pub fn hint_for_log(log: &str) -> Option<String> {
    let lower = log.to_ascii_lowercase();
    if lower.contains("unknown argument") || lower.contains("invalid argument") {
        return Some(tr!(
            "The runner does not recognise one of the flags. Update llama-server to the latest build.",
            "Раннер не понимает один из флагов. Обновите llama-server до свежей сборки."
        ));
    }
    if lower.contains("out of memory")
        || lower.contains("failed to allocate")
        || lower.contains("cuda error")
        || lower.contains("metal")
    {
        return Some(tr!(
            "The model ran out of memory. Reduce the context or GPU layers, or try the CPU runner.",
            "Модели не хватило памяти. Уменьшите контекст или число слоёв на GPU, либо попробуйте CPU-раннер."
        ));
    }
    if lower.contains("chat template") || lower.contains("jinja") {
        return Some(tr!(
            "The model has no usable chat template. Pick another model or set a template manually.",
            "У модели нет подходящего шаблона чата. Выберите другую модель или задайте шаблон вручную."
        ));
    }
    if lower.contains("unsupported") || lower.contains("failed to load") {
        return Some(tr!(
            "The model or quantization is not supported by this runner. Update llama-server or pick another quant.",
            "Модель или квантование не поддерживаются этим раннером. Обновите llama-server или выберите другой квант."
        ));
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gguf(context: Option<u32>, template: bool) -> GgufInfo {
        GgufInfo {
            path: "/models/test.gguf".to_string(),
            file_size: 1,
            version: 3,
            architecture: "llama".to_string(),
            name: "test".to_string(),
            context_length: context,
            file_type: Some(13),
            quant: Some("Q4_K_M".to_string()),
            has_chat_template: template,
            chat_template: template.then(|| "{{ messages }}".to_string()),
            split_count: None,
            split_index: None,
            has_vision_encoder: false,
        }
    }

    fn all_flags() -> RunnerFlags {
        RunnerFlags {
            jinja: true,
            flash_attn: true,
            no_repack: true,
            reasoning: true,
            kv_cache: true,
            chat_template: true,
            mmproj: true,
        }
    }

    fn config() -> LaunchConfig {
        LaunchConfig {
            gguf_path: "/models/test.gguf".to_string(),
            ..LaunchConfig::default()
        }
    }

    fn has(args: &[String], key: &str) -> bool {
        args.iter().any(|argument| argument == key)
    }

    fn has_pair(args: &[String], key: &str, value: &str) -> bool {
        args.windows(2)
            .any(|pair| pair[0] == key && pair[1] == value)
    }

    #[test]
    fn parses_build_number() {
        assert_eq!(
            parse_llama_build("version: 1.1.0-dev (build 12774, commit 171527522)"),
            Some(12_774)
        );
        assert_eq!(parse_llama_build("no build here"), None);
    }

    #[test]
    fn parses_help_flags() {
        let help = "-fa, --flash-attn [on|off|auto]\n--jinja\n--no-repack\n--reasoning [on|off]\n-ctk, --cache-type-k TYPE\n--chat-template TEMPLATE\n--mmproj FILE";
        let flags = parse_flags(help);
        assert!(flags.jinja);
        assert!(flags.flash_attn);
        assert!(flags.no_repack);
        assert!(flags.reasoning);
        assert!(flags.kv_cache);
        assert!(flags.chat_template);
        assert!(flags.mmproj);
    }

    #[test]
    fn old_runner_gets_only_core_flags() {
        let plan = build_model_args(
            &config(),
            Some(&gguf(Some(8_192), true)),
            &RunnerFlags::default(),
            LaunchMode::Normal,
        );
        assert!(has(&plan.args, "-m"));
        assert!(has(&plan.args, "-ngl"));
        assert!(has(&plan.args, "-c"));
        assert!(!has(&plan.args, "--jinja"));
        assert!(!has(&plan.args, "-fa"));
        assert!(!has(&plan.args, "--no-repack"));
        assert!(!has(&plan.args, "--reasoning"));
        assert!(!has(&plan.args, "-ctk"));
    }

    #[test]
    fn jinja_requires_a_model_template() {
        let with_template = build_model_args(
            &config(),
            Some(&gguf(Some(8_192), true)),
            &all_flags(),
            LaunchMode::Normal,
        );
        assert!(has(&with_template.args, "--jinja"));

        let without_template = build_model_args(
            &config(),
            Some(&gguf(Some(8_192), false)),
            &all_flags(),
            LaunchMode::Normal,
        );
        assert!(!has(&without_template.args, "--jinja"));
    }

    #[test]
    fn auto_context_uses_model_metadata_and_caps() {
        let small = build_model_args(
            &config(),
            Some(&gguf(Some(4_096), true)),
            &RunnerFlags::default(),
            LaunchMode::Normal,
        );
        assert_eq!(small.context_size, 4_096);

        let huge = build_model_args(
            &config(),
            Some(&gguf(Some(131_072), true)),
            &RunnerFlags::default(),
            LaunchMode::Normal,
        );
        assert_eq!(huge.context_size, AUTO_CONTEXT_CAP);

        let unknown = build_model_args(&config(), None, &RunnerFlags::default(), LaunchMode::Normal);
        assert_eq!(unknown.context_size, CONTEXT_FALLBACK);
    }

    #[test]
    fn manual_context_warns_when_larger_than_trained() {
        let config = LaunchConfig {
            context_mode: ContextMode::Manual,
            context_size: 32_768,
            ..config()
        };
        let plan = build_model_args(
            &config,
            Some(&gguf(Some(8_192), true)),
            &RunnerFlags::default(),
            LaunchMode::Normal,
        );
        assert_eq!(plan.context_size, 32_768);
        assert!(plan.warning.is_some());
    }

    #[test]
    fn safe_mode_drops_optional_flags_and_caps_context() {
        let config = LaunchConfig {
            kv_cache: KvCacheMode::Q8_0,
            reasoning: ReasoningMode::High,
            chat_template: "{{ messages }}".to_string(),
            threads: 4,
            ..config()
        };
        let plan = build_model_args(
            &config,
            Some(&gguf(Some(32_768), true)),
            &all_flags(),
            LaunchMode::Safe,
        );
        assert_eq!(plan.context_size, SAFE_CONTEXT_CAP);
        assert!(!has(&plan.args, "--jinja"));
        assert!(!has(&plan.args, "-fa"));
        assert!(!has(&plan.args, "--no-repack"));
        assert!(!has(&plan.args, "--reasoning"));
        assert!(!has(&plan.args, "-ctk"));
        assert!(!has(&plan.args, "--chat-template"));
        assert!(has(&plan.args, "-t"));
    }

    #[test]
    fn reasoning_and_kv_are_forwarded_when_supported() {
        let config = LaunchConfig {
            kv_cache: KvCacheMode::Q8_0,
            reasoning: ReasoningMode::Medium,
            ..config()
        };
        let plan = build_model_args(
            &config,
            Some(&gguf(Some(8_192), true)),
            &all_flags(),
            LaunchMode::Normal,
        );
        assert!(has_pair(&plan.args, "-ctk", "q8_0"));
        assert!(has_pair(&plan.args, "-ctv", "q8_0"));
        assert!(has_pair(&plan.args, "--reasoning", "on"));
        assert!(has_pair(&plan.args, "--reasoning-effort", "medium"));
    }

    #[test]
    fn mmproj_requires_vision_and_support() {
        let config = LaunchConfig {
            local_vision: true,
            mmproj_path: "/models/mmproj.gguf".to_string(),
            ..config()
        };
        let supported = build_model_args(
            &config,
            Some(&gguf(Some(8_192), true)),
            &all_flags(),
            LaunchMode::Normal,
        );
        assert!(has(&supported.args, "--mmproj"));

        let unsupported = build_model_args(
            &config,
            Some(&gguf(Some(8_192), true)),
            &RunnerFlags::default(),
            LaunchMode::Normal,
        );
        assert!(!has(&unsupported.args, "--mmproj"));
    }

    #[test]
    fn chat_template_override_is_optional() {
        let config = LaunchConfig {
            chat_template: "{{ messages }}".to_string(),
            ..config()
        };
        let plan = build_model_args(
            &config,
            Some(&gguf(Some(8_192), true)),
            &all_flags(),
            LaunchMode::Normal,
        );
        assert!(has_pair(&plan.args, "--chat-template", "{{ messages }}"));
    }

    #[test]
    fn health_check_fails_on_closed_port() {
        assert!(!health_ok(9));
    }

    #[test]
    fn smoke_check_fails_on_closed_port() {
        assert!(!smoke_ok(9));
    }

    #[test]
    fn recognises_common_failure_hints() {
        assert!(hint_for_log("error: unknown argument '--no-repack'").is_some());
        assert!(hint_for_log("CUDA error: out of memory").is_some());
        assert!(hint_for_log("failed to apply chat template").is_some());
        assert!(hint_for_log("unsupported model architecture").is_some());
        assert!(hint_for_log("all good").is_none());
    }
}
