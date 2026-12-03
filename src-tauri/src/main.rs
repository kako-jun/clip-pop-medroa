#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    collections::HashMap,
    env, fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
    time::Duration,
};

use arboard::Clipboard;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindowBuilder,
};
use thiserror::Error;

#[derive(Debug, Error)]
enum AppError {
    #[error("unable to determine config directory")]
    MissingConfigDir,
    #[error("{0}")]
    Other(String),
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Theme {
    #[default]
    Dark,
    Light,
    Custom,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Corner {
    #[default]
    BottomRight,
    BottomLeft,
    TopRight,
    TopLeft,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct CustomImages {
    copy: Option<String>,
    clear: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
struct AppConfig {
    theme: Theme,
    display_time: u64,
    corner: Corner,
    custom_images: CustomImages,
    /// 気づかせ方1: 隅のトースト
    toast: bool,
    /// 気づかせ方2: 右辺の帯フラッシュ
    edge_band: bool,
    /// 気づかせ方3: 全画面フラッシュ
    screen_flash: bool,
    /// クリップボードに入ったとき（赤）に通知するか
    notify_on_copy: bool,
    /// クリップボードが空になったとき（青）に通知するか
    notify_on_clear: bool,
    /// トーストにクリップボードの文字列を出すか
    show_preview: bool,
    /// プレビューに出す先頭の文字数
    preview_chars: u32,
    /// 帯の幅（論理 px）
    edge_band_width: u32,
    /// 帯の不透明度
    edge_band_opacity: f32,
    /// 全画面フラッシュの不透明度
    screen_flash_opacity: f32,
    /// 帯・全画面フラッシュの長さ（ミリ秒）
    flash_ms: u32,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            theme: Theme::Dark,
            display_time: 3,
            corner: Corner::BottomRight,
            custom_images: CustomImages::default(),
            toast: true,
            edge_band: true,
            screen_flash: false,
            notify_on_copy: true,
            notify_on_clear: true,
            show_preview: false,
            preview_chars: 40,
            edge_band_width: 48,
            edge_band_opacity: 0.35,
            screen_flash_opacity: 0.25,
            flash_ms: 400,
        }
    }
}

/// 実行中の設定（保存すると即座に差し替わる）
#[derive(Default)]
struct ConfigState(Mutex<AppConfig>);

/// フラッシュ窓の世代番号（連続発火時に古い非表示処理を無効化する）
#[derive(Default)]
struct FlashGeneration {
    band: AtomicU64,
    screen: AtomicU64,
    /// 「表示＋世代更新」と「世代確認＋非表示」を直列化する（非表示が新しいフラッシュを消さないように）
    lock: Mutex<()>,
}

#[derive(Default)]
struct ClipboardState(Mutex<Option<String>>);

#[derive(Debug, Serialize)]
struct ClipboardPayload {
    kind: ClipboardEvent,
    text: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "lowercase")]
enum ClipboardEvent {
    Copy,
    Clear,
    None,
}

fn config_dir() -> Result<PathBuf, AppError> {
    if let Ok(override_dir) = env::var("CLIP_POP_MEDROA_CONFIG_DIR") {
        return Ok(PathBuf::from(override_dir));
    }

    let mut base = dirs_next::config_dir().ok_or(AppError::MissingConfigDir)?;
    base.push("ClipPopMedroa");
    Ok(base)
}

fn config_path() -> Result<PathBuf, AppError> {
    let mut path = config_dir()?;
    path.push("config.yaml");
    Ok(path)
}

fn read_config() -> Result<AppConfig, AppError> {
    let path = config_path()?;
    if !path.exists() {
        let default = AppConfig::default();
        write_config(&default)?;
        return Ok(default);
    }
    let contents = fs::read_to_string(&path).map_err(|e| AppError::Other(e.to_string()))?;
    let cfg: AppConfig = serde_yml::from_str(&contents)
        .map_err(|e| AppError::Other(format!("failed to parse config: {e}")))?;
    Ok(sanitize_config(cfg))
}

fn write_config(cfg: &AppConfig) -> Result<(), AppError> {
    let path = config_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| AppError::Other(e.to_string()))?;
    }
    let contents = serde_yml::to_string(&sanitize_config(cfg.clone()))
        .map_err(|e| AppError::Other(e.to_string()))?;
    fs::write(&path, contents).map_err(|e| AppError::Other(e.to_string()))?;
    Ok(())
}

fn sanitize_config(mut cfg: AppConfig) -> AppConfig {
    if cfg.display_time == 0 {
        cfg.display_time = 3;
    }
    if cfg.display_time > 60 {
        cfg.display_time = 60;
    }
    cfg.preview_chars = cfg.preview_chars.clamp(1, 200);
    cfg.edge_band_width = cfg.edge_band_width.clamp(8, 400);
    cfg.edge_band_opacity = clamp_f32(cfg.edge_band_opacity, 0.05, 0.8, 0.35);
    cfg.screen_flash_opacity = clamp_f32(cfg.screen_flash_opacity, 0.05, 0.5, 0.25);
    cfg.flash_ms = cfg.flash_ms.clamp(150, 1500);
    cfg
}

fn clamp_f32(value: f32, min: f32, max: f32, fallback: f32) -> f32 {
    if value.is_nan() {
        fallback
    } else {
        value.clamp(min, max)
    }
}

fn locale_candidates(raw: &str) -> Vec<String> {
    let lowered = raw.to_lowercase();
    let mut parts: Vec<&str> = lowered.split(['-', '_']).collect();
    let mut result = Vec::new();
    while !parts.is_empty() {
        result.push(parts.join("_"));
        parts.pop();
    }
    if !result.iter().any(|code| code == "en") {
        result.push("en".to_string());
    }
    result
}

fn read_locale_from_path(path: PathBuf) -> Result<HashMap<String, String>, AppError> {
    let contents = fs::read_to_string(&path).map_err(|e| AppError::Other(e.to_string()))?;
    let data: HashMap<String, String> = serde_yml::from_str(&contents)
        .map_err(|e| AppError::Other(format!("failed to parse locale: {e}")))?;
    Ok(data)
}

#[tauri::command]
fn load_config() -> Result<AppConfig, String> {
    read_config().map_err(|e| e.to_string())
}

// async: 窓の作成を含むため。Windows では同期コマンド内の窓作成がデッドロックしうる
#[tauri::command]
async fn save_config(
    config: AppConfig,
    app: AppHandle,
    state: State<'_, ConfigState>,
) -> Result<AppConfig, String> {
    write_config(&config).map_err(|e| e.to_string())?;
    let sanitized = sanitize_config(config);
    *state.0.lock() = sanitized.clone();
    // 新しく有効になったフラッシュ窓を事前に用意する（失敗しても保存は成功扱い）
    prepare_overlays(&app, &sanitized);
    Ok(sanitized)
}

#[derive(Clone, Copy, PartialEq)]
enum FlashMode {
    Band,
    Screen,
}

impl FlashMode {
    fn label(self) -> &'static str {
        match self {
            FlashMode::Band => "flash-band",
            FlashMode::Screen => "flash-screen",
        }
    }
}

/// 通知の表示先モニタを決める唯一の規則（トースト窓とフラッシュ窓で共通）:
/// トースト窓（main）のいるモニタ → 取れなければ主画面 → 取れなければ最初のモニタ。
fn target_monitor(app: &AppHandle) -> Option<tauri::Monitor> {
    app.get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())
        .or_else(|| {
            app.available_monitors()
                .ok()
                .and_then(|m| m.into_iter().next())
        })
}

/// 表示先モニタの (位置, サイズ, スケール) を物理 px で返す
fn target_geometry(app: &AppHandle) -> Option<(PhysicalPosition<i32>, PhysicalSize<u32>, f64)> {
    let monitor = target_monitor(app)?;
    Some((*monitor.position(), *monitor.size(), monitor.scale_factor()))
}

/// フラッシュ用の透明窓を（無ければ）作る。作成は非表示。
/// 常に最前面・タスクバー非表示・フォーカスを奪わない（クリック透過は show 後に設定）。
fn ensure_overlay(app: &AppHandle, mode: FlashMode) -> Result<tauri::WebviewWindow, String> {
    if let Some(window) = app.get_webview_window(mode.label()) {
        return Ok(window);
    }
    let window =
        WebviewWindowBuilder::new(app, mode.label(), WebviewUrl::App("overlay.html".into()))
            .title("Clip Pop Medroa Flash")
            .decorations(false)
            .transparent(true)
            .resizable(false)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            // Windows では show のたびにアクティブ化されフォーカスを奪うため作成時に無効化
            .focusable(false)
            .visible(false)
            .build()
            .map_err(|e| e.to_string())?;
    Ok(window)
}

fn prepare_overlays(app: &AppHandle, cfg: &AppConfig) {
    if cfg.edge_band {
        if let Err(e) = ensure_overlay(app, FlashMode::Band) {
            eprintln!("failed to prepare edge band window: {e}");
        }
    }
    if cfg.screen_flash {
        if let Err(e) = ensure_overlay(app, FlashMode::Screen) {
            eprintln!("failed to prepare screen flash window: {e}");
        }
    }
}

fn run_flash(
    app: &AppHandle,
    generation: &FlashGeneration,
    mode: FlashMode,
    kind: &str,
    cfg: &AppConfig,
) -> Result<(), String> {
    let window = ensure_overlay(app, mode)?;
    // 表示〜世代更新の間、非表示スレッドの確認＋hide と競合させない
    let _guard = generation.lock.lock();
    let (pos, size, scale) = target_geometry(app).ok_or("no monitor found")?;
    let (x, width, opacity) = match mode {
        FlashMode::Band => {
            let w = ((cfg.edge_band_width as f64 * scale).round() as u32).min(size.width);
            (
                pos.x + size.width as i32 - w as i32,
                w,
                cfg.edge_band_opacity,
            )
        }
        FlashMode::Screen => (pos.x, size.width, cfg.screen_flash_opacity),
    };
    window
        .set_size(PhysicalSize::new(width, size.height))
        .map_err(|e| e.to_string())?;
    window
        .set_position(PhysicalPosition::new(x, pos.y))
        .map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())?;
    // クリック透過は窓が実体化した（show 済みの）後に設定する。
    // Linux(GTK) では未実体化の窓に設定すると tao が panic するため、毎回 show の直後に行う。
    window
        .set_ignore_cursor_events(true)
        .map_err(|e| e.to_string())?;
    // 常に最前面を再主張（他のアプリに押し下げられた場合に備える）
    let _ = window.set_always_on_top(true);

    let counter = match mode {
        FlashMode::Band => &generation.band,
        FlashMode::Screen => &generation.screen,
    };
    let my_gen = counter.fetch_add(1, Ordering::SeqCst) + 1;
    let script = format!(
        "window.__flash && window.__flash({:?}, {}, {});",
        kind, opacity, cfg.flash_ms
    );
    window.eval(&script).map_err(|e| e.to_string())?;

    // アニメーション終了後に窓を隠す（後続のフラッシュが走っていれば何もしない）。
    // 非同期ランタイムの timer は tokio を直接依存に足す必要があるため、軽量な専用スレッドで待つ。
    let app = app.clone();
    let hide_after = Duration::from_millis(cfg.flash_ms as u64 + 120);
    std::thread::spawn(move || {
        std::thread::sleep(hide_after);
        let gen = app.state::<FlashGeneration>();
        let counter = match mode {
            FlashMode::Band => &gen.band,
            FlashMode::Screen => &gen.screen,
        };
        let _guard = gen.lock.lock();
        if counter.load(Ordering::SeqCst) == my_gen {
            if let Some(w) = app.get_webview_window(mode.label()) {
                let _ = w.hide();
            }
        }
    });
    Ok(())
}

/// copy / clear を受けて、有効な帯・全画面フラッシュを発火する（トーストは JS 側）
// async: 窓の作成を含むため。Windows では同期コマンド内の窓作成がデッドロックしうる
#[tauri::command]
async fn flash_notify(
    kind: String,
    app: AppHandle,
    config: State<'_, ConfigState>,
    generation: State<'_, FlashGeneration>,
) -> Result<(), String> {
    let cfg = config.0.lock().clone();
    let wanted = match kind.as_str() {
        "copy" => cfg.notify_on_copy,
        "clear" => cfg.notify_on_clear,
        _ => false,
    };
    if !wanted {
        return Ok(());
    }
    if cfg.edge_band {
        run_flash(&app, &generation, FlashMode::Band, &kind, &cfg)?;
    }
    if cfg.screen_flash {
        run_flash(&app, &generation, FlashMode::Screen, &kind, &cfg)?;
    }
    Ok(())
}

#[tauri::command]
fn load_locale(locale: String, app: AppHandle) -> Result<HashMap<String, String>, String> {
    for candidate in locale_candidates(&locale) {
        if let Ok(dir) = config_dir() {
            let candidate_path = dir.join("locales").join(format!("{candidate}.yaml"));
            if candidate_path.exists() {
                return read_locale_from_path(candidate_path).map_err(|e| e.to_string());
            }
        }

        if let Ok(resource_dir) = app.path().resource_dir() {
            let path = resource_dir
                .join("locales")
                .join(format!("{candidate}.yaml"));
            if path.exists() {
                return read_locale_from_path(path).map_err(|e| e.to_string());
            }
        }
    }

    Err("no locale resources found".into())
}

#[tauri::command]
fn poll_clipboard(state: State<ClipboardState>) -> Result<ClipboardPayload, String> {
    let mut clipboard = Clipboard::new().map_err(|e| e.to_string())?;
    let current = clipboard
        .get_text()
        .ok()
        .map(|text| text.replace('\0', ""))
        .filter(|text| !text.is_empty());

    let mut guard = state.0.lock();
    let event = match (&*guard, &current) {
        (Some(prev), Some(now)) if prev == now => ClipboardEvent::None,
        (_, Some(_)) => ClipboardEvent::Copy,
        (Some(_), None) => ClipboardEvent::Clear,
        _ => ClipboardEvent::None,
    };

    *guard = current.clone();

    Ok(ClipboardPayload {
        kind: event,
        text: current,
    })
}

#[tauri::command]
fn exit_app(app: AppHandle) {
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ClipboardState(Mutex::new(None)))
        .manage(FlashGeneration::default())
        .manage(ConfigState(Mutex::new(read_config().unwrap_or_default())))
        .setup(|app| {
            let initial = app.state::<ConfigState>().0.lock().clone();
            prepare_overlays(app.handle(), &initial);

            let window = app
                .get_webview_window("main")
                .expect("failed to get main window");

            // Position window in bottom-right corner
            // 表示先はフラッシュ窓と同じ規則（target_monitor）で決める。
            // main 自身の current_monitor が最優先なので、起動時の挙動は従来と同じ。
            if let Some(monitor) = target_monitor(app.handle()) {
                let screen_size = monitor.size();
                let origin = monitor.position();
                let window_size = window.outer_size()?;

                let x = origin.x + screen_size.width as i32 - window_size.width as i32 - 32;
                let y = origin.y + screen_size.height as i32 - window_size.height as i32 - 32;

                window.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x, y }))?;
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            exit_app,
            flash_notify,
            load_config,
            load_locale,
            poll_clipboard,
            save_config
        ])
        .run(tauri::generate_context!())
        .expect("error while running Clip Pop Medroa");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    fn with_temp_config_dir<F: FnOnce(PathBuf)>(f: F) {
        let dir = tempdir().expect("tempdir should exist");
        env::set_var("CLIP_POP_MEDROA_CONFIG_DIR", dir.path());
        f(dir.path().to_path_buf());
        env::remove_var("CLIP_POP_MEDROA_CONFIG_DIR");
    }

    #[test]
    fn sanitize_config_clamps_display_time() {
        let cfg = AppConfig {
            display_time: 0,
            ..Default::default()
        };
        let sanitized = sanitize_config(cfg);
        assert_eq!(sanitized.display_time, 3);

        let cfg = AppConfig {
            display_time: 120,
            ..Default::default()
        };
        let sanitized = sanitize_config(cfg);
        assert_eq!(sanitized.display_time, 60);

        let cfg = AppConfig {
            display_time: 10,
            ..Default::default()
        };
        let sanitized = sanitize_config(cfg);
        assert_eq!(sanitized.display_time, 10);
    }

    #[test]
    fn locale_candidates_fallbacks_ordered() {
        let ja = locale_candidates("ja-JP");
        assert_eq!(ja, vec!["ja_jp", "ja", "en"]);

        let en = locale_candidates("en");
        assert_eq!(en, vec!["en"]);
    }

    #[test]
    fn read_config_creates_default_file() {
        with_temp_config_dir(|dir| {
            let cfg = read_config().expect("config should load");
            assert_eq!(cfg.display_time, AppConfig::default().display_time);

            let path = dir.join("config.yaml");
            let contents = fs::read_to_string(path).expect("config file should exist");
            let persisted: AppConfig = serde_yml::from_str(&contents).expect("yaml should parse");
            assert_eq!(persisted.display_time, 3);
        });
    }

    #[test]
    fn write_config_sanitizes_and_persists() {
        with_temp_config_dir(|dir| {
            let cfg = AppConfig {
                display_time: 99,
                theme: Theme::Custom,
                corner: Corner::TopLeft,
                custom_images: CustomImages {
                    copy: Some("/tmp/copy.png".into()),
                    ..Default::default()
                },
                ..Default::default()
            };

            write_config(&cfg).expect("write should work");

            let contents =
                fs::read_to_string(dir.join("config.yaml")).expect("config should exist");
            let persisted: AppConfig = serde_yml::from_str(&contents).expect("yaml should parse");
            assert_eq!(persisted.display_time, 60, "display_time should be clamped");
            assert!(matches!(persisted.theme, Theme::Custom));
            assert!(matches!(persisted.corner, Corner::TopLeft));
            assert_eq!(
                persisted.custom_images.copy.as_deref(),
                Some("/tmp/copy.png")
            );
        });
    }

    #[test]
    fn notify_defaults() {
        let cfg = AppConfig::default();
        assert!(cfg.toast && cfg.edge_band && !cfg.screen_flash);
        assert!(cfg.notify_on_copy && cfg.notify_on_clear);
        assert!(
            !cfg.show_preview,
            "current behaviour shows no clipboard text"
        );
        assert_eq!(cfg.preview_chars, 40);
        assert_eq!(cfg.edge_band_width, 48);
        assert_eq!(cfg.flash_ms, 400);
    }

    #[test]
    fn legacy_config_without_new_keys_loads_with_defaults() {
        let legacy = "theme: light\ndisplay_time: 5\ncorner: top_left\ncustom_images:\n  copy: ''\n  clear: ''\n";
        let cfg: AppConfig = serde_yml::from_str(legacy).expect("legacy yaml should parse");
        let cfg = sanitize_config(cfg);
        assert!(matches!(cfg.theme, Theme::Light));
        assert_eq!(cfg.display_time, 5);
        assert!(cfg.toast && cfg.edge_band && !cfg.screen_flash);
        assert!(cfg.notify_on_copy && cfg.notify_on_clear);
        assert_eq!(cfg.flash_ms, 400);
    }

    #[test]
    fn sanitize_clamps_notify_values() {
        let cfg = sanitize_config(AppConfig {
            preview_chars: 0,
            edge_band_width: 5000,
            edge_band_opacity: 5.0,
            screen_flash_opacity: -1.0,
            flash_ms: 9999,
            ..Default::default()
        });
        assert_eq!(cfg.preview_chars, 1);
        assert_eq!(cfg.edge_band_width, 400);
        assert_eq!(cfg.edge_band_opacity, 0.8);
        assert_eq!(cfg.screen_flash_opacity, 0.05);
        assert_eq!(cfg.flash_ms, 1500);

        let cfg = sanitize_config(AppConfig {
            preview_chars: 999,
            edge_band_width: 1,
            flash_ms: 1,
            edge_band_opacity: f32::NAN,
            ..Default::default()
        });
        assert_eq!(cfg.preview_chars, 200);
        assert_eq!(cfg.edge_band_width, 8);
        assert_eq!(cfg.flash_ms, 150);
        assert_eq!(cfg.edge_band_opacity, 0.35);
    }

    #[test]
    fn new_keys_roundtrip_independently() {
        with_temp_config_dir(|dir| {
            let cfg = AppConfig {
                toast: false,
                screen_flash: true,
                notify_on_copy: false,
                show_preview: true,
                ..Default::default()
            };
            write_config(&cfg).expect("write should work");
            let contents = fs::read_to_string(dir.join("config.yaml")).unwrap();
            let persisted: AppConfig = serde_yml::from_str(&contents).unwrap();
            assert!(!persisted.toast);
            assert!(persisted.edge_band, "edge_band must stay independent");
            assert!(persisted.screen_flash);
            assert!(!persisted.notify_on_copy);
            assert!(
                persisted.notify_on_clear,
                "notify_on_clear must stay independent"
            );
            assert!(persisted.show_preview);
        });
    }
}
