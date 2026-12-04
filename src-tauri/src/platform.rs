//! Small platform abstraction used by process management and archive unpacking.
//!
//! macOS/Linux and Windows differ in how they list a process command line, map a
//! listening port to a PID, terminate a process and unpack archives. Keeping
//! those differences here lets the rest of the backend stay platform-neutral.

use serde::Serialize;
use std::path::Path;
use std::process::Command;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    pub os: String,
    pub arch: String,
}

pub fn platform_info() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    }
}

/// Full command line for `pid`, or `None` when the process is gone.
pub fn process_command(pid: u32) -> Option<String> {
    let mut system = sysinfo::System::new();
    let target = sysinfo::Pid::from_u32(pid);
    system.refresh_processes_specifics(
        sysinfo::ProcessesToUpdate::Some(&[target]),
        true,
        sysinfo::ProcessRefreshKind::everything(),
    );
    let process = system.process(target)?;
    let command = process
        .cmd()
        .iter()
        .map(|part| part.to_string_lossy())
        .collect::<Vec<_>>()
        .join(" ");
    if command.trim().is_empty() {
        None
    } else {
        Some(command)
    }
}

#[cfg(test)]
pub fn process_exists(pid: u32) -> bool {
    let mut system = sysinfo::System::new();
    let target = sysinfo::Pid::from_u32(pid);
    system.refresh_processes(sysinfo::ProcessesToUpdate::Some(&[target]), true);
    system.process(target).is_some()
}

#[cfg(unix)]
pub fn kill_pid(pid: u32, force: bool) {
    let mut command = Command::new("kill");
    if force {
        command.arg("-9");
    }
    let _ = command.arg(pid.to_string()).output();
}

/// Stop Windows from opening a console window for a child process spawned by
/// the GUI app. Harmless no-op on other platforms.
#[cfg(windows)]
pub fn hide_console(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
pub fn hide_console(_command: &mut Command) {}

#[cfg(windows)]
pub fn kill_pid(pid: u32, _force: bool) {
    let mut command = Command::new("taskkill");
    command.args(["/PID", &pid.to_string(), "/F"]);
    hide_console(&mut command);
    let _ = command.output();
}

#[cfg(not(any(unix, windows)))]
pub fn kill_pid(_pid: u32, _force: bool) {}

#[cfg(unix)]
fn listener_pids(port: u16) -> Vec<u32> {
    let output = match Command::new("lsof")
        .args(["-t", &format!("-iTCP:{port}"), "-sTCP:LISTEN"])
        .output()
    {
        Ok(output) if output.status.success() => output,
        _ => return Vec::new(),
    };
    String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| line.trim().parse::<u32>().ok())
        .collect()
}

#[cfg(windows)]
fn listener_pids(port: u16) -> Vec<u32> {
    let mut command = Command::new("netstat");
    command.args(["-ano", "-p", "tcp"]);
    hide_console(&mut command);
    let output = match command.output() {
        Ok(output) => output,
        Err(_) => return Vec::new(),
    };
    let suffix = format!(":{port}");
    let mut pids = Vec::new();
    for line in String::from_utf8_lossy(&output.stdout).lines() {
        let columns: Vec<&str> = line.split_whitespace().collect();
        if columns.len() < 5 || !columns[0].eq_ignore_ascii_case("TCP") {
            continue;
        }
        if !columns[1].ends_with(&suffix) {
            continue;
        }
        if !columns[3].eq_ignore_ascii_case("LISTENING") {
            continue;
        }
        if let Ok(pid) = columns[4].parse::<u32>() {
            pids.push(pid);
        }
    }
    pids
}

#[cfg(not(any(unix, windows)))]
fn listener_pids(_port: u16) -> Vec<u32> {
    Vec::new()
}

/// Find the PID listening on `port` whose command line contains `marker`.
pub fn listener_pid(port: u16, marker: &str) -> Option<u32> {
    listener_pids(port).into_iter().find(|pid| {
        process_command(*pid)
            .map(|command| command.contains(marker))
            .unwrap_or(false)
    })
}

/// Unpack a platform llama.cpp release archive so the binary ends up in
/// `<runners>/<root>/`. Unix tarballs already have `root/` as their top-level
/// directory; Windows zips keep files at the archive root.
pub fn unpack_runner(archive: &Path, runners: &Path, root: &str) -> Result<(), String> {
    #[cfg(windows)]
    {
        unpack_archive(archive, &runners.join(root), "")
    }
    #[cfg(not(windows))]
    {
        unpack_archive(archive, runners, root)
    }
}

/// Make a freshly downloaded binary executable. No-op on Windows.
#[cfg(unix)]
pub fn make_executable(path: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let mut permissions = std::fs::metadata(path)
        .map_err(|error| error.to_string())?
        .permissions();
    permissions.set_mode(permissions.mode() | 0o755);
    std::fs::set_permissions(path, permissions).map_err(|error| error.to_string())
}

#[cfg(not(unix))]
pub fn make_executable(_path: &Path) -> Result<(), String> {
    Ok(())
}

/// Unpack `archive` into `dest`, keeping only entries under `root`.
///
/// `root` may be empty to extract everything. Archive paths are sanitised by
/// the underlying crates so they cannot escape `dest`.
pub fn unpack_archive(archive: &Path, dest: &Path, root: &str) -> Result<(), String> {
    std::fs::create_dir_all(dest).map_err(|error| error.to_string())?;
    unpack_archive_inner(archive, dest, root)
}

#[cfg(unix)]
fn unpack_archive_inner(archive: &Path, dest: &Path, root: &str) -> Result<(), String> {
    let file = std::fs::File::open(archive).map_err(|error| error.to_string())?;
    let decoder = flate2::read::GzDecoder::new(file);
    let mut tar = tar::Archive::new(decoder);
    let entries = tar.entries().map_err(|error| error.to_string())?;
    for entry in entries {
        let mut entry = entry.map_err(|error| error.to_string())?;
        let path = entry.path().map_err(|error| error.to_string())?.to_path_buf();
        if !root.is_empty() && !path.starts_with(root) {
            continue;
        }
        entry.unpack_in(dest).map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[cfg(windows)]
fn unpack_archive_inner(archive: &Path, dest: &Path, root: &str) -> Result<(), String> {
    let file = std::fs::File::open(archive).map_err(|error| error.to_string())?;
    let mut zip = zip::ZipArchive::new(file).map_err(|error| error.to_string())?;
    for index in 0..zip.len() {
        let mut item = zip.by_index(index).map_err(|error| error.to_string())?;
        let enclosed = match item.enclosed_name() {
            Some(path) => path.to_path_buf(),
            None => continue,
        };
        if !root.is_empty() && !enclosed.starts_with(root) {
            continue;
        }
        let target = dest.join(&enclosed);
        if item.is_dir() {
            std::fs::create_dir_all(&target).map_err(|error| error.to_string())?;
        } else {
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent).map_err(|error| error.to_string())?;
            }
            let mut output = std::fs::File::create(&target).map_err(|error| error.to_string())?;
            std::io::copy(&mut item, &mut output).map_err(|error| error.to_string())?;
        }
    }
    Ok(())
}

#[cfg(not(any(unix, windows)))]
fn unpack_archive_inner(_archive: &Path, _dest: &Path, _root: &str) -> Result<(), String> {
    Err("Archive unpacking is not supported on this platform".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_current_platform() {
        let info = platform_info();
        assert!(!info.os.is_empty());
        assert!(!info.arch.is_empty());
        assert_eq!(info.os, std::env::consts::OS);
    }

    #[test]
    fn current_process_has_a_command_line() {
        let current = std::process::id();
        assert!(process_exists(current));
        let command = process_command(current).unwrap_or_default();
        assert!(!command.is_empty());
    }

    #[test]
    fn missing_process_has_no_command_line() {
        assert!(!process_exists(u32::MAX));
        assert!(process_command(u32::MAX).is_none());
    }

    #[test]
    fn make_executable_accepts_a_file() {
        let path = std::env::temp_dir().join(format!(
            "vrm-platform-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|duration| duration.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::write(&path, b"test").unwrap();
        make_executable(&path).unwrap();
        let _ = std::fs::remove_file(&path);
    }
}
