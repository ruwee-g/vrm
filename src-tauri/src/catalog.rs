//! Embedded recommended-model catalog and installed-state inspection.
//!
//! The catalog JSON is compiled into the binary so the frontend and backend
//! always agree on the tested model list. Downloads live under
//! `<app data>/models/<family>/<file>`.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

const EMBEDDED_CATALOG: &str = include_str!("../resources/model-catalog.json");

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ModelCatalog {
    pub version: u32,
    pub runner_build: u64,
    pub families: Vec<CatalogFamily>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CatalogSamplingDefaults {
    pub temperature: f32,
    pub top_p: f32,
    pub top_k: u32,
    pub min_p: f32,
    pub repeat_penalty: f32,
    #[serde(default = "default_sampling_repeat_last_n")]
    pub repeat_last_n: i32,
    #[serde(default)]
    pub presence_penalty: f32,
    #[serde(default)]
    pub frequency_penalty: f32,
    #[serde(default)]
    pub max_tokens: u32,
    #[serde(default = "default_sampling_seed")]
    pub seed: i64,
}

fn default_sampling_repeat_last_n() -> i32 { 64 }
fn default_sampling_seed() -> i64 { -1 }

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CatalogFamily {
    pub id: String,
    pub name: String,
    pub params: String,
    pub repo: String,
    pub revision: String,
    pub description: String,
    pub min_ram_gb: u32,
    pub vision: bool,
    pub multilingual: bool,
    #[serde(default)]
    pub uncensored: bool,
    #[serde(default)]
    pub context_length: Option<u32>,
    #[serde(default)]
    pub recommended_sampling: Option<CatalogSamplingDefaults>,
    pub files: Vec<CatalogFile>,
    #[serde(default)]
    pub mmproj: Option<CatalogMmproj>,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CatalogFile {
    pub id: String,
    pub quant: String,
    pub file: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct CatalogMmproj {
    pub file: String,
    pub size: u64,
    pub sha256: String,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedModels {
    pub version: u32,
    pub runner_build: u64,
    pub families: Vec<RecommendedFamily>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedSamplingDefaults {
    pub temperature: f32,
    pub top_p: f32,
    pub top_k: u32,
    pub min_p: f32,
    pub repeat_penalty: f32,
    pub repeat_last_n: i32,
    pub presence_penalty: f32,
    pub frequency_penalty: f32,
    pub max_tokens: u32,
    pub seed: i64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedFamily {
    pub id: String,
    pub name: String,
    pub params: String,
    pub repo: String,
    pub revision: String,
    pub description: String,
    pub min_ram_gb: u32,
    pub vision: bool,
    pub multilingual: bool,
    pub uncensored: bool,
    pub context_length: Option<u32>,
    pub recommended_sampling: Option<RecommendedSamplingDefaults>,
    pub files: Vec<RecommendedQuant>,
    pub mmproj: Option<RecommendedMmproj>,
    pub installed: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedQuant {
    pub id: String,
    pub quant: String,
    pub file: String,
    pub size: u64,
    pub sha256: String,
    pub path: String,
    pub installed: bool,
    pub valid: bool,
    pub installed_size: u64,
    pub partial: bool,
    pub partial_size: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RecommendedMmproj {
    pub file: String,
    pub size: u64,
    pub sha256: String,
    pub path: String,
    pub installed: bool,
    pub valid: bool,
    pub installed_size: u64,
    pub partial: bool,
    pub partial_size: u64,
}

static CATALOG: OnceLock<Result<ModelCatalog, String>> = OnceLock::new();

/// Parse and validate a catalog document.
pub fn parse_catalog(raw: &str) -> Result<ModelCatalog, String> {
    let catalog: ModelCatalog = serde_json::from_str(raw).map_err(|error| {
        tr!(
            "The model catalog is invalid: {error}",
            "Каталог моделей некорректен: {error}"
        )
    })?;
    validate_catalog(&catalog)?;
    Ok(catalog)
}

/// The catalog compiled into this build.
pub fn raw_catalog() -> Result<&'static ModelCatalog, String> {
    match CATALOG.get_or_init(|| parse_catalog(EMBEDDED_CATALOG)) {
        Ok(catalog) => Ok(catalog),
        Err(error) => Err(error.clone()),
    }
}

pub fn family_by_id(id: &str) -> Option<&'static CatalogFamily> {
    raw_catalog()
        .ok()?
        .families
        .iter()
        .find(|family| family.id == id)
}

pub fn find_quant(
    family_id: &str,
    quant_id: &str,
) -> Option<(&'static CatalogFamily, &'static CatalogFile)> {
    let family = family_by_id(family_id)?;
    let file = family.files.iter().find(|file| file.id == quant_id)?;
    Some((family, file))
}

/// `<app data>/models`
pub fn models_root(data_dir: &Path) -> PathBuf {
    data_dir.join("models")
}

pub fn family_dir(root: &Path, family_id: &str) -> PathBuf {
    root.join(family_id)
}

pub fn model_file_path(root: &Path, family_id: &str, file_name: &str) -> PathBuf {
    family_dir(root, family_id).join(file_name)
}

/// Build the frontend view, including installed/missing state.
pub fn recommended_models(root: &Path) -> Result<RecommendedModels, String> {
    let catalog = raw_catalog()?;
    Ok(build_view(catalog, root))
}

pub(crate) fn build_view(catalog: &ModelCatalog, root: &Path) -> RecommendedModels {
    let families = catalog
        .families
        .iter()
        .map(|family| {
            let files: Vec<RecommendedQuant> = family
                .files
                .iter()
                .map(|file| {
                    let path = model_file_path(root, &family.id, &file.file);
                    let state = inspect_file(&path, file.size);
                    RecommendedQuant {
                        id: file.id.clone(),
                        quant: file.quant.clone(),
                        file: file.file.clone(),
                        size: file.size,
                        sha256: file.sha256.clone(),
                        path: path.to_string_lossy().to_string(),
                        installed: state.installed,
                        valid: state.valid,
                        installed_size: state.installed_size,
                        partial: state.partial,
                        partial_size: state.partial_size,
                    }
                })
                .collect();
            let installed = files.iter().any(|file| file.installed);
            let mmproj = family.mmproj.as_ref().map(|mmproj| {
                let path = model_file_path(root, &family.id, &mmproj.file);
                let state = inspect_file(&path, mmproj.size);
                RecommendedMmproj {
                    file: mmproj.file.clone(),
                    size: mmproj.size,
                    sha256: mmproj.sha256.clone(),
                    path: path.to_string_lossy().to_string(),
                    installed: state.installed,
                    valid: state.valid,
                    installed_size: state.installed_size,
                    partial: state.partial,
                    partial_size: state.partial_size,
                }
            });

            RecommendedFamily {
                id: family.id.clone(),
                name: family.name.clone(),
                params: family.params.clone(),
                repo: family.repo.clone(),
                revision: family.revision.clone(),
                description: family.description.clone(),
                min_ram_gb: family.min_ram_gb,
                vision: family.vision,
                multilingual: family.multilingual,
                uncensored: family.uncensored,
                context_length: family.context_length,
                recommended_sampling: family.recommended_sampling.as_ref().map(|s| RecommendedSamplingDefaults {
                    temperature: s.temperature,
                    top_p: s.top_p,
                    top_k: s.top_k,
                    min_p: s.min_p,
                    repeat_penalty: s.repeat_penalty,
                    repeat_last_n: s.repeat_last_n,
                    presence_penalty: s.presence_penalty,
                    frequency_penalty: s.frequency_penalty,
                    max_tokens: s.max_tokens,
                    seed: s.seed,
                }),
                files,
                mmproj,
                installed,
            }
        })
        .collect();

    RecommendedModels {
        version: catalog.version,
        runner_build: catalog.runner_build,
        families,
    }
}

#[derive(Default)]
struct FileState {
    installed: bool,
    valid: bool,
    installed_size: u64,
    partial: bool,
    partial_size: u64,
}

fn inspect_file(path: &Path, expected_size: u64) -> FileState {
    let mut state = FileState::default();
    if let Ok(meta) = fs::metadata(path) {
        if meta.is_file() {
            state.installed = true;
            state.installed_size = meta.len();
            state.valid = meta.len() == expected_size;
        }
    }
    let part = part_path(path);
    if let Ok(meta) = fs::metadata(&part) {
        if meta.is_file() {
            state.partial = true;
            state.partial_size = meta.len();
        }
    }
    state
}

pub(crate) fn part_path(path: &Path) -> PathBuf {
    PathBuf::from(format!("{}.part", path.to_string_lossy()))
}

fn validate_catalog(catalog: &ModelCatalog) -> Result<(), String> {
    if catalog.version == 0 {
        return Err(tr!(
            "The model catalog version is missing",
            "Не указана версия каталога моделей"
        ));
    }
    if catalog.runner_build == 0 {
        return Err(tr!(
            "The model catalog has no runner build",
            "В каталоге моделей не указана сборка раннера"
        ));
    }
    if catalog.families.is_empty() {
        return Err(tr!(
            "The model catalog is empty",
            "Каталог моделей пуст"
        ));
    }

    let mut family_ids = std::collections::HashSet::new();
    for family in &catalog.families {
        validate_component(&family.id, "family id")?;
        if !family_ids.insert(family.id.as_str()) {
            return Err(tr!(
                "Duplicate model family id: {}",
                "Повторяющийся id семейства моделей: {}",
                family.id
            ));
        }
        if family.name.trim().is_empty() || family.repo.trim().is_empty() {
            return Err(tr!(
                "Model family {} is missing a name or repository",
                "У семейства {} нет имени или репозитория",
                family.id
            ));
        }
        if !is_commit_sha(&family.revision) {
            return Err(tr!(
                "Model family {} is not pinned to a commit",
                "Семейство {} не привязано к коммиту",
                family.id
            ));
        }
        if family.min_ram_gb == 0 {
            return Err(tr!(
                "Model family {} has no RAM hint",
                "У семейства {} не указана подсказка по RAM",
                family.id
            ));
        }
        if family.context_length == Some(0) {
            return Err(tr!(
                "Model family {} has an invalid context length",
                "У семейства {} некорректная длина контекста",
                family.id
            ));
        }
        if let Some(sampling) = &family.recommended_sampling {
            let valid = (0.0..=2.0).contains(&sampling.temperature)
                && (0.0..=1.0).contains(&sampling.top_p)
                && sampling.top_k <= 256
                && (0.0..=1.0).contains(&sampling.min_p)
                && (0.0..=2.0).contains(&sampling.repeat_penalty)
                && (0..=4096).contains(&sampling.repeat_last_n)
                && (-2.0..=2.0).contains(&sampling.presence_penalty)
                && (-2.0..=2.0).contains(&sampling.frequency_penalty)
                && sampling.max_tokens <= 32768
                && sampling.seed >= -1;
            if !valid {
                return Err(tr!(
                    "Model family {} has invalid recommended sampling defaults",
                    "У семейства {} некорректные рекомендуемые параметры генерации",
                    family.id
                ));
            }
        }
        if family.files.is_empty() {
            return Err(tr!(
                "Model family {} has no files",
                "У семейства {} нет файлов",
                family.id
            ));
        }
        if family.vision && family.mmproj.is_none() {
            return Err(tr!(
                "Model family {} supports vision but has no mmproj",
                "Семейство {} поддерживает зрение, но не имеет mmproj",
                family.id
            ));
        }

        let mut file_ids = std::collections::HashSet::new();
        let mut quants = std::collections::HashSet::new();
        for file in &family.files {
            validate_component(&file.id, "file id")?;
            validate_component(&file.file, "file name")?;
            if !file_ids.insert(file.id.as_str()) {
                return Err(tr!(
                    "Duplicate file id in {}: {}",
                    "Повторяющийся id файла в {}: {}",
                    family.id,
                    file.id
                ));
            }
            if file.quant.trim().is_empty() || !quants.insert(file.quant.as_str()) {
                return Err(tr!(
                    "Duplicate quant in {}: {}",
                    "Повторяющийся квант в {}: {}",
                    family.id,
                    file.quant
                ));
            }
            validate_sha(&file.sha256, &family.id, &file.file)?;
            if file.size == 0 {
                return Err(tr!(
                    "File {} in {} has no size",
                    "У файла {} в {} не указан размер",
                    file.file,
                    family.id
                ));
            }
        }

        if let Some(mmproj) = &family.mmproj {
            validate_component(&mmproj.file, "mmproj file name")?;
            validate_sha(&mmproj.sha256, &family.id, &mmproj.file)?;
            if mmproj.size == 0 {
                return Err(tr!(
                    "mmproj {} in {} has no size",
                    "У mmproj {} в {} не указан размер",
                    mmproj.file,
                    family.id
                ));
            }
        }
    }
    Ok(())
}

fn validate_component(value: &str, label: &str) -> Result<(), String> {
    let valid = !value.is_empty()
        && value != "."
        && value != ".."
        && !value.contains("..")
        && value
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || matches!(character, '-' | '_' | '.'));
    if valid {
        Ok(())
    } else {
        Err(tr!(
            "Unsafe {label} in the model catalog: {value}",
            "Небезопасное поле {label} в каталоге моделей: {value}"
        ))
    }
}

fn validate_sha(sha: &str, family_id: &str, file: &str) -> Result<(), String> {
    if sha.len() == 64 && sha.chars().all(|character| character.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err(tr!(
            "Invalid SHA-256 for {family_id}/{file}",
            "Некорректный SHA-256 для {family_id}/{file}"
        ))
    }
}

fn is_commit_sha(revision: &str) -> bool {
    revision.len() == 40 && revision.chars().all(|character| character.is_ascii_hexdigit())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    const SHA: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const COMMIT: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

    fn temp_root(tag: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let root = std::env::temp_dir().join(format!(
            "vrm-catalog-{tag}-{}-{stamp}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        root
    }

    fn family_json(id: &str, file_id: &str, quant: &str, file: &str) -> String {
        format!(
            r#"{{"id":"{id}","name":"Test","params":"1B","repo":"org/repo","revision":"{COMMIT}","description":"","minRamGb":4,"vision":false,"multilingual":false,"contextLength":4096,"files":[{{"id":"{file_id}","quant":"{quant}","file":"{file}","size":10,"sha256":"{SHA}"}}]}}"#
        )
    }

    fn catalog_json(families: &[String]) -> String {
        format!(
            r#"{{"version":1,"runnerBuild":12774,"families":[{}]}}"#,
            families.join(",")
        )
    }

    fn small_catalog(file_size: u64) -> ModelCatalog {
        ModelCatalog {
            version: 1,
            runner_build: 12_774,
            families: vec![CatalogFamily {
                id: "test-family".to_string(),
                name: "Test".to_string(),
                params: "1B".to_string(),
                repo: "org/repo".to_string(),
                revision: COMMIT.to_string(),
                description: String::new(),
                min_ram_gb: 4,
                vision: false,
                multilingual: false,
                uncensored: false,
                context_length: Some(4_096),
                recommended_sampling: Some(CatalogSamplingDefaults {
                    temperature: 0.7,
                    top_p: 0.9,
                    top_k: 40,
                    min_p: 0.05,
                    repeat_penalty: 1.1,
                    repeat_last_n: 64,
                    presence_penalty: 0.0,
                    frequency_penalty: 0.0,
                    max_tokens: 0,
                    seed: -1,
                }),
                files: vec![CatalogFile {
                    id: "q4".to_string(),
                    quant: "Q4_0".to_string(),
                    file: "test.gguf".to_string(),
                    size: file_size,
                    sha256: SHA.to_string(),
                }],
                mmproj: None,
            }],
        }
    }

    #[test]
    fn embedded_catalog_is_valid() {
        let catalog = raw_catalog().unwrap();
        assert_eq!(catalog.version, 1);
        assert!(catalog.families.iter().any(|family| family.id == "qwen3-4b"));
    }

    #[test]
    fn rejects_duplicate_family_ids() {
        let json = catalog_json(&[
            family_json("same", "q4", "Q4_0", "a.gguf"),
            family_json("same", "q8", "Q8_0", "b.gguf"),
        ]);
        assert!(parse_catalog(&json).is_err());
    }

    #[test]
    fn rejects_duplicate_quant_in_family() {
        let family = format!(
            r#"{{"id":"family","name":"Test","params":"1B","repo":"org/repo","revision":"{COMMIT}","description":"","minRamGb":4,"vision":false,"multilingual":false,"contextLength":4096,"files":[{{"id":"a","quant":"Q4_0","file":"a.gguf","size":10,"sha256":"{SHA}"}},{{"id":"b","quant":"Q4_0","file":"b.gguf","size":10,"sha256":"{SHA}"}}]}}"#
        );
        assert!(parse_catalog(&catalog_json(&[family])).is_err());
    }

    #[test]
    fn rejects_vision_family_without_mmproj() {
        let family = format!(
            r#"{{"id":"family","name":"Test","params":"1B","repo":"org/repo","revision":"{COMMIT}","description":"","minRamGb":4,"vision":true,"multilingual":false,"contextLength":4096,"files":[{{"id":"a","quant":"Q4_0","file":"a.gguf","size":10,"sha256":"{SHA}"}}]}}"#
        );
        assert!(parse_catalog(&catalog_json(&[family])).is_err());
    }

    #[test]
    fn rejects_invalid_sha() {
        let family = format!(
            r#"{{"id":"family","name":"Test","params":"1B","repo":"org/repo","revision":"{COMMIT}","description":"","minRamGb":4,"vision":false,"multilingual":false,"contextLength":4096,"files":[{{"id":"a","quant":"Q4_0","file":"a.gguf","size":10,"sha256":"abc"}}]}}"#
        );
        assert!(parse_catalog(&catalog_json(&[family])).is_err());
    }

    #[test]
    fn rejects_unsafe_file_name() {
        let family = family_json("family", "a", "Q4_0", "../evil.gguf");
        assert!(parse_catalog(&catalog_json(&[family])).is_err());
    }

    #[test]
    fn rejects_unpinned_revision() {
        let family = family_json("family", "a", "Q4_0", "a.gguf").replace(COMMIT, "main");
        assert!(parse_catalog(&catalog_json(&[family])).is_err());
    }

    #[test]
    fn detects_installed_and_partial_files() {
        let root = temp_root("installed");
        let catalog = small_catalog(10);
        let family_dir = family_dir(&root, "test-family");
        fs::create_dir_all(&family_dir).unwrap();

        let view = build_view(&catalog, &root);
        assert!(!view.families[0].files[0].installed);
        assert!(!view.families[0].files[0].valid);

        fs::write(family_dir.join("test.gguf"), vec![0u8; 10]).unwrap();
        let view = build_view(&catalog, &root);
        assert!(view.families[0].files[0].installed);
        assert!(view.families[0].files[0].valid);
        assert_eq!(view.families[0].files[0].installed_size, 10);
        assert!(view.families[0].installed);

        fs::write(family_dir.join("test.gguf"), vec![0u8; 5]).unwrap();
        let view = build_view(&catalog, &root);
        assert!(view.families[0].files[0].installed);
        assert!(!view.families[0].files[0].valid);

        fs::write(family_dir.join("test.gguf.part"), vec![0u8; 3]).unwrap();
        let view = build_view(&catalog, &root);
        assert!(view.families[0].files[0].partial);
        assert_eq!(view.families[0].files[0].partial_size, 3);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn finds_quant_by_id() {
        let (family, file) = find_quant("qwen3-4b", "q4_k_m").unwrap();
        assert_eq!(family.id, "qwen3-4b");
        assert_eq!(file.quant, "Q4_K_M");
        assert!(find_quant("qwen3-4b", "missing").is_none());
    }
}
