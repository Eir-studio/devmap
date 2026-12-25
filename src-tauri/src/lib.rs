use notify::{Config, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

const SHUTDOWN_RUNNING: u8 = 0;
const SHUTDOWN_WAITING_FRONTEND: u8 = 1;
const SHUTDOWN_PERSISTING: u8 = 2;
const SHUTDOWN_EXITING: u8 = 3;

struct AppState {
    watcher: Mutex<Option<RecommendedWatcher>>,
    last_written: Arc<Mutex<Option<(PathBuf, String)>>>,
    shutdown_state: Arc<AtomicU8>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PendingMapWrite {
    path: String,
    content: String,
}

#[derive(Clone, Serialize)]
struct FileChangedPayload {
    path: String,
    content: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BuildInfo {
    version: String,
    build_time: String,
    dist_hash: String,
    dist_entry: String,
    exe_path: String,
    profile: String,
}

#[tauri::command]
fn get_build_info() -> BuildInfo {
    let exe_path = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    BuildInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        build_time: env!("DEVMAP_BUILD_TIME").to_string(),
        dist_hash: env!("DEVMAP_DIST_HASH").to_string(),
        dist_entry: env!("DEVMAP_DIST_ENTRY").to_string(),
        exe_path,
        profile: if cfg!(debug_assertions) {
            "debug".to_string()
        } else {
            "release".to_string()
        },
    }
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
fn read_binary_file(path: String) -> Result<tauri::ipc::Response, String> {
    let bytes = fs::read(&path).map_err(|e| format!("读取二进制文件失败: {}", e))?;
    Ok(tauri::ipc::Response::new(bytes))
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

fn session_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("获取应用数据目录失败: {}", e))?;
    Ok(dir.join("session.json"))
}

#[tauri::command]
fn load_session_state(app: AppHandle) -> Result<Option<String>, String> {
    let path = session_file_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    let content =
        fs::read_to_string(&path).map_err(|e| format!("读取会话状态失败: {}", e))?;
    if content.trim().is_empty() {
        return Ok(None);
    }
    Ok(Some(content))
}

fn write_session_file(app: &AppHandle, content: &str) -> Result<(), String> {
    let path = session_file_path(app)?;
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("创建会话目录失败: {}", e))?;
        }
    }
    let tmp_path = path.with_extension("json.tmp");
    if fs::write(&tmp_path, content).is_ok() {
        if fs::rename(&tmp_path, &path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp_path);
    }
    fs::write(&path, content).map_err(|e| format!("保存会话状态失败: {}", e))
}

#[tauri::command]
fn save_session_state(app: AppHandle, content: String) -> Result<(), String> {
    write_session_file(&app, &content)
}

fn release_watcher(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut guard) = state.watcher.lock() {
            *guard = None;
        }
    }
}

fn hide_and_exit(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
    app.exit(0);
}

#[tauri::command]
fn flush_and_exit(
    app: AppHandle,
    state: State<'_, AppState>,
    dirty_maps: Vec<PendingMapWrite>,
    session_content: Option<String>,
) {
    state
        .shutdown_state
        .store(SHUTDOWN_PERSISTING, Ordering::SeqCst);
    release_watcher(&app);

    for item in dirty_maps {
        let target = PathBuf::from(&item.path);
        if let Some(parent) = target.parent() {
            if !parent.exists() {
                let _ = fs::create_dir_all(parent);
            }
        }
        if let Ok(mut last) = state.last_written.lock() {
            *last = Some((target.clone(), item.content.clone()));
        }
        let _ = fs::write(&target, item.content);
    }

    if let Some(content) = session_content {
        let _ = write_session_file(&app, &content);
    }

    state
        .shutdown_state
        .store(SHUTDOWN_EXITING, Ordering::SeqCst);
    hide_and_exit(&app);
}

fn templates_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("获取应用数据目录失败: {}", e))?;
    Ok(dir.join("node_templates.json"))
}

#[tauri::command]
fn load_node_templates(app: AppHandle) -> Result<Option<String>, String> {
    let path = templates_file_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    let content =
        fs::read_to_string(&path).map_err(|e| format!("读取常用节点库失败: {}", e))?;
    if content.trim().is_empty() {
        return Ok(None);
    }
    Ok(Some(content))
}

#[tauri::command]
fn save_node_templates(app: AppHandle, content: String) -> Result<(), String> {
    let path = templates_file_path(&app)?;
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("创建常用节点库目录失败: {}", e))?;
        }
    }
    let tmp_path = path.with_extension("json.tmp");
    if fs::write(&tmp_path, &content).is_ok() {
        if fs::rename(&tmp_path, &path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp_path);
    }
    fs::write(&path, content).map_err(|e| format!("保存常用节点库失败: {}", e))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState {
            watcher: Mutex::new(None),
            last_written: Arc::new(Mutex::new(None)),
            shutdown_state: Arc::new(AtomicU8::new(SHUTDOWN_RUNNING)),
        })
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let Some(state) = app.try_state::<AppState>() else {
                        return;
                    };
                    let shutdown_state = Arc::clone(&state.shutdown_state);
                    match shutdown_state.compare_exchange(
                        SHUTDOWN_RUNNING,
                        SHUTDOWN_WAITING_FRONTEND,
                        Ordering::SeqCst,
                        Ordering::SeqCst,
                    ) {
                        Ok(_) => {
                            release_watcher(app);
                            if window.emit("devmap-flush-before-close", ()).is_ok() {
                                api.prevent_close();
                                let app_for_watchdog = app.clone();
                                std::thread::spawn(move || {
                                    std::thread::sleep(Duration::from_millis(1200));
                                    if shutdown_state
                                        .compare_exchange(
                                            SHUTDOWN_WAITING_FRONTEND,
                                            SHUTDOWN_EXITING,
                                            Ordering::SeqCst,
                                            Ordering::SeqCst,
                                        )
                                        .is_ok()
                                    {
                                        hide_and_exit(&app_for_watchdog);
                                    }
                                });
                            } else {
                                shutdown_state.store(SHUTDOWN_EXITING, Ordering::SeqCst);
                                hide_and_exit(app);
                            }
                        }
                        Err(SHUTDOWN_WAITING_FRONTEND) => {
                            shutdown_state.store(SHUTDOWN_EXITING, Ordering::SeqCst);
                            hide_and_exit(app);
                        }
                        Err(SHUTDOWN_PERSISTING) => {
                            api.prevent_close();
                        }
                        Err(_) => {}
                    }
                }
                WindowEvent::Destroyed => {
                    release_watcher(app);
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            read_map_file,
            write_map_file,
            write_text_file,
            write_binary_file,
            read_binary_file,
            open_local_path,
            reveal_in_explorer,
            watch_map_file,
            unwatch_map_file,
            load_session_state,
            save_session_state,
            flush_and_exit,
            load_node_templates,
            save_node_templates,
            get_build_info
        ])
        .run(tauri::generate_context!())
        .expect("error while running DevMap");
}
