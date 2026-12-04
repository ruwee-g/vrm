//! Minimal GGUF header/metadata inspector.
//!
//! Only the header and the key/value metadata are read. Tensor data is never
//! touched, so inspecting a multi-gigabyte model is cheap. The parser is
//! defensive: every length is bounded so a corrupted file cannot make the app
//! allocate gigabytes or loop forever.

use serde::Serialize;
use std::fs::File;
use std::io::{BufReader, Read};
use std::path::Path;

const GGUF_MAGIC: [u8; 4] = *b"GGUF";
const MAX_KV_COUNT: u64 = 100_000;
const MAX_KEY_LEN: u64 = 4_096;
const MAX_STRING_LEN: u64 = 1_048_576;
const MAX_ARRAY_LEN: u64 = 1_000_000;
const MAX_ARRAY_DEPTH: u8 = 8;
const TEMPLATE_CHAR_CAP: usize = 16_384;

/// Everything the launcher needs to know about a GGUF file.
#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GgufInfo {
    pub path: String,
    pub file_size: u64,
    pub version: u32,
    pub architecture: String,
    pub name: String,
    pub context_length: Option<u32>,
    pub file_type: Option<u32>,
    pub quant: Option<String>,
    pub has_chat_template: bool,
    pub chat_template: Option<String>,
    pub split_count: Option<u32>,
    pub split_index: Option<u32>,
    pub has_vision_encoder: bool,
}

/// Read the GGUF header and metadata for `path`.
pub fn inspect_gguf(path: &Path) -> Result<GgufInfo, String> {
    let file = File::open(path).map_err(|error| {
        tr!(
            "Couldn't open the GGUF file: {error}",
            "Не удалось открыть GGUF-файл: {error}"
        )
    })?;
    let file_size = file.metadata().map(|meta| meta.len()).unwrap_or(0);
    parse_gguf(BufReader::new(file), file_size, path)
}

fn parse_gguf<R: Read>(reader: R, file_size: u64, path: &Path) -> Result<GgufInfo, String> {
    let mut reader = reader;
    let mut magic = [0u8; 4];
    reader.read_exact(&mut magic).map_err(|_| not_gguf())?;
    if magic != GGUF_MAGIC {
        return Err(not_gguf());
    }

    let mut version_bytes = [0u8; 4];
    reader
        .read_exact(&mut version_bytes)
        .map_err(|_| truncated())?;
    let version = u32::from_le_bytes(version_bytes);
    if !(1..=3).contains(&version) {
        return Err(tr!(
            "Unsupported GGUF version {version}",
            "Неподдерживаемая версия GGUF: {version}"
        ));
    }

    let mut cursor = MetadataReader { inner: reader, version };
    let _tensor_count = cursor.count()?;
    let kv_count = cursor.count()?;
    if kv_count > MAX_KV_COUNT {
        return Err(tr!(
            "The GGUF metadata is too large ({kv_count} entries)",
            "Метаданные GGUF слишком большие ({kv_count} записей)"
        ));
    }

    let mut architecture = String::new();
    let mut name = String::new();
    let mut contexts: Vec<(String, u32)> = Vec::new();
    let mut file_type = None;
    let mut chat_template = None;
    let mut split_count = None;
    let mut split_index = None;
    let mut has_vision_encoder = false;

    for _ in 0..kv_count {
        let key = cursor.string_limited(MAX_KEY_LEN)?;
        let mut value = None;
        cursor.read_value(&mut value)?;

        match key.as_str() {
            "general.architecture" => {
                if let Some(text) = value.as_ref().and_then(|value| value.as_str()) {
                    architecture = text.to_string();
                }
            }
            "general.name" => {
                if let Some(text) = value.as_ref().and_then(|value| value.as_str()) {
                    name = text.to_string();
                }
            }
            "general.file_type" => file_type = value.as_ref().and_then(|value| value.as_u32()),
            "tokenizer.chat_template" => {
                chat_template = value.as_ref().and_then(|value| value.as_str()).map(truncate_template)
            }
            "split.count" => split_count = value.as_ref().and_then(|value| value.as_u32()),
            "split.no" => split_index = value.as_ref().and_then(|value| value.as_u32()),
            "clip.has_vision_encoder" | "vision.has_vision_encoder" => {
                has_vision_encoder = value.as_ref().and_then(|value| value.as_bool()).unwrap_or(false);
            }
            _ => {
                if key.ends_with(".context_length") {
                    if let Some(context) = value.as_ref().and_then(|value| value.as_u32()) {
                        contexts.push((key, context));
                    }
                }
            }
        }
    }

    let context_length = select_context(&architecture, &contexts);
    let quant = file_type
        .and_then(quant_from_file_type)
        .map(str::to_string)
        .or_else(|| quant_from_file_name(path));
    let name = if name.trim().is_empty() {
        path.file_stem()
            .map(|stem| stem.to_string_lossy().to_string())
            .unwrap_or_default()
    } else {
        name
    };
    let has_chat_template = chat_template
        .as_deref()
        .map(|template| !template.trim().is_empty())
        .unwrap_or(false);

    Ok(GgufInfo {
        path: path.to_string_lossy().to_string(),
        file_size,
        version,
        architecture,
        name,
        context_length,
        file_type,
        quant,
        has_chat_template,
        chat_template,
        split_count,
        split_index,
        has_vision_encoder,
    })
}

fn truncate_template(template: &str) -> String {
    template.chars().take(TEMPLATE_CHAR_CAP).collect()
}

fn select_context(architecture: &str, contexts: &[(String, u32)]) -> Option<u32> {
    let preferred = format!("{architecture}.context_length");
    let order = [preferred.as_str(), "llama.context_length", "general.context_length"];
    for key in order {
        if let Some((_, value)) = contexts.iter().find(|(candidate, _)| candidate == key) {
            if *value > 0 {
                return Some(*value);
            }
        }
    }
    contexts
        .iter()
        .map(|(_, value)| *value)
        .find(|value| *value > 0)
}

fn not_gguf() -> String {
    tr!(
        "This file is not a valid GGUF model",
        "Этот файл не является корректной GGUF-моделью"
    )
}

fn truncated() -> String {
    tr!(
        "The GGUF header is truncated or damaged",
        "Заголовок GGUF обрезан или повреждён"
    )
}

fn unsupported_value(kind: u32) -> String {
    tr!(
        "Unsupported GGUF metadata type {kind}",
        "Неподдерживаемый тип метаданных GGUF: {kind}"
    )
}

struct MetadataReader<R> {
    inner: R,
    version: u32,
}

impl<R: Read> MetadataReader<R> {
    fn read_exact(&mut self, buffer: &mut [u8]) -> Result<(), String> {
        self.inner.read_exact(buffer).map_err(|_| truncated())
    }

    fn u8(&mut self) -> Result<u8, String> {
        let mut buffer = [0u8; 1];
        self.read_exact(&mut buffer)?;
        Ok(buffer[0])
    }

    fn u16(&mut self) -> Result<u16, String> {
        let mut buffer = [0u8; 2];
        self.read_exact(&mut buffer)?;
        Ok(u16::from_le_bytes(buffer))
    }

    fn u32(&mut self) -> Result<u32, String> {
        let mut buffer = [0u8; 4];
        self.read_exact(&mut buffer)?;
        Ok(u32::from_le_bytes(buffer))
    }

    fn u64(&mut self) -> Result<u64, String> {
        let mut buffer = [0u8; 8];
        self.read_exact(&mut buffer)?;
        Ok(u64::from_le_bytes(buffer))
    }

    /// GGUF v1 stores all counts as 32-bit values; v2+ uses 64-bit.
    fn count(&mut self) -> Result<u64, String> {
        if self.version == 1 {
            Ok(self.u32()? as u64)
        } else {
            self.u64()
        }
    }

    fn string_limited(&mut self, max_len: u64) -> Result<String, String> {
        let len = self.count()?;
        if len > max_len {
            return Err(tr!(
                "A GGUF text field is too long ({len} bytes)",
                "Текстовое поле GGUF слишком длинное ({len} байт)"
            ));
        }
        let len = usize::try_from(len).map_err(|_| truncated())?;
        let mut buffer = vec![0u8; len];
        self.read_exact(&mut buffer)?;
        String::from_utf8(buffer).map_err(|_| {
            tr!(
                "The GGUF metadata contains invalid UTF-8",
                "Метаданные GGUF содержат некорректный UTF-8"
            )
        })
    }

    fn skip_bytes(&mut self, len: u64) -> Result<(), String> {
        let mut limited = self.inner.by_ref().take(len);
        let copied = std::io::copy(&mut limited, &mut std::io::sink()).map_err(|_| truncated())?;
        if copied != len {
            return Err(truncated());
        }
        Ok(())
    }

    fn read_value(&mut self, out: &mut Option<MetaValue>) -> Result<(), String> {
        let kind = self.u32()?;
        self.read_value_of(kind, out, 0)
    }

    fn read_value_of(
        &mut self,
        kind: u32,
        out: &mut Option<MetaValue>,
        depth: u8,
    ) -> Result<(), String> {
        match kind {
            0 => *out = Some(MetaValue::UInt(self.u8()? as u64)),
            1 => *out = Some(MetaValue::Int((self.u8()? as i8) as i64)),
            2 => *out = Some(MetaValue::UInt(self.u16()? as u64)),
            3 => *out = Some(MetaValue::Int((self.u16()? as i16) as i64)),
            4 => *out = Some(MetaValue::UInt(self.u32()? as u64)),
            5 => *out = Some(MetaValue::Int(self.u32()? as i32 as i64)),
            6 => {
                let value = f32::from_le_bytes(self.u32()?.to_le_bytes());
                *out = Some(MetaValue::Float(value as f64));
            }
            7 => *out = Some(MetaValue::Bool(self.u8()? != 0)),
            8 => *out = Some(MetaValue::Text(self.string_limited(MAX_STRING_LEN)?)),
            9 => {
                if depth >= MAX_ARRAY_DEPTH {
                    return Err(tr!(
                        "The GGUF metadata arrays are nested too deeply",
                        "Массивы метаданных GGUF вложены слишком глубоко"
                    ));
                }
                let element_kind = self.u32()?;
                let count = self.count()?;
                if count > MAX_ARRAY_LEN {
                    return Err(tr!(
                        "A GGUF metadata array is too long ({count} items)",
                        "Массив метаданных GGUF слишком длинный ({count} элементов)"
                    ));
                }
                for _ in 0..count {
                    self.skip_value_of(element_kind, depth + 1)?;
                }
                *out = None;
            }
            10 => *out = Some(MetaValue::UInt(self.u64()?)),
            11 => *out = Some(MetaValue::Int(self.u64()? as i64)),
            12 => {
                let value = f64::from_le_bytes(self.u64()?.to_le_bytes());
                *out = Some(MetaValue::Float(value));
            }
            other => return Err(unsupported_value(other)),
        }
        Ok(())
    }

    fn skip_value_of(&mut self, kind: u32, depth: u8) -> Result<(), String> {
        match kind {
            0 | 1 | 7 => self.skip_bytes(1),
            2 | 3 => self.skip_bytes(2),
            4 | 6 => self.skip_bytes(4),
            5 => self.skip_bytes(4),
            8 => {
                let len = self.count()?;
                if len > MAX_STRING_LEN {
                    return Err(tr!(
                        "A GGUF text field is too long ({len} bytes)",
                        "Текстовое поле GGUF слишком длинное ({len} байт)"
                    ));
                }
                self.skip_bytes(len)
            }
            9 => {
                if depth >= MAX_ARRAY_DEPTH {
                    return Err(tr!(
                        "The GGUF metadata arrays are nested too deeply",
                        "Массивы метаданных GGUF вложены слишком глубоко"
                    ));
                }
                let element_kind = self.u32()?;
                let count = self.count()?;
                if count > MAX_ARRAY_LEN {
                    return Err(tr!(
                        "A GGUF metadata array is too long ({count} items)",
                        "Массив метаданных GGUF слишком длинный ({count} элементов)"
                    ));
                }
                for _ in 0..count {
                    self.skip_value_of(element_kind, depth + 1)?;
                }
                Ok(())
            }
            10 | 12 => self.skip_bytes(8),
            11 => self.skip_bytes(8),
            other => Err(unsupported_value(other)),
        }
    }
}

enum MetaValue {
    UInt(u64),
    Int(i64),
    Float(#[allow(dead_code)] f64),
    Bool(bool),
    Text(String),
}

impl MetaValue {
    fn as_str(&self) -> Option<&str> {
        match self {
            MetaValue::Text(text) => Some(text),
            _ => None,
        }
    }

    fn as_u32(&self) -> Option<u32> {
        match self {
            MetaValue::UInt(value) => u32::try_from(*value).ok(),
            MetaValue::Int(value) => u32::try_from(*value).ok(),
            _ => None,
        }
    }

    fn as_bool(&self) -> Option<bool> {
        match self {
            MetaValue::Bool(value) => Some(*value),
            MetaValue::UInt(value) => Some(*value != 0),
            _ => None,
        }
    }
}

fn quant_from_file_type(file_type: u32) -> Option<&'static str> {
    Some(match file_type {
        0 => "F32",
        1 => "F16",
        2 => "Q4_0",
        3 => "Q4_1",
        4 => "Q4_1",
        5 => "Q8_0",
        6 => "Q5_0",
        7 => "Q5_1",
        8 => "Q2_K",
        9 => "Q3_K_S",
        10 => "Q3_K_M",
        11 => "Q3_K_L",
        12 => "Q4_K_S",
        13 => "Q4_K_M",
        14 => "Q5_K_S",
        15 => "Q5_K_M",
        16 => "Q6_K",
        17 => "IQ2_XXS",
        18 => "IQ2_XS",
        19 => "IQ3_XXS",
        20 => "IQ1_S",
        21 => "IQ4_NL",
        22 => "IQ3_S",
        23 => "IQ3_M",
        24 => "IQ2_S",
        25 => "IQ2_M",
        26 => "IQ4_XS",
        27 => "IQ1_M",
        28 => "BF16",
        29 => "Q4_0_4_4",
        30 => "Q4_0_4_8",
        31 => "Q4_0_8_8",
        32 => "TQ1_0",
        33 => "TQ2_0",
        34 => "MXFP4",
        _ => return None,
    })
}

const QUANT_TOKENS: [&str; 28] = [
    "IQ3_XXS", "IQ2_XXS", "IQ4_XS", "IQ4_NL", "IQ3_XS", "IQ3_S", "IQ3_M", "IQ2_XS", "IQ2_S",
    "IQ2_M", "IQ1_S", "IQ1_M", "Q4_K_M", "Q4_K_S", "Q3_K_L", "Q3_K_M", "Q3_K_S", "Q5_K_M",
    "Q5_K_S", "Q6_K", "Q8_0", "Q5_0", "Q5_1", "Q4_0", "Q4_1", "BF16", "F16", "F32",
];

fn quant_from_file_name(path: &Path) -> Option<String> {
    let name = path.file_name()?.to_string_lossy().to_ascii_uppercase();
    QUANT_TOKENS
        .iter()
        .find(|token| name.contains(**token))
        .map(|token| (*token).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    enum TestValue {
        Text(&'static str),
        U32(u32),
        U64(u64),
        Bool(bool),
    }

    fn write_count(out: &mut Vec<u8>, version: u32, value: u64) {
        if version == 1 {
            out.extend_from_slice(&(value as u32).to_le_bytes());
        } else {
            out.extend_from_slice(&value.to_le_bytes());
        }
    }

    fn write_string(out: &mut Vec<u8>, version: u32, value: &str) {
        write_count(out, version, value.len() as u64);
        out.extend_from_slice(value.as_bytes());
    }

    fn kv(version: u32, key: &str, value: TestValue) -> Vec<u8> {
        let mut out = Vec::new();
        write_string(&mut out, version, key);
        match value {
            TestValue::Text(text) => {
                out.extend_from_slice(&8u32.to_le_bytes());
                write_string(&mut out, version, text);
            }
            TestValue::U32(number) => {
                out.extend_from_slice(&4u32.to_le_bytes());
                out.extend_from_slice(&number.to_le_bytes());
            }
            TestValue::U64(number) => {
                out.extend_from_slice(&10u32.to_le_bytes());
                out.extend_from_slice(&number.to_le_bytes());
            }
            TestValue::Bool(flag) => {
                out.extend_from_slice(&7u32.to_le_bytes());
                out.push(u8::from(flag));
            }
        }
        out
    }

    fn kv_string_array(version: u32, key: &str, items: &[&str]) -> Vec<u8> {
        let mut out = Vec::new();
        write_string(&mut out, version, key);
        out.extend_from_slice(&9u32.to_le_bytes());
        out.extend_from_slice(&8u32.to_le_bytes());
        write_count(&mut out, version, items.len() as u64);
        for item in items {
            write_string(&mut out, version, item);
        }
        out
    }

    fn build(version: u32, entries: Vec<Vec<u8>>) -> Vec<u8> {
        let mut out = b"GGUF".to_vec();
        out.extend_from_slice(&version.to_le_bytes());
        if version == 1 {
            out.extend_from_slice(&0u32.to_le_bytes());
            out.extend_from_slice(&(entries.len() as u32).to_le_bytes());
        } else {
            out.extend_from_slice(&0u64.to_le_bytes());
            out.extend_from_slice(&(entries.len() as u64).to_le_bytes());
        }
        for entry in entries {
            out.extend_from_slice(&entry);
        }
        out
    }

    fn parse(bytes: &[u8]) -> Result<GgufInfo, String> {
        parse_gguf(
            Cursor::new(bytes),
            bytes.len() as u64,
            Path::new("model-Q4_K_M.gguf"),
        )
    }

    #[test]
    fn reads_architecture_context_and_name_from_v3() {
        let bytes = build(
            3,
            vec![
                kv(3, "general.architecture", TestValue::Text("llama")),
                kv(3, "general.name", TestValue::Text("Tiny Llama")),
                kv(3, "llama.context_length", TestValue::U32(32_768)),
            ],
        );
        let info = parse(&bytes).unwrap();
        assert_eq!(info.version, 3);
        assert_eq!(info.architecture, "llama");
        assert_eq!(info.name, "Tiny Llama");
        assert_eq!(info.context_length, Some(32_768));
        assert_eq!(info.file_size, bytes.len() as u64);
    }

    #[test]
    fn reads_v1_counts_and_strings() {
        let bytes = build(
            1,
            vec![
                kv(1, "general.architecture", TestValue::Text("gemma3")),
                kv(1, "gemma3.context_length", TestValue::U32(131_072)),
            ],
        );
        let info = parse(&bytes).unwrap();
        assert_eq!(info.version, 1);
        assert_eq!(info.architecture, "gemma3");
        assert_eq!(info.context_length, Some(131_072));
    }

    #[test]
    fn rejects_bad_magic() {
        let mut bytes = build(3, Vec::new());
        bytes[0] = b'X';
        assert!(parse(&bytes).is_err());
    }

    #[test]
    fn rejects_truncated_header() {
        let bytes = b"GGUF\x03";
        assert!(parse(bytes).is_err());
    }

    #[test]
    fn detects_chat_template_presence() {
        let with_template = build(
            3,
            vec![kv(
                3,
                "tokenizer.chat_template",
                TestValue::Text("{{ messages }}"),
            )],
        );
        let info = parse(&with_template).unwrap();
        assert!(info.has_chat_template);
        assert_eq!(info.chat_template.as_deref(), Some("{{ messages }}"));

        let without_template = build(3, vec![]);
        let info = parse(&without_template).unwrap();
        assert!(!info.has_chat_template);
        assert!(info.chat_template.is_none());
    }

    #[test]
    fn reads_split_metadata() {
        let bytes = build(
            3,
            vec![
                kv(3, "split.count", TestValue::U32(3)),
                kv(3, "split.no", TestValue::U64(1)),
            ],
        );
        let info = parse(&bytes).unwrap();
        assert_eq!(info.split_count, Some(3));
        assert_eq!(info.split_index, Some(1));
    }

    #[test]
    fn falls_back_to_llama_context_key() {
        let bytes = build(
            3,
            vec![
                kv(3, "general.architecture", TestValue::Text("qwen2")),
                kv(3, "llama.context_length", TestValue::U32(8_192)),
            ],
        );
        let info = parse(&bytes).unwrap();
        assert_eq!(info.context_length, Some(8_192));
    }

    #[test]
    fn maps_file_type_to_quant() {
        let bytes = build(3, vec![kv(3, "general.file_type", TestValue::U32(13))]);
        let info = parse(&bytes).unwrap();
        assert_eq!(info.quant.as_deref(), Some("Q4_K_M"));
    }

    #[test]
    fn falls_back_to_quant_from_file_name() {
        let bytes = build(3, vec![]);
        let info = parse(&bytes).unwrap();
        assert_eq!(info.quant.as_deref(), Some("Q4_K_M"));
    }

    #[test]
    fn reads_vision_encoder_flag() {
        let bytes = build(
            3,
            vec![kv(3, "clip.has_vision_encoder", TestValue::Bool(true))],
        );
        let info = parse(&bytes).unwrap();
        assert!(info.has_vision_encoder);
    }

    #[test]
    fn skips_metadata_arrays_and_keeps_reading() {
        let bytes = build(
            3,
            vec![
                kv_string_array(3, "general.tags", &["chat", "vision"]),
                kv(3, "general.architecture", TestValue::Text("llama")),
            ],
        );
        let info = parse(&bytes).unwrap();
        assert_eq!(info.architecture, "llama");
    }

    #[test]
    fn rejects_oversized_key() {
        let mut out = Vec::new();
        write_count(&mut out, 3, MAX_KEY_LEN + 1);
        out.extend(std::iter::repeat_n(b'a', (MAX_KEY_LEN + 1) as usize));
        let mut bytes = b"GGUF".to_vec();
        bytes.extend_from_slice(&3u32.to_le_bytes());
        bytes.extend_from_slice(&0u64.to_le_bytes());
        bytes.extend_from_slice(&1u64.to_le_bytes());
        bytes.extend_from_slice(&out);
        assert!(parse(&bytes).is_err());
    }
}
