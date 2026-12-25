use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const FNV_OFFSET_BASIS: u64 = 0xcbf29ce484222325;
const FNV_PRIME: u64 = 0x100000001b3;

fn fnv1a_update(mut hash: u64, bytes: &[u8]) -> u64 {
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(FNV_PRIME);
    }
    hash
}

fn collect_paths(dir: &Path, out: &mut Vec<PathBuf>) {
    if !dir.exists() {
        return;
    }
    out.push(dir.to_path_buf());
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut children: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    children.sort();
    for path in children {
        if path.is_dir() {
            collect_paths(&path, out);
        } else {
            out.push(path);
        }
    }
}

fn emit_rerun_for_tree(root: &Path) {
    if !root.exists() {
        return;
    }
    let mut paths = Vec::new();
    collect_paths(root, &mut paths);
    paths.sort();
    for p in paths {
        println!("cargo:rerun-if-changed={}", p.display());
    }
}

fn compute_dist_hash(dist_dir: &Path) -> String {
    if !dist_dir.exists() {
        return "dev-no-dist".to_string();
    }
    let mut all_paths = Vec::new();
    collect_paths(dist_dir, &mut all_paths);
    let mut files: Vec<(String, PathBuf)> = all_paths
        .into_iter()
        .filter(|p| p.is_file())
        .filter_map(|p| {
            let rel = p.strip_prefix(dist_dir).ok()?;
            let rel_str = rel
                .components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/");
            Some((rel_str, p))
        })
        .collect();
    if files.is_empty() {
        return "dev-no-dist".to_string();
    }
    files.sort_by(|a, b| a.0.cmp(&b.0));

    let mut hash = FNV_OFFSET_BASIS;
    for (rel, path) in files {
        hash = fnv1a_update(hash, rel.as_bytes());
        hash = fnv1a_update(hash, &[0u8]);
        if let Ok(bytes) = fs::read(&path) {
            hash = fnv1a_update(hash, &bytes);
        }
    }
    let hex = format!("{:016x}", hash);
    hex[..12].to_string()
}

fn extract_dist_entry(dist_dir: &Path) -> String {
    let index_path = dist_dir.join("index.html");
    let Ok(html) = fs::read_to_string(index_path) else {
        return "dev".to_string();
    };
    let mut search = html.as_str();
    while let Some(pos) = search.find("assets/") {
        let after = &search[pos + "assets/".len()..];
        let end = after
            .find(|c: char| !c.is_ascii_alphanumeric() && c != '-' && c != '_' && c != '.')
            .unwrap_or(after.len());
        let candidate = &after[..end];
        if candidate.ends_with(".js") {
            return candidate.to_string();
        }
        search = &after[end..];
    }
    "dev".to_string()
}

// Howard Hinnant's civil-from-days algorithm: converts days since 1970-01-01 to (Y, M, D)
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    (y, m as u32, d as u32)
}

fn format_utc_now() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let days = secs.div_euclid(86_400);
    let sod = secs.rem_euclid(86_400);
    let hour = sod / 3_600;
    let min = (sod % 3_600) / 60;
    let sec = sod % 60;
    let (year, month, day) = civil_from_days(days);
    format!(
        "{:04}-{:02}-{:02} {:02}:{:02}:{:02} UTC",
        year, month, day, hour, min, sec
    )
}

fn main() {
    let dist_dir = Path::new("../dist");
    let icons_dir = Path::new("icons");

    emit_rerun_for_tree(dist_dir);
    emit_rerun_for_tree(icons_dir);
    println!("cargo:rerun-if-env-changed=DEVMAP_BUILD_TIME");

    let dist_hash = compute_dist_hash(dist_dir);
    let dist_entry = extract_dist_entry(dist_dir);
    let build_time = std::env::var("DEVMAP_BUILD_TIME")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(format_utc_now);

    println!("cargo:rustc-env=DEVMAP_DIST_HASH={}", dist_hash);
    println!("cargo:rustc-env=DEVMAP_DIST_ENTRY={}", dist_entry);
    println!("cargo:rustc-env=DEVMAP_BUILD_TIME={}", build_time);

    tauri_build::build()
}
