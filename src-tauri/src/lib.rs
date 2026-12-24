use notify::{Config, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};

struct AppState {
    watcher: Mutex<Option<RecommendedWatcher>>,
    last_written: Arc<Mutex<Option<(PathBuf, String)>>>,
}

#[derive(Clone, Serialize)]
struct FileChangedPayload {
    path: String,
    content: String,
}

#[tauri::command]
fn read_map_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("读取文件失败: {}", e))
}

#[tauri::command]
fn write_map_file(
    path: String,
    content: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
        }
    }
    {
        let mut last = state
            .last_written
            .lock()
            .map_err(|_| "内部状态锁定失败".to_string())?;
        *last = Some((target.clone(), content.clone()));
    }
    fs::write(&target, content).map_err(|e| format!("保存文件失败: {}", e))
}

#[tauri::command]
fn watch_map_file(
    app: AppHandle,
    path: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let target_path = PathBuf::from(&path);
    let parent_dir = target_path
        .parent()
        .ok_or_else(|| "无效的文件路径".to_string())?
        .to_path_buf();
    let target_file_name = target_path
        .file_name()
        .ok_or_else(|| "无效的文件名".to_string())?
        .to_os_string();

    let last_written = Arc::clone(&state.last_written);
    let target_clone = target_path.clone();
    let app_handle = app.clone();

    let mut watcher = RecommendedWatcher::new(
        move |res: Result<notify::Event, notify::Error>| {
            let Ok(event) = res else { return };
            let is_relevant_kind = matches!(
                event.kind,
                EventKind::Modify(_) | EventKind::Create(_) | EventKind::Any
            );
            if !is_relevant_kind {
                return;
            }
            let touches_target = event
                .paths
                .iter()
                .any(|p| p.file_name() == Some(target_file_name.as_os_str()));
            if !touches_target {
                return;
            }

            if let Ok(content) = fs::read_to_string(&target_clone) {
                if content.trim().is_empty() {
                    return;
                }
                if let Ok(mut last) = last_written.lock() {
                    if let Some((ref last_path, ref last_content)) = *last {
                        if last_path == &target_clone && last_content == &content {
                            return;
                        }
                    }
                    *last = Some((target_clone.clone(), content.clone()));
                }
                let _ = app_handle.emit(
                    "devmap-file-changed",
                    FileChangedPayload {
                        path: target_clone.to_string_lossy().to_string(),
                        content,
                    },
                );
            }
        },
        Config::default(),
    )
    .map_err(|e| format!("启动文件监听失败: {}", e))?;

    watcher
        .watch(&parent_dir, RecursiveMode::NonRecursive)
        .map_err(|e| format!("监听目录失败: {}", e))?;

    let mut guard = state
        .watcher
        .lock()
        .map_err(|_| "监听器状态锁定失败".to_string())?;
    *guard = Some(watcher);

    Ok(())
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
        }
    }
    fs::write(&target, content).map_err(|e| format!("导出文本文件失败: {}", e))
}

#[tauri::command]
fn write_binary_file(path: String, data: Vec<u8>) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if let Some(parent) = target.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {}", e))?;
        }
    }
    fs::write(&target, data).map_err(|e| format!("导出图片失败: {}", e))
}

#[tauri::command]
fn open_local_path(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("路径不存在: {}", path));
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&target)
            .spawn()
            .map_err(|e| format!("打开路径失败: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err(format!("路径不存在: {}", path));
    }
    #[cfg(target_os = "windows")]
    {
        if target.is_file() {
            std::process::Command::new("explorer")
                .arg(format!("/select,{}", target.to_string_lossy()))
                .spawn()
                .map_err(|e| format!("定位文件失败: {}", e))?;
        } else {
            std::process::Command::new("explorer")
                .arg(&target)
                .spawn()
                .map_err(|e| format!("打开文件夹失败: {}", e))?;
        }
    }
    Ok(())
}

#[tauri::command]
fn unwatch_map_file(state: State<'_, AppState>) -> Result<(), String> {
    let mut guard = state
        .watcher
        .lock()
        .map_err(|_| "监听器状态锁定失败".to_string())?;
    *guard = None;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            watcher: Mutex::new(None),
            last_written: Arc::new(Mutex::new(None)),
        })
        .invoke_handler(tauri::generate_handler![
            read_map_file,
            write_map_file,
            write_text_file,
            write_binary_file,
            open_local_path,
            reveal_in_explorer,
            watch_map_file,
            unwatch_map_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running DevMap");
}
