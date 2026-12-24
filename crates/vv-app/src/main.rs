#[cfg(target_os = "linux")]
mod native_window;

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;

use anyhow::Result;
#[cfg(target_os = "linux")]
use native_window::NativeWindowHost;
use tracing_subscriber::EnvFilter;
#[cfg(target_os = "linux")]
use vv_core::NativeWindowKind;
use vv_db::{AppPaths, LibraryDb};
use vv_import::{import_bundled_bibles_if_empty, import_library_folder};
use vv_server::state::encode_query_component;
use vv_server::{AppState, build_router};

fn find_web_dist() -> PathBuf {
    let mut candidates = vec![
        PathBuf::from("web/dist"),
        PathBuf::from("../web/dist"),
        PathBuf::from("../../web/dist"),
    ];
    if let Ok(exe) = std::env::current_exe()
        && let Some(exe_dir) = exe.parent()
    {
        candidates.push(exe_dir.join("web/dist"));
        candidates.push(exe_dir.join("../web/dist"));
        candidates.push(exe_dir.join("../../web/dist"));
        candidates.push(exe_dir.join("../share/glorycast/web/dist"));
    }
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../web/dist"));

    for c in candidates {
        if c.join("index.html").exists() {
            return c;
        }
    }
    PathBuf::from("web/dist")
}

#[cfg(target_os = "linux")]
fn find_chromium_app_browser() -> Option<PathBuf> {
    for bin in ["google-chrome", "brave-browser", "chromium", "chromium-browser"] {
        if let Ok(status) = Command::new("which").arg(bin).output()
            && status.status.success()
        {
            return Some(PathBuf::from(bin));
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn find_chromium_app_browser() -> Option<PathBuf> {
    let candidates = [
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
        "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
        "/Applications/Chromium.app/Contents/MacOS/Chromium",
    ];
    candidates.iter().map(PathBuf::from).find(|p| p.is_file())
}

#[cfg(target_os = "windows")]
fn find_chromium_app_browser() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    for env_key in ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"] {
        if let Some(root) = std::env::var_os(env_key) {
            let base = PathBuf::from(root);
            candidates.push(base.join("Google\\Chrome\\Application\\chrome.exe"));
            candidates.push(base.join("Microsoft\\Edge\\Application\\msedge.exe"));
            candidates.push(base.join("BraveSoftware\\Brave-Browser\\Application\\brave.exe"));
        }
    }
    if let Some(found) = candidates.into_iter().find(|p| p.is_file()) {
        return Some(found);
    }
    for bin in ["chrome.exe", "msedge.exe", "brave.exe"] {
        if let Ok(status) = Command::new("where").arg(bin).output()
            && status.status.success()
        {
            return Some(PathBuf::from(bin));
        }
    }
    None
}

fn open_url_fallback(url: &str) {
    #[cfg(target_os = "macos")]
    let _ = Command::new("open").arg(url).spawn();
    #[cfg(target_os = "windows")]
    let _ = Command::new("cmd").args(["/C", "start", "", url]).spawn();
    #[cfg(target_os = "linux")]
    let _ = Command::new("xdg-open").arg(url).spawn();
}

fn normalize_backend_arg(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || matches!(
            trimmed.to_ascii_lowercase().as_str(),
            "local" | "self" | "default" | "reset" | "none"
        )
    {
        return None;
    }
    let mut url = if let Some(rest) = trimmed.strip_prefix("ws://") {
        format!("http://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("wss://") {
        format!("https://{rest}")
    } else if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("http://{trimmed}")
    };
    while url.ends_with('/') {
        url.pop();
    }
    if let Some(without_scheme) = url.strip_prefix("http://") {
        let authority = without_scheme.split(['/', '?', '#']).next().unwrap_or("");
        let has_port = if authority.starts_with('[') {
            authority.contains("]:")
        } else {
            authority.contains(':')
        };
        if !has_port {
            url = format!("http://{authority}:50010");
        } else {
            url = format!("http://{authority}");
        }
    }
    Some(url)
}

fn with_backend_query(base_url: String, backend_url: Option<&str>) -> String {
    match backend_url {
        Some(b) if !b.is_empty() => format!("{base_url}?backend={}", encode_query_component(b)),
        _ => base_url,
    }
}

fn open_browser_app(port: u16, open_displays: bool, backend_url: Option<&str>) {
    let operator_url = with_backend_query(format!("http://127.0.0.1:{port}/operator"), backend_url);
    let projector_url = with_backend_query(format!("http://127.0.0.1:{port}/projector"), backend_url);
    if let Some(browser) = find_chromium_app_browser() {
        let _ = Command::new(&browser)
            .arg(format!("--app={operator_url}"))
            .spawn();
        if open_displays {
            let _ = Command::new(&browser)
                .arg(format!("--app={projector_url}"))
                .arg("--new-window")
                .spawn();
        }
    } else {
        open_url_fallback(&operator_url);
        if open_displays {
            open_url_fallback(&projector_url);
        }
    }
}

fn local_server_is_healthy(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(600)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(800)));
    if stream
        .write_all(b"GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut buf = [0u8; 256];
    let Ok(n) = stream.read(&mut buf) else {
        return false;
    };
    let head = String::from_utf8_lossy(&buf[..n]);
    head.starts_with("HTTP/1.1 200") || head.starts_with("HTTP/1.0 200")
}

fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,tower_http=warn")),
        )
        .init();

    let args: Vec<String> = std::env::args().collect();
    let mut port_override: Option<u16> = None;
    let mut data_root: Option<PathBuf> = None;
    let mut import_folder: Option<PathBuf> = None;
    let mut backend_override: Option<String> = None;
    let mut no_open = false;
    let mut open_displays = false;

    let mut i = 1;
    while i < args.len() {
        match args[i].as_str() {
            "--port" if i + 1 < args.len() => {
                port_override = args[i + 1].parse().ok();
                i += 2;
            }
            "--data-root" if i + 1 < args.len() => {
                data_root = Some(PathBuf::from(&args[i + 1]));
                i += 2;
            }
            "--import-folder" if i + 1 < args.len() => {
                import_folder = Some(PathBuf::from(&args[i + 1]));
                i += 2;
            }
            "--backend" if i + 1 < args.len() => {
                backend_override = normalize_backend_arg(&args[i + 1]);
                i += 2;
            }
            "--no-open" => {
                no_open = true;
                i += 1;
            }
            "--open-displays" => {
                open_displays = true;
                i += 1;
            }
            _ => {
                i += 1;
            }
        }
    }

    let paths = data_root
        .map(AppPaths::from_root)
        .unwrap_or_else(AppPaths::system_default);
    paths.ensure_dirs()?;

    let db = LibraryDb::open(&paths.db_path)?;

    if let Some(src_dir) = import_folder {
        tracing::info!("Importing standalone library from {} ...", src_dir.display());
        match import_library_folder(&db, &paths, &src_dir, None) {
            Ok(rep) => tracing::info!(
                "Imported {} Bible versions ({} verses), {} songs, {} chords, {} cross-refs, {} fonts",
                rep.bible_versions,
                rep.bible_verses,
                rep.songs,
                rep.chords,
                rep.cross_refs,
                rep.fonts_copied
            ),
            Err(e) => tracing::warn!("Folder import failed: {e}"),
        }
    }

    match import_bundled_bibles_if_empty(&db) {
        Ok(n) if n > 0 => tracing::info!("Auto-imported {n} bundled Bible version(s) from assets/bibles"),
        Ok(_) => {}
        Err(e) => tracing::warn!("Bundled Bible auto-import skipped: {e}"),
    }

    let web_dist = find_web_dist();
    let state = AppState::new(db, paths.clone(), web_dist)?;

    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?;

    let (port, listener_opt) = rt.block_on(async {
        let port = port_override.unwrap_or(state.config.read().await.remote.port);
        state.set_bound_port(port);
        let addr = SocketAddr::from(([0, 0, 0, 0], port));
        match tokio::net::TcpListener::bind(addr).await {
            Ok(listener) => Ok::<_, anyhow::Error>((port, Some(listener))),
            Err(e)
                if e.kind() == std::io::ErrorKind::AddrInUse
                    && local_server_is_healthy(port) =>
            {
                Ok((port, None))
            }
            Err(e) => Err(e.into()),
        }
    })?;

    let Some(listener) = listener_opt else {
        tracing::info!(
            "GloryCast is already serving on http://127.0.0.1:{port}; attaching client"
        );
        if no_open {
            return Ok(());
        }
        #[cfg(target_os = "linux")]
        if let Some(host) = NativeWindowHost::try_init() {
            let (_cmd_tx, cmd_rx) = std::sync::mpsc::channel();
            host.run(
                with_backend_query(
                    format!("http://127.0.0.1:{port}/operator"),
                    backend_override.as_deref(),
                ),
                None,
                cmd_rx,
            );
            return Ok(());
        }
        open_browser_app(port, open_displays, backend_override.as_deref());
        return Ok(());
    };

    let lan_ip = local_ip_address::local_ip()
        .map(|ip| ip.to_string())
        .unwrap_or_else(|_| "127.0.0.1".to_string());

    tracing::info!("GloryCast listening on http://127.0.0.1:{port}");
    tracing::info!("  Data Directory   : {}", paths.data_dir.display());
    tracing::info!("  Config Directory : {}", paths.config_dir.display());
    tracing::info!("  Operator Console : http://127.0.0.1:{port}/operator");
    tracing::info!("  Projector View   : http://127.0.0.1:{port}/projector");
    tracing::info!("  Monitor View     : http://127.0.0.1:{port}/stageview");
    tracing::info!("  AUX Display      : http://127.0.0.1:{port}/aux");
    tracing::info!("  OBS Overlay      : http://{lan_ip}:{port}/obs");
    tracing::info!("  Broadcast Master : http://127.0.0.1:{port}/overlay");
    tracing::info!("  Phone Remote     : http://{lan_ip}:{port}/remote");

    #[cfg(target_os = "linux")]
    {
        let native_host = if !no_open {
            NativeWindowHost::try_init()
        } else {
            None
        };

        if let Some(host) = native_host {
            let monitors = host.monitors();
            tracing::info!(
                "Native GTK/WebKit2 desktop host enabled ({} display monitor(s) detected)",
                monitors.len()
            );
            for m in &monitors {
                tracing::info!(
                    "  Display [{}]: {} @ ({},{}) {}x{}",
                    m.index,
                    m.name,
                    m.x,
                    m.y,
                    m.width,
                    m.height
                );
            }

            let initial_projector = rt.block_on(async {
                state.set_native_ui(monitors.clone()).await;
                if open_displays {
                    let cfg = state.config.read().await.clone();
                    let (mon, full) = AppState::resolve_window_target(
                        NativeWindowKind::Projector,
                        &cfg,
                        &monitors,
                        None,
                        None,
                    );
                    Some((
                        mon,
                        full,
                        state.window_url_with_backend(
                            NativeWindowKind::Projector,
                            backend_override.as_deref(),
                        ),
                    ))
                } else {
                    None
                }
            });

            let (cmd_tx, cmd_rx) = std::sync::mpsc::channel();
            let mut win_rx = state.subscribe_windows();
            let router = build_router(state.clone());

            rt.spawn(async move {
                while let Ok(cmd) = win_rx.recv().await {
                    if cmd_tx.send(cmd).is_err() {
                        break;
                    }
                }
            });
            rt.spawn(async move {
                if let Err(e) = axum::serve(listener, router).await {
                    tracing::error!("HTTP server exited: {e}");
                }
            });

            host.run(
                with_backend_query(
                    format!("http://127.0.0.1:{port}/operator"),
                    backend_override.as_deref(),
                ),
                initial_projector,
                cmd_rx,
            );
            return Ok(());
        }
    }

    if !no_open {
        open_browser_app(port, open_displays, backend_override.as_deref());
    }

    let router = build_router(state);
    rt.block_on(async move { axum::serve(listener, router).await })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{normalize_backend_arg, with_backend_query};

    #[test]
    fn normalizes_backend_cli_arg_and_builds_query_url() {
        assert_eq!(normalize_backend_arg("local"), None);
        assert_eq!(
            normalize_backend_arg("192.168.1.50"),
            Some("http://192.168.1.50:50010".to_string())
        );
        assert_eq!(
            normalize_backend_arg("http://studio-pc.local:50122/operator"),
            Some("http://studio-pc.local:50122".to_string())
        );
        assert_eq!(
            with_backend_query(
                "http://127.0.0.1:50010/operator".to_string(),
                Some("http://192.168.1.50:50010")
            ),
            "http://127.0.0.1:50010/operator?backend=http%3A%2F%2F192.168.1.50%3A50010"
        );
    }
}
