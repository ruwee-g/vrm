//! Resumable Hugging Face downloads with integrity and disk-space checks.
//!
//! Every catalog file is downloaded into `<file>.part`, resumed with an HTTP
//! `Range` request when possible, verified against the pinned SHA-256, and only
//! then renamed to its final name. A single download may run at a time; the
//! frontend can cancel it and will keep the partial file for the next attempt.

use futures_util::StreamExt;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use sysinfo::Disks;
use tauri::{AppHandle, Emitter};

pub const MODEL_DOWNLOAD_PROGRESS_EVENT: &str = "model-download-progress";
const HEADROOM: u64 = 64 * 1024 * 1024;
const USER_AGENT: &str = "vrmapp-model-downloader";

static DOWNLOAD_ACTIVE: AtomicBool = AtomicBool::new(false);
static DOWNLOAD_CANCELLED: AtomicBool = AtomicBool::new(false);

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ModelDownloadProgress {
    pub family_id: String,
    pub file: String,
    pub label: String,
    pub loaded: u64,
    pub total: u64,
    pub percent: u32,
    pub done: bool,
    pub cancelled: bool,
    pub error: Option<String>,
}

pub fn download_active() -> bool {
    DOWNLOAD_ACTIVE.load(Ordering::SeqCst)
}

/// Reserve the single download slot. Returns an error when another download is
/// already running.
pub fn begin_download() -> Result<(), String> {
    if DOWNLOAD_ACTIVE
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err(tr!(
            "Another model download is already in progress",
            "Другая загрузка модели уже идёт"
        ));
    }
    DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);
    Ok(())
}

pub fn finish_download() {
    DOWNLOAD_ACTIVE.store(false, Ordering::SeqCst);
    DOWNLOAD_CANCELLED.store(false, Ordering::SeqCst);
}

pub fn request_cancel() -> Result<(), String> {
    if !download_active() {
        return Err(tr!(
            "No model download is running",
            "Загрузка модели не выполняется"
        ));
    }
    DOWNLOAD_CANCELLED.store(true, Ordering::SeqCst);
    Ok(())
}

fn cancelled() -> bool {
    DOWNLOAD_CANCELLED.load(Ordering::SeqCst)
}

fn emit_progress(
    app: &AppHandle,
    family_id: &str,
    file: &str,
    label: &str,
    loaded: u64,
    total: u64,
    done: bool,
    cancelled: bool,
    error: Option<String>,
) {
    let percent = if total == 0 {
        0
    } else {
        ((loaded.saturating_mul(100)) / total).min(100) as u32
    };
    let _ = app.emit_to(
        "settings",
        MODEL_DOWNLOAD_PROGRESS_EVENT,
        ModelDownloadProgress {
            family_id: family_id.to_string(),
            file: file.to_string(),
            label: label.to_string(),
            loaded,
            total,
            percent,
            done,
            cancelled,
            error,
        },
    );
}

fn sha256_file(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|error| error.to_string())?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 1024 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

/// Available bytes on the filesystem that will hold `dir`.
fn available_space_for(dir: &Path) -> Option<u64> {
    let canonical = fs::canonicalize(dir).ok()?;
    let mut best: Option<(usize, u64)> = None;
    let disks = Disks::new_with_refreshed_list();
    for disk in &disks {
        let mount = disk
            .mount_point()
            .canonicalize()
            .unwrap_or_else(|_| disk.mount_point().to_path_buf());
        if !canonical.starts_with(&mount) {
            continue;
        }
        let length = mount.components().count();
        if best.map(|(best_len, _)| length > best_len).unwrap_or(true) {
            best = Some((length, disk.available_space()));
        }
    }
    best.map(|(_, available)| available)
}

fn ensure_space(dir: &Path, required: u64) -> Result<(), String> {
    let Some(available) = available_space_for(dir) else {
        return Ok(());
    };
    if available < required.saturating_add(HEADROOM) {
        return Err(tr!(
            "Not enough disk space: {} GB required, {} GB available",
            "Недостаточно места на диске: нужно {} ГБ, доступно {} ГБ",
            required / 1_000_000_000,
            available / 1_000_000_000
        ));
    }
    Ok(())
}

/// Build the pinned Hugging Face download URL for a repository file.
pub fn hf_url(repo: &str, revision: &str, file: &str) -> String {
    format!("https://huggingface.co/{repo}/resolve/{revision}/{file}?download=true")
}

/// Download a file and forward progress to the settings window.
pub async fn download_file(
    app: &AppHandle,
    family_id: &str,
    file_name: &str,
    label: &str,
    url: &str,
    dir: &Path,
    expected_size: u64,
    sha256_hex: &str,
) -> Result<PathBuf, String> {
    let result = download_with_progress(
        url,
        dir,
        file_name,
        expected_size,
        sha256_hex,
        &cancelled,
        &mut |loaded, total, done, was_cancelled| {
            emit_progress(
                app,
                family_id,
                file_name,
                label,
                loaded,
                total,
                done,
                was_cancelled,
                None,
            );
        },
    )
    .await;
    if let Err(error) = &result {
        emit_progress(
            app,
            family_id,
            file_name,
            label,
            0,
            expected_size,
            true,
            false,
            Some(error.clone()),
        );
    }
    result
}

/// Core transfer used by commands and tests. `should_cancel` is polled between
/// chunks and `on_progress` receives `(loaded, total, done, cancelled)`.
pub async fn download_with_progress<F, C>(
    url: &str,
    dir: &Path,
    file_name: &str,
    expected_size: u64,
    sha256_hex: &str,
    should_cancel: &C,
    on_progress: &mut F,
) -> Result<PathBuf, String>
where
    F: FnMut(u64, u64, bool, bool) + Send,
    C: Fn() -> bool + Send + Sync + ?Sized,
{
    fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    let final_path = dir.join(file_name);
    let part_path = crate::catalog::part_path(&final_path);

    if final_path.is_file() {
        let size = fs::metadata(&final_path)
            .map(|meta| meta.len())
            .unwrap_or_default();
        if size == expected_size && sha256_file(&final_path)? == sha256_hex.trim() {
            on_progress(expected_size, expected_size, true, false);
            return Ok(final_path);
        }
        fs::remove_file(&final_path).map_err(|error| error.to_string())?;
    }

    let part_len = fs::metadata(&part_path)
        .map(|meta| meta.len())
        .unwrap_or(0);
    let mut existing = part_len.min(expected_size);
    if part_len > expected_size {
        let _ = fs::remove_file(&part_path);
        existing = 0;
    }
    ensure_space(dir, expected_size.saturating_sub(existing))?;

    let client = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .build()
        .map_err(|error| error.to_string())?;

    for _ in 0..2 {
        let mut request = client.get(url);
        if existing > 0 {
            request = request.header(reqwest::header::RANGE, format!("bytes={existing}-"));
        }
        let response = request.send().await.map_err(|error| error.to_string())?;

        if existing > 0 && response.status() == reqwest::StatusCode::RANGE_NOT_SATISFIABLE {
            // The partial file claims to be complete; drop it and start over.
            let _ = fs::remove_file(&part_path);
            existing = 0;
            continue;
        }

        let response = response.error_for_status().map_err(|error| {
            tr!(
                "Couldn't download {file_name}: {error}",
                "Не удалось скачать {file_name}: {error}"
            )
        })?;

        let resumes = existing > 0 && response.status() == reqwest::StatusCode::PARTIAL_CONTENT;
        let mut loaded = if resumes { existing } else { 0 };
        let mut hasher = Sha256::new();
        if resumes {
            let mut previous = File::open(&part_path).map_err(|error| error.to_string())?;
            let mut buffer = vec![0u8; 1024 * 1024];
            loop {
                let read = previous
                    .read(&mut buffer)
                    .map_err(|error| error.to_string())?;
                if read == 0 {
                    break;
                }
                hasher.update(&buffer[..read]);
            }
        } else {
            let _ = fs::remove_file(&part_path);
        }

        let mut file = OpenOptions::new()
            .create(true)
            .write(true)
            .append(resumes)
            .truncate(!resumes)
            .open(&part_path)
            .map_err(|error| error.to_string())?;

        if let Some(content_length) = response.content_length() {
            if content_length != expected_size.saturating_sub(loaded) {
                let _ = fs::remove_file(&part_path);
                return Err(tr!(
                    "HF returned {} bytes, expected {}",
                    "HF вернул размер {} байт, ожидалось {}",
                    content_length,
                    expected_size.saturating_sub(loaded)
                ));
            }
        }

        on_progress(loaded, expected_size, false, false);
        let mut last_percent = ((loaded.saturating_mul(100)) / expected_size.max(1)) as u32;
        let mut stream = response.bytes_stream();

        while let Some(chunk) = stream.next().await {
            if should_cancel() {
                let _ = file.flush();
                drop(file);
                on_progress(loaded, expected_size, true, true);
                return Err(tr!("Download cancelled", "Загрузка отменена"));
            }
            let chunk = chunk.map_err(|error| error.to_string())?;
            file.write_all(&chunk).map_err(|error| error.to_string())?;
            hasher.update(&chunk);
            loaded += chunk.len() as u64;
            if loaded > expected_size {
                let _ = fs::remove_file(&part_path);
                return Err(tr!(
                    "The downloaded file is larger than expected",
                    "Скачанный файл больше ожидаемого размера"
                ));
            }
            let percent =
                ((loaded.saturating_mul(100)) / expected_size.max(1)).min(100) as u32;
            if percent != last_percent {
                last_percent = percent;
                on_progress(loaded, expected_size, false, false);
            }
        }

        file.flush().map_err(|error| error.to_string())?;
        drop(file);

        if loaded != expected_size {
            return Err(tr!(
                "Wrong file size: {} bytes, expected {}",
                "Неверный размер файла: {} байт, ожидалось {}",
                loaded,
                expected_size
            ));
        }
        let digest = format!("{:x}", hasher.finalize());
        if digest != sha256_hex.trim().to_ascii_lowercase() {
            let _ = fs::remove_file(&part_path);
            return Err(tr!(
                "The downloaded file failed its SHA-256 check",
                "Скачанный файл не прошёл проверку SHA-256"
            ));
        }

        fs::rename(&part_path, &final_path).map_err(|error| error.to_string())?;
        on_progress(expected_size, expected_size, true, false);
        return Ok(final_path);
    }

    Err(tr!(
        "The server kept rejecting the resume range",
        "Сервер повторно отклонил диапазон докачки"
    ))
}

/// Remove every downloaded file for a catalog family.
#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write as IoWrite};
    use std::net::TcpListener;
    use std::sync::Arc;
    use std::time::{Duration, SystemTime, UNIX_EPOCH};

    const BODY: &[u8] = b"hello world";

    fn temp_dir(tag: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "vrm-download-{tag}-{}-{stamp}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn sha_of(bytes: &[u8]) -> String {
        let mut hasher = Sha256::new();
        hasher.update(bytes);
        format!("{:x}", hasher.finalize())
    }

    fn serve_once(
        response: Vec<u8>,
    ) -> (String, Arc<std::sync::Mutex<String>>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let captured = Arc::new(std::sync::Mutex::new(String::new()));
        let record = captured.clone();
        std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            stream
                .set_read_timeout(Some(Duration::from_secs(5)))
                .unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut request = String::new();
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap_or(0) == 0 {
                    break;
                }
                request.push_str(&line);
                if line == "\r\n" {
                    break;
                }
            }
            *record.lock().unwrap() = request;
            let _ = stream.write_all(&response);
            let _ = stream.flush();
        });
        (format!("http://{address}/file.gguf"), captured)
    }

    fn response(status: &str, headers: &[(&str, &str)], body: &[u8]) -> Vec<u8> {
        let mut raw = format!("HTTP/1.1 {status}\r\n");
        for (name, value) in headers {
            raw.push_str(&format!("{name}: {value}\r\n"));
        }
        raw.push_str(&format!("Content-Length: {}\r\n", body.len()));
        raw.push_str("Connection: close\r\n\r\n");
        let mut bytes = raw.into_bytes();
        bytes.extend_from_slice(body);
        bytes
    }

    #[test]
    fn builds_pinned_hf_url() {
        assert_eq!(
            hf_url("org/repo", "abc123", "model.gguf"),
            "https://huggingface.co/org/repo/resolve/abc123/model.gguf?download=true"
        );
    }

    #[test]
    fn hashes_a_file() {
        let dir = temp_dir("sha");
        let path = dir.join("file.bin");
        fs::write(&path, b"hello").unwrap();
        assert_eq!(
            sha256_file(&path).unwrap(),
            "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn reports_available_space_for_temp_dir() {
        let dir = temp_dir("space");
        assert!(available_space_for(&dir).is_some());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn download_slot_is_exclusive() {
        if !download_active() {
            begin_download().unwrap();
            assert!(begin_download().is_err());
            request_cancel().unwrap();
            finish_download();
            assert!(!download_active());
        }
    }

    #[test]
    fn downloads_a_file_and_verifies_sha() {
        let (url, _request) = serve_once(response(
            "200 OK",
            &[("Content-Type", "application/octet-stream")],
            BODY,
        ));
        let dir = temp_dir("full");
        let target = tauri::async_runtime::block_on(download_with_progress(
            &url,
            &dir,
            "file.gguf",
            BODY.len() as u64,
            &sha_of(BODY),
            &|| false,
            &mut |_, _, _, _| {},
        ))
        .unwrap();
        assert_eq!(fs::read(&target).unwrap(), BODY);
        assert!(!crate::catalog::part_path(&target).exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn resumes_a_partial_file_with_range() {
        let body_tail = b"world";
        let (url, request) = serve_once(response(
            "206 Partial Content",
            &[("Content-Range", "bytes 6-10/11")],
            body_tail,
        ));
        let dir = temp_dir("resume");
        let part = crate::catalog::part_path(&dir.join("file.gguf"));
        fs::write(&part, b"hello ").unwrap();

        let target = tauri::async_runtime::block_on(download_with_progress(
            &url,
            &dir,
            "file.gguf",
            BODY.len() as u64,
            &sha_of(BODY),
            &|| false,
            &mut |_, _, _, _| {},
        ))
        .unwrap();
        assert_eq!(fs::read(&target).unwrap(), BODY);
        let captured = request.lock().unwrap().to_ascii_lowercase();
        assert!(captured.contains("range: bytes=6-"), "request was {captured}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_a_sha_mismatch() {
        let (url, _request) = serve_once(response("200 OK", &[], BODY));
        let dir = temp_dir("mismatch");
        let result = tauri::async_runtime::block_on(download_with_progress(
            &url,
            &dir,
            "file.gguf",
            BODY.len() as u64,
            &"0".repeat(64),
            &|| false,
            &mut |_, _, _, _| {},
        ));
        assert!(result.is_err());
        assert!(!dir.join("file.gguf").exists());
        assert!(!crate::catalog::part_path(&dir.join("file.gguf")).exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cancellation_keeps_the_partial_file() {
        let (url, _request) = serve_once(response("200 OK", &[], BODY));
        let dir = temp_dir("cancel");
        let result = tauri::async_runtime::block_on(download_with_progress(
            &url,
            &dir,
            "file.gguf",
            BODY.len() as u64,
            &sha_of(BODY),
            &|| true,
            &mut |_, _, _, _| {},
        ));
        assert!(result.is_err());
        assert!(crate::catalog::part_path(&dir.join("file.gguf")).exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
