pub mod broadcast;
pub mod legacy;
pub mod obs;
pub mod state;

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

use axum::body::Bytes;
use axum::extract::ws::{Message, WebSocket};
use axum::extract::{DefaultBodyLimit, Path as AxumPath, Query, State, WebSocketUpgrade};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::json;
use tower_http::compression::CompressionLayer;
use tower_http::cors::CorsLayer;
use uuid::Uuid;
use vv_core::{
    AppConfig, AuxControlCmd, ChordRecord, MediaKind, NativeWindowKind, ObsSettings, ScheduleItem,
    SongRecord, ThemePreset, VoiceSettings, WsClientCommand, WsServerEvent, parse_bible_ref,
    transliterate_to_latin, transpose_chord_text,
};
use vv_db::save_schedule;
use vv_import::{
    download_and_import_bible, export_chords_json, export_songs_xml, fetch_verseview_bible_catalog,
    import_bible_bytes, import_chords_json, import_library_folder, import_songs_xml,
};
use vv_voice::list_input_devices;

use crate::legacy::handle_legacy_command;
use crate::obs::trigger_obs_scene;
pub use state::AppState;

type ApiResult<T> = Result<T, (StatusCode, String)>;

fn api_err(code: StatusCode, msg: impl ToString) -> (StatusCode, String) {
    (code, msg.to_string())
}

static CACHED_LAN_IP: OnceLock<String> = OnceLock::new();

pub(crate) fn cached_lan_ip() -> &'static str {
    CACHED_LAN_IP.get_or_init(|| {
        local_ip_address::local_ip()
            .map(|ip| ip.to_string())
            .unwrap_or_else(|_| "127.0.0.1".to_string())
    })
}

pub fn build_router(state: Arc<AppState>) -> Router {
    let api = Router::new()
        .route("/health", get(get_health))
        .route("/bootstrap", get(get_bootstrap))
        .route("/state", get(get_state))
        .route("/config", put(put_config))
        .route("/themes", put(put_themes))
        .route("/schedule", put(put_schedule))
        .route("/import/folder", post(post_import_folder))
        .route("/fonts", get(get_fonts_list))
        // Bible
        .route("/bibles", get(get_bibles))
        .route("/bibles/catalog", get(get_bible_catalog))
        .route("/bibles/import-url", post(post_import_bible_url))
        .route(
            "/bibles/import-upload",
            post(post_import_bible_upload).layer(DefaultBodyLimit::max(64 * 1024 * 1024)),
        )
        .route("/bibles/{id}/font", put(put_bible_font))
        .route("/bibles/{id}", delete(delete_bible))
        .route("/bible/chapter", get(get_bible_chapter))
        .route("/bible/search", get(get_bible_search))
        .route("/bible/ref", get(get_bible_ref))
        .route("/bible/crossref", get(get_bible_crossref))
        // Songs
        .route("/songs/categories", get(get_song_categories))
        .route("/songs/tags", get(get_song_tags))
        .route("/songs/suggest", get(get_song_suggest))
        .route("/songs/transliterate", post(post_transliterate))
        .route("/songs/export-xml", get(get_songs_export_xml))
        .route("/songs/import-xml", post(post_songs_import_xml))
        .route("/songs/category/{cat}", delete(delete_song_category))
        .route("/songs/{id}/slides", get(get_song_slides))
        .route("/songs/{id}", get(get_song).delete(delete_song))
        .route("/songs", get(get_songs).post(post_song))
        // Chords
        .route("/chords/export", get(get_chords_export))
        .route("/chords/import", post(post_chords_import))
        .route("/chords/{id}", delete(delete_chord))
        .route("/chords", get(get_chords).post(post_chord))
        // Presentation / Aux / Stage
        .route("/present/verse", post(post_present_verse))
        .route("/present/song", post(post_present_song))
        .route("/present/song-sub", post(post_present_song_sub))
        .route("/present/media", post(post_present_media))
        .route("/present/command", post(post_present_command))
        .route("/aux", post(post_aux_media).delete(delete_aux))
        .route("/aux/control", post(post_aux_control))
        .route("/stage/transpose", post(post_stage_transpose))
        // Media & OBS
        .route("/media/backgrounds", get(get_backgrounds))
        .route("/media/backgrounds/{name}", delete(delete_background))
        .route("/obs", put(put_obs))
        .route("/obs/test", post(post_obs_test))
        // Native Desktop Windows
        .route("/windows/status", get(get_windows_status))
        .route("/windows/open", post(post_window_open))
        .route("/windows/close", post(post_window_close))
        .route("/windows/toggle-fullscreen", post(post_window_toggle_fullscreen))
        // Phone Remote
        .route("/remote/info", get(get_remote_info))
        .route("/remote/auth", post(post_remote_auth))
        // Voice Detection
        .route("/voice/devices", get(get_voice_devices))
        .route("/voice/start", post(post_voice_start))
        .route("/voice/stop", post(post_voice_stop))
        .route("/voice/ingest", post(post_voice_ingest))
        .route("/voice/candidates/{id}/accept", post(post_voice_accept))
        .route("/voice/candidates/{id}/dismiss", post(post_voice_dismiss))
        .route("/voice/clear", post(post_voice_clear));

    Router::new()
        .route("/", get(root_or_legacy))
        .route("/index.html", get(root_or_legacy))
        .route("/bible_present.html", get(root_or_legacy))
        .route("/fonts.css", get(get_dynamic_fonts_css))
        .route("/ws", get(ws_handler))
        .route("/ws/broadcast", get(broadcast::ws_broadcast_handler))
        .route("/media/backgrounds/{*path}", get(serve_background_file))
        .route("/media/chords/{*path}", get(serve_chord_file))
        .route("/fonts/{*path}", get(serve_font_file))
        .route("/uploads/logos/{*path}", get(broadcast::serve_uploaded_logo))
        .route("/uploads/fonts/{*path}", get(broadcast::serve_uploaded_font))
        .nest("/api/broadcast", broadcast::broadcast_api_router())
        .nest("/api", api)
        .fallback(get(spa_fallback))
        .layer(CompressionLayer::new())
        .layer(CorsLayer::permissive())
        .with_state(state)
}

async fn root_or_legacy(
    State(state): State<Arc<AppState>>,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if params.contains_key("command") {
        return handle_legacy_command(state, &params).await;
    }
    serve_spa_index(&state.web_dist_dir)
}

async fn spa_fallback(
    State(state): State<Arc<AppState>>,
    uri: axum::http::Uri,
) -> Response {
    let rel = uri.path().trim_start_matches('/');
    if !rel.is_empty()
        && state.web_dist_dir.exists()
        && let Ok(resolved) = safe_join_canonical(&state.web_dist_dir, rel)
        && resolved.is_file()
    {
        let cache = if rel.starts_with("assets/") {
            Some("public, max-age=31536000, immutable")
        } else {
            Some("public, max-age=3600")
        };
        return serve_file_with_mime(&resolved, cache);
    }
    serve_spa_index(&state.web_dist_dir)
}

fn serve_spa_index(dist: &Path) -> Response {
    let index_path = dist.join("index.html");
    if let Ok(html) = fs::read_to_string(&index_path) {
        let mut resp = Html(html).into_response();
        resp.headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
        return resp;
    }
    Html("<html><body style='font-family:sans-serif;padding:2rem'><h1>GloryCast Backend Running</h1><p>Frontend bundle (<code>web/dist/index.html</code>) not built yet. Run <code>cd web && npm run build</code>.</p></body></html>").into_response()
}

pub fn safe_join_canonical(base: &Path, rel: &str) -> Result<PathBuf, StatusCode> {
    let cleaned = rel.trim_start_matches('/');
    if cleaned.contains("..") || cleaned.contains('\0') {
        return Err(StatusCode::BAD_REQUEST);
    }
    let canon_base = fs::canonicalize(base).map_err(|_| StatusCode::NOT_FOUND)?;
    let target = canon_base.join(cleaned);
    let canon_target = fs::canonicalize(&target).map_err(|_| StatusCode::NOT_FOUND)?;
    if !canon_target.starts_with(&canon_base) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(canon_target)
}

fn serve_file_with_mime(path: &Path, cache_control: Option<&'static str>) -> Response {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    let mime = match ext.as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        _ => "application/octet-stream",
    };
    match fs::read(path) {
        Ok(bytes) => {
            let mut resp = Response::new(axum::body::Body::from(bytes));
            resp.headers_mut()
                .insert(header::CONTENT_TYPE, HeaderValue::from_static(mime));
            if let Some(cc) = cache_control {
                resp.headers_mut()
                    .insert(header::CACHE_CONTROL, HeaderValue::from_static(cc));
            }
            resp
        }
        Err(_) => (StatusCode::NOT_FOUND, "File not found").into_response(),
    }
}

async fn serve_background_file(
    State(state): State<Arc<AppState>>,
    AxumPath(rel): AxumPath<String>,
) -> Response {
    match safe_join_canonical(&state.paths.backgrounds_dir, &rel) {
        Ok(p) => return serve_file_with_mime(&p, Some("public, max-age=86400")),
        Err(StatusCode::NOT_FOUND) => {}
        Err(code) => return (code, "Invalid asset path").into_response(),
    }
    (StatusCode::NOT_FOUND, "Background asset not found").into_response()
}

async fn serve_chord_file(
    State(state): State<Arc<AppState>>,
    AxumPath(rel): AxumPath<String>,
) -> Response {
    match safe_join_canonical(&state.paths.chord_diagrams_dir, &rel) {
        Ok(p) => serve_file_with_mime(&p, Some("public, max-age=86400")),
        Err(code) => (code, "Invalid chord diagram path").into_response(),
    }
}

async fn serve_font_file(
    State(state): State<Arc<AppState>>,
    AxumPath(rel): AxumPath<String>,
) -> Response {
    match safe_join_canonical(&state.paths.fonts_dir, &rel) {
        Ok(p) => return serve_file_with_mime(&p, Some("public, max-age=86400")),
        Err(StatusCode::NOT_FOUND) => {}
        Err(code) => return (code, "Invalid font path").into_response(),
    }
    let bundled_fonts = state.web_dist_dir.join("fonts");
    if let Ok(p) = safe_join_canonical(&bundled_fonts, &rel) {
        return serve_file_with_mime(&p, Some("public, max-age=86400"));
    }
    if let Some(parent) = state.web_dist_dir.parent() {
        let dev_fonts = parent.join("public/fonts");
        if let Ok(p) = safe_join_canonical(&dev_fonts, &rel) {
            return serve_file_with_mime(&p, Some("public, max-age=86400"));
        }
    }
    (StatusCode::NOT_FOUND, "Font not found").into_response()
}

async fn get_dynamic_fonts_css(State(state): State<Arc<AppState>>) -> Response {
    let mut css = String::new();
    let entries = fs::read_dir(&state.paths.fonts_dir)
        .ok()
        .into_iter()
        .flatten()
        .flatten();

    let mut files: Vec<String> = entries
        .filter_map(|e| e.file_name().into_string().ok())
        .collect();
    files.sort();

    let known_map = |filename: &str| -> Vec<(&'static str, &'static str)> {
        match filename {
            "BalooThambi-Regular.ttf" => vec![
                ("Baloo Thambi", "font-weight: 100 900; font-style: normal;"),
                ("baloo", "font-weight: 100 900; font-style: normal;"),
                ("Baloo", "font-weight: 100 900; font-style: normal;"),
            ],
            "BalooThambi2.ttf" => vec![("Baloo Thambi 2", "font-weight: 100 900; font-style: normal;")],
            "NotoSansTamil-VF.ttf" => vec![("Noto Sans Tamil", "font-weight: 100 900; font-style: normal;")],
            "MuktaMalar-Regular.ttf" => vec![("Mukta Malar", "font-weight: 400;")],
            "MuktaMalar-Bold.ttf" => vec![("Mukta Malar", "font-weight: 700;")],
            "tamilbible.ttf" => vec![("Tamil Bible", "")],
            "tm_anan.ttf" => vec![("Tamil-Ananthi", "")],
            "Bamini.ttf" => vec![("Bamini", ""), ("Baamini", "")],
            "MeeraInimai-Regular.ttf" => vec![("MeeraInimai Tamil", "")],
            "BalooChettan-Regular.ttf" => vec![("Baloo Chettan", "")],
            "Baloo-Regular.ttf" => vec![("Baloo Legacy", "")],
            "AnjaliOldLipi.ttf" => vec![("AnjaliOldLipi", "")],
            "NotoSans-Bold.ttf" => vec![("NotoSans Hindi", "font-weight: 700;")],
            "cabin.ttf" => vec![("Cabin", "")],
            "kambar.ttf" => vec![("kambar", "")],
            "tam.ttf" => vec![("tamil", "")],
            "shusha.ttf" => vec![("Shusha", "")],
            "krdv016.ttf" => vec![("Kruti", "")],
            _ => Vec::new(),
        }
    };

    for fname in &files {
        // Avoid duplicate "Baloo Thambi" alias registration if both BalooThambi-Regular.ttf and BalooThambi.ttf exist
        if fname == "BalooThambi.ttf" && files.iter().any(|f| f == "BalooThambi-Regular.ttf") {
            continue;
        }
        let fmt = if fname.to_ascii_lowercase().ends_with(".otf") {
            "opentype"
        } else {
            "truetype"
        };
        let aliases = known_map(fname);
        if aliases.is_empty() {
            let stem = Path::new(fname)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or(fname);
            css.push_str(&format!(
                "@font-face {{ font-family: \"{stem}\"; src: url('/fonts/{fname}') format('{fmt}'); font-display: swap; }}\n"
            ));
        } else {
            for (fam, extra) in aliases {
                css.push_str(&format!(
                    "@font-face {{ font-family: \"{fam}\"; src: url('/fonts/{fname}') format('{fmt}'); font-display: swap; {extra} }}\n"
                ));
            }
        }
    }

    let mut resp = Response::new(axum::body::Body::from(css));
    resp.headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static("text/css; charset=utf-8"));
    resp
}

// ---- WebSocket Hub ----

#[derive(Debug, Deserialize)]
struct WsQuery {
    role: Option<String>,
    token: Option<String>,
    pin: Option<String>,
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    Query(q): Query<WsQuery>,
    State(state): State<Arc<AppState>>,
) -> Response {
    let role = q.role.unwrap_or_else(|| "display".to_string());
    if role == "remote" {
        let cfg = state.config.read().await;
        if cfg.remote.require_pin {
            let pin_ok = q.pin.as_deref() == Some(cfg.remote.pin.as_str());
            let tok_ok = match q.token.as_deref() {
                Some(t) => state.remote_tokens.read().await.contains(t),
                None => false,
            };
            if !pin_ok && !tok_ok {
                return (StatusCode::UNAUTHORIZED, "Invalid remote PIN or token").into_response();
            }
        }
    }
    ws.on_upgrade(move |socket| handle_ws(socket, state, role))
}

async fn handle_ws(socket: WebSocket, state: Arc<AppState>, role: String) {
    let (mut sender, mut receiver) = socket.split();
    let mut rx = state.tx.subscribe();

    // Send immediate full snapshot + schedule so Phone Remote doesn't need an extra /api/state fetch
    {
        let snap = state.snapshot.read().await.clone();
        if let Ok(json_str) = serde_json::to_string(&WsServerEvent::Snapshot(Box::new(snap)))
            && sender.send(Message::Text(json_str.into())).await.is_err()
        {
            return;
        }
        let sched = state.schedule.read().await.clone();
        if let Ok(sched_json) =
            serde_json::to_string(&WsServerEvent::ScheduleUpdated { schedule: sched })
            && sender.send(Message::Text(sched_json.into())).await.is_err()
        {
            return;
        }
    }

    let send_state = state.clone();
    let send_task = tokio::spawn(async move {
        loop {
            match rx.recv().await {
                Ok(ev) => {
                    if let Ok(json_str) = serde_json::to_string(&ev)
                        && sender.send(Message::Text(json_str.into())).await.is_err()
                    {
                        break;
                    }
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {
                    // Resync client with latest snapshot rather than dropping updates permanently
                    let snap = send_state.snapshot.read().await.clone();
                    if let Ok(json_str) =
                        serde_json::to_string(&WsServerEvent::Snapshot(Box::new(snap)))
                        && sender.send(Message::Text(json_str.into())).await.is_err()
                    {
                        break;
                    }
                }
                Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
            }
        }
    });

    while let Some(Ok(msg)) = receiver.next().await {
        match msg {
            Message::Text(txt) => {
                if let Ok(cmd) = serde_json::from_str::<WsClientCommand>(&txt) {
                    dispatch_ws_command(&state, cmd, &role).await;
                }
            }
            Message::Close(_) => break,
            _ => {}
        }
    }
    send_task.abort();
}

async fn dispatch_ws_command(state: &Arc<AppState>, cmd: WsClientCommand, _role: &str) {
    let res = match cmd {
        WsClientCommand::NextSlide => state.next_slide().await,
        WsClientCommand::PrevSlide => state.prev_slide().await,
        WsClientCommand::BlankToggle => {
            state.toggle_blank().await;
            Ok(())
        }
        WsClientCommand::LogoPresent => {
            state.present_logo().await;
            Ok(())
        }
        WsClientCommand::ThemeOnlyToggle => {
            state.toggle_theme_only().await;
            Ok(())
        }
        WsClientCommand::ClosePresentation => {
            state.close_presentation().await;
            Ok(())
        }
        WsClientCommand::PresentVerse { book, chapter, verse } => {
            state.present_verse(book, chapter, verse).await
        }
        WsClientCommand::PresentSongSlide { song_id, slide_idx } => {
            state.present_song_slide(song_id, slide_idx).await
        }
        WsClientCommand::SelectSongSubSlide { sub_index } => {
            state.select_song_sub_slide(sub_index).await
        }
        WsClientCommand::NextStanza => state.step_stanza(true).await,
        WsClientCommand::PrevStanza => state.step_stanza(false).await,
        WsClientCommand::AuxMedia {
            asset_url,
            kind,
            fit_contain,
            caption,
        } => {
            state.set_aux_media(asset_url, kind, fit_contain, caption).await;
            Ok(())
        }
        WsClientCommand::AuxControl { command } => {
            state.control_aux(command).await;
            Ok(())
        }
        WsClientCommand::CloseAux => {
            state.close_aux().await;
            Ok(())
        }
        WsClientCommand::UpdateStage {
            alert_message,
            show_time,
            green_screen,
        } => {
            let mut updated_cfg: Option<vv_core::AppConfig> = None;
            {
                let mut snap = state.snapshot.write().await;
                if let Some(m) = alert_message {
                    snap.stage.alert_message = m;
                }
                if let Some(st) = show_time {
                    snap.stage.show_time = st;
                    snap.stage.settings.show_time = st;
                }
                if let Some(gs) = green_screen {
                    snap.stage.green_screen = gs;
                    snap.stage.settings.green_screen = gs;
                }
                if show_time.is_some() || green_screen.is_some() {
                    let mut cfg = state.config.read().await.clone();
                    cfg.stage_monitor.show_time = snap.stage.settings.show_time;
                    cfg.stage_monitor.green_screen = snap.stage.green_screen;
                    updated_cfg = Some(cfg);
                }
            }
            if let Some(cfg) = updated_cfg {
                let _ = state.save_and_sync_config(cfg).await;
            } else {
                state.broadcast_snapshot().await;
            }
            Ok(())
        }
        WsClientCommand::UpdateObs { obs } => state.update_obs_settings(*obs).await,
        WsClientCommand::AcceptVoiceCandidate { candidate_id } => {
            state.accept_voice_candidate(&candidate_id).await
        }
        WsClientCommand::DismissVoiceCandidate { candidate_id } => {
            state.dismiss_voice_candidate(&candidate_id).await;
            Ok(())
        }
        WsClientCommand::IngestTranscript { text } => state.ingest_transcript(text).await,
    };

    if let Err(e) = res {
        let _ = state.tx.send(WsServerEvent::Error {
            message: e.to_string(),
        });
    }
}

// ---- REST Handlers ----

async fn get_health(State(state): State<Arc<AppState>>) -> ApiResult<Json<serde_json::Value>> {
    let (bible_versions, bible_verses, songs, chords) = state
        .db
        .stats()
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(json!({
        "ok": true,
        "stats": {
            "bible_versions": bible_versions,
            "bible_verses": bible_verses,
            "songs": songs,
            "chords": chords
        }
    })))
}

async fn get_bootstrap(State(state): State<Arc<AppState>>) -> ApiResult<Json<serde_json::Value>> {
    let snap = state.snapshot.read().await.clone();
    let config = state.config.read().await.clone();
    let themes = state.themes.read().await.clone();
    let schedule = state.schedule.read().await.clone();
    let monitors = state.monitors.read().await.clone();
    let bibles = state
        .db
        .list_bible_versions()
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let categories = state
        .db
        .list_song_categories()
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let backgrounds = collect_backgrounds_list(&state.paths.backgrounds_dir);
    let fonts = collect_fonts_list(&state.paths.fonts_dir);
    let port = state.bound_port.load(std::sync::atomic::Ordering::Relaxed);
    let ip = cached_lan_ip();

    Ok(Json(json!({
        "snapshot": snap,
        "config": config,
        "themes": themes,
        "schedule": schedule,
        "native_ui": state.is_native_ui(),
        "monitors": monitors,
        "data_dir": state.paths.data_dir.display().to_string(),
        "config_dir": state.paths.config_dir.display().to_string(),
        "bibles": bibles,
        "backgrounds": backgrounds,
        "categories": categories,
        "fonts": fonts,
        "remote_basic": {
            "lan_ip": ip,
            "port": port,
            "remote_url": format!("http://{ip}:{port}/remote"),
            "obs_url": format!("http://{ip}:{port}/obs"),
            "obs_local_url": format!("http://127.0.0.1:{port}/obs"),
            "obs_verse_url": format!("http://127.0.0.1:{port}/obs?only=verse"),
            "obs_song_url": format!("http://127.0.0.1:{port}/obs?only=song"),
            "overlay_url": format!("http://{ip}:{port}/overlay"),
            "overlay_local_url": format!("http://127.0.0.1:{port}/overlay"),
            "require_pin": config.remote.require_pin
        }
    })))
}

async fn get_state(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    let snap = state.snapshot.read().await.clone();
    let config = state.config.read().await.clone();
    let themes = state.themes.read().await.clone();
    let schedule = state.schedule.read().await.clone();
    let monitors = state.monitors.read().await.clone();
    Json(json!({
        "snapshot": snap,
        "config": config,
        "themes": themes,
        "schedule": schedule,
        "native_ui": state.is_native_ui(),
        "monitors": monitors,
        "data_dir": state.paths.data_dir.display().to_string(),
        "config_dir": state.paths.config_dir.display().to_string()
    }))
}

async fn put_config(
    State(state): State<Arc<AppState>>,
    Json(cfg): Json<AppConfig>,
) -> ApiResult<Json<AppConfig>> {
    state
        .save_and_sync_config(cfg)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let saved = state.config.read().await.clone();
    Ok(Json(saved))
}

async fn put_themes(
    State(state): State<Arc<AppState>>,
    Json(themes): Json<Vec<ThemePreset>>,
) -> ApiResult<Json<Vec<ThemePreset>>> {
    state
        .save_and_sync_themes(themes.clone())
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(themes))
}

async fn put_schedule(
    State(state): State<Arc<AppState>>,
    Json(items): Json<Vec<ScheduleItem>>,
) -> ApiResult<Json<Vec<ScheduleItem>>> {
    save_schedule(&state.paths, &items)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    *state.schedule.write().await = items.clone();
    let _ = state
        .tx
        .send(WsServerEvent::ScheduleUpdated { schedule: items.clone() });
    Ok(Json(items))
}

#[derive(Debug, Deserialize)]
struct ImportFolderRequest {
    folder_path: String,
    fonts_path: Option<String>,
}

async fn post_import_folder(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ImportFolderRequest>,
) -> ApiResult<Json<serde_json::Value>> {
    let src_dir = PathBuf::from(body.folder_path.trim());
    if !src_dir.exists() {
        return Err(api_err(StatusCode::NOT_FOUND, "Selected folder does not exist"));
    }
    let fonts_dir = body.fonts_path.map(PathBuf::from);
    let report = import_library_folder(&state.db, &state.paths, &src_dir, fonts_dir.as_deref())
        .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;

    if let Ok(cfg) = vv_db::load_config(&state.paths) {
        let _ = state.save_and_sync_config(cfg).await;
    }
    if let Ok(th) = vv_db::load_themes(&state.paths) {
        *state.themes.write().await = th;
    }
    if let Ok(sch) = vv_db::load_schedule(&state.paths) {
        *state.schedule.write().await = sch;
    }

    Ok(Json(json!(report)))
}

fn collect_fonts_list(fonts_dir: &Path) -> Vec<String> {
    let mut names = std::collections::BTreeSet::new();
    for fam in [
        "Baloo Thambi",
        "Baloo Thambi 2",
        "Noto Sans Tamil",
        "Mukta Malar",
        "MeeraInimai Tamil",
        "Baloo Chettan",
        "Baloo Tammudu",
        "Anek Tamil",
        "Anek Malayalam",
        "AnjaliOldLipi",
        "Catamaran",
        "Montserrat",
        "Roboto Slab",
        "Cabin",
        "Tamil Bible",
        "Tamil-Ananthi",
        "Bamini",
    ] {
        names.insert(fam.to_string());
    }
    for e in fs::read_dir(fonts_dir)
        .ok()
        .into_iter()
        .flatten()
        .flatten()
    {
        if e.path().is_file()
            && let Some(fname) = e.file_name().into_string().ok()
            && !matches!(fname.as_str(), "BalooThambi.ttf" | "BalooThambi-Regular.ttf" | "BalooThambi2.ttf")
            && let Some(stem) = Path::new(&fname).file_stem().and_then(|s| s.to_str())
        {
            names.insert(stem.to_string());
        }
    }
    let mut out: Vec<String> = names.into_iter().collect();
    out.sort_by(|a, b| {
        let rank = |s: &str| match s {
            "Baloo Thambi" => 0,
            "Baloo Thambi 2" => 1,
            "Noto Sans Tamil" => 2,
            "Mukta Malar" => 3,
            _ => 4,
        };
        rank(a).cmp(&rank(b)).then_with(|| a.cmp(b))
    });
    out
}

async fn get_fonts_list(State(state): State<Arc<AppState>>) -> Json<Vec<String>> {
    Json(collect_fonts_list(&state.paths.fonts_dir))
}

// ---- Bible Handlers ----

async fn get_bibles(State(state): State<Arc<AppState>>) -> ApiResult<Json<Vec<vv_core::BibleVersionMeta>>> {
    let list = state
        .db
        .list_bible_versions()
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(list))
}

async fn sync_imported_bible_defaults(state: &Arc<AppState>, new_vid: i64) {
    let versions = state.db.list_bible_versions().unwrap_or_default();
    let mut cfg = state.config.read().await.clone();
    let has_v1 = versions.iter().any(|v| v.id == cfg.version1_id);
    let mut changed = false;
    if !has_v1 || versions.len() == 1 {
        cfg.version1_id = new_vid;
        changed = true;
    } else if cfg.version2_id.is_none() && cfg.version1_id != new_vid {
        cfg.version2_id = Some(new_vid);
        changed = true;
    }
    if changed {
        let _ = state.save_and_sync_config(cfg).await;
    }
}

async fn get_bible_catalog() -> Json<vv_import::OnlineBibleCatalogResponse> {
    Json(fetch_verseview_bible_catalog().await)
}

#[derive(Deserialize)]
struct ImportBibleUrlReq {
    url: String,
    name: Option<String>,
}

async fn post_import_bible_url(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ImportBibleUrlReq>,
) -> ApiResult<Json<serde_json::Value>> {
    let (id, verses, name) = download_and_import_bible(&state.db, &body.url, body.name.as_deref())
        .await
        .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    sync_imported_bible_defaults(&state, id).await;
    Ok(Json(json!({ "id": id, "verses": verses, "name": name })))
}

#[derive(Deserialize)]
struct ImportBibleUploadQuery {
    filename: Option<String>,
    name: Option<String>,
}

async fn post_import_bible_upload(
    State(state): State<Arc<AppState>>,
    Query(q): Query<ImportBibleUploadQuery>,
    body: Bytes,
) -> ApiResult<Json<serde_json::Value>> {
    let fname = q.filename.as_deref().unwrap_or("bible.db");
    let (id, verses, name) =
        import_bible_bytes(&state.db, &body, fname, q.name.as_deref())
            .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    sync_imported_bible_defaults(&state, id).await;
    Ok(Json(json!({ "id": id, "verses": verses, "name": name })))
}

#[derive(Deserialize)]
struct FontUpdateReq {
    selected_font: String,
}

async fn put_bible_font(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<i64>,
    Json(body): Json<FontUpdateReq>,
) -> ApiResult<Json<serde_json::Value>> {
    let changed = state
        .db
        .update_bible_version_font(id, &body.selected_font)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(json!({ "updated": changed })))
}

async fn delete_bible(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<i64>,
) -> ApiResult<Json<serde_json::Value>> {
    let deleted = state
        .db
        .delete_bible_version(id)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(json!({ "deleted": deleted })))
}

#[derive(Deserialize)]
struct ChapterQuery {
    book: u8,
    chapter: u16,
    version1_id: Option<i64>,
    version2_id: Option<i64>,
}

async fn get_bible_chapter(
    State(state): State<Arc<AppState>>,
    Query(q): Query<ChapterQuery>,
) -> ApiResult<Json<serde_json::Value>> {
    let cfg = state.config.read().await;
    let v1 = q.version1_id.unwrap_or(cfg.version1_id);
    let v2 = q.version2_id.or(cfg.version2_id);
    let rows1 = state
        .db
        .get_chapter_verses(v1, q.book, q.chapter)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let rows2 = match v2 {
        Some(id2) => state.db.get_chapter_verses(id2, q.book, q.chapter).unwrap_or_default(),
        None => Vec::new(),
    };
    Ok(Json(json!({ "primary": rows1, "secondary": rows2 })))
}

#[derive(Deserialize)]
struct BibleSearchQuery {
    q: String,
    version_id: Option<i64>,
    book: Option<u8>,
    any_word: Option<bool>,
}

async fn get_bible_search(
    State(state): State<Arc<AppState>>,
    Query(q): Query<BibleSearchQuery>,
) -> ApiResult<Json<Vec<vv_core::BibleSearchHit>>> {
    let vid = match q.version_id {
        Some(id) => id,
        None => state.config.read().await.version1_id,
    };
    let hits = state
        .db
        .search_bible(vid, &q.q, q.book, q.any_word.unwrap_or(false), 150)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(hits))
}

#[derive(Deserialize)]
struct RefQuery {
    q: String,
}

async fn get_bible_ref(Query(q): Query<RefQuery>) -> ApiResult<Json<vv_core::BibleRef>> {
    let r = parse_bible_ref(&q.q, None).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    Ok(Json(r))
}

#[derive(Deserialize)]
struct CrossRefQuery {
    book: u8,
    chapter: u16,
    verse: u16,
}

async fn get_bible_crossref(
    State(state): State<Arc<AppState>>,
    Query(q): Query<CrossRefQuery>,
) -> ApiResult<Json<Vec<vv_core::CrossReferenceItem>>> {
    let vid = state.config.read().await.version1_id;
    let items = state
        .db
        .get_cross_references(vid, q.book, q.chapter, q.verse)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(items))
}

// ---- Song Handlers ----

async fn get_song_categories(State(state): State<Arc<AppState>>) -> ApiResult<Json<Vec<String>>> {
    state
        .db
        .list_song_categories()
        .map(Json)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))
}

#[derive(Deserialize)]
struct TagsQuery {
    cat: Option<String>,
}

async fn get_song_tags(
    State(state): State<Arc<AppState>>,
    Query(q): Query<TagsQuery>,
) -> ApiResult<Json<Vec<String>>> {
    state
        .db
        .list_song_tags(q.cat.as_deref())
        .map(Json)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))
}

#[derive(Deserialize)]
struct SongsQuery {
    cat: Option<String>,
    tag: Option<String>,
    q: Option<String>,
    mode: Option<String>,
    limit: Option<usize>,
}

async fn get_songs(
    State(state): State<Arc<AppState>>,
    Query(q): Query<SongsQuery>,
) -> ApiResult<Json<Vec<vv_core::SongSummary>>> {
    let list = state
        .db
        .list_songs(
            q.cat.as_deref(),
            q.tag.as_deref(),
            q.q.as_deref(),
            q.mode.as_deref().unwrap_or("all"),
            q.limit.unwrap_or(10000),
        )
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(list))
}

async fn get_song(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<i64>,
) -> ApiResult<Json<SongRecord>> {
    state
        .db
        .get_song(id)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?
        .map(Json)
        .ok_or_else(|| api_err(StatusCode::NOT_FOUND, "Song not found"))
}

async fn get_song_slides(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<i64>,
) -> ApiResult<Json<Vec<vv_core::SongSlidePair>>> {
    let song = state
        .db
        .get_song(id)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?
        .ok_or_else(|| api_err(StatusCode::NOT_FOUND, "Song not found"))?;
    let cfg = state.config.read().await;
    Ok(Json(AppState::parse_slides_for_song(&song, &cfg)))
}

async fn post_song(
    State(state): State<Arc<AppState>>,
    Json(song): Json<SongRecord>,
) -> ApiResult<Json<serde_json::Value>> {
    let id = state
        .db
        .upsert_song(&song)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let _ = state.refresh_live_song_if_active(Some(id)).await;
    Ok(Json(json!({ "id": id })))
}

async fn delete_song(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<i64>,
) -> ApiResult<Json<serde_json::Value>> {
    let n = state
        .db
        .delete_song(id)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(json!({ "deleted": n })))
}

async fn delete_song_category(
    State(state): State<Arc<AppState>>,
    AxumPath(cat): AxumPath<String>,
) -> ApiResult<Json<serde_json::Value>> {
    let n = state
        .db
        .delete_song_category(&cat)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(json!({ "deleted": n })))
}

async fn get_song_suggest(
    State(state): State<Arc<AppState>>,
    Query(q): Query<RefQuery>,
) -> ApiResult<Json<Vec<String>>> {
    let suggestions = state
        .db
        .suggest_song_titles(&q.q, 15)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(suggestions))
}

#[derive(Deserialize)]
struct TextReq {
    text: String,
}

async fn post_transliterate(Json(body): Json<TextReq>) -> Json<serde_json::Value> {
    Json(json!({ "text": transliterate_to_latin(&body.text) }))
}

#[derive(Deserialize)]
struct ExportCatQuery {
    cat: Option<String>,
}

async fn get_songs_export_xml(
    State(state): State<Arc<AppState>>,
    Query(q): Query<ExportCatQuery>,
) -> ApiResult<Response> {
    let summaries = state
        .db
        .list_songs(q.cat.as_deref(), None, None, "title", 20000)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let mut full = Vec::with_capacity(summaries.len());
    for s in summaries {
        if let Ok(Some(rec)) = state.db.get_song(s.id) {
            full.push(rec);
        }
    }
    let xml = export_songs_xml(&full);
    let mut resp = Response::new(axum::body::Body::from(xml));
    resp.headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static("application/xml; charset=utf-8"));
    Ok(resp)
}

async fn post_songs_import_xml(
    State(state): State<Arc<AppState>>,
    Json(body): Json<TextReq>,
) -> ApiResult<Json<serde_json::Value>> {
    let items = import_songs_xml(&body.text).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    let mut inserted = 0usize;
    for s in items {
        if state.db.upsert_song(&s).is_ok() {
            inserted += 1;
        }
    }
    Ok(Json(json!({ "imported": inserted })))
}

// ---- Chord Handlers ----

#[derive(Deserialize)]
struct ChordsQuery {
    songnum: Option<String>,
    title: Option<String>,
}

async fn get_chords(
    State(state): State<Arc<AppState>>,
    Query(q): Query<ChordsQuery>,
) -> ApiResult<Json<Vec<ChordRecord>>> {
    if q.songnum.is_none() && q.title.is_none() {
        state
            .db
            .list_all_chords()
            .map(Json)
            .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))
    } else {
        state
            .db
            .get_chords_for_song(q.songnum.as_deref(), q.title.as_deref())
            .map(Json)
            .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))
    }
}

async fn post_chord(
    State(state): State<Arc<AppState>>,
    Json(c): Json<ChordRecord>,
) -> ApiResult<Json<serde_json::Value>> {
    let id = state
        .db
        .upsert_chord(&c)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(json!({ "id": id })))
}

async fn delete_chord(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<i64>,
) -> ApiResult<Json<serde_json::Value>> {
    let n = state
        .db
        .delete_chord(id)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(json!({ "deleted": n })))
}

async fn get_chords_export(State(state): State<Arc<AppState>>) -> ApiResult<Response> {
    let all = state
        .db
        .list_all_chords()
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let body = export_chords_json(&all).map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let mut resp = Response::new(axum::body::Body::from(body));
    resp.headers_mut()
        .insert(header::CONTENT_TYPE, HeaderValue::from_static("application/json"));
    Ok(resp)
}

async fn post_chords_import(
    State(state): State<Arc<AppState>>,
    Json(body): Json<TextReq>,
) -> ApiResult<Json<serde_json::Value>> {
    let records = import_chords_json(&body.text).map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    let mut imported = 0usize;
    for mut rec in records {
        rec.id = 0;
        if state.db.upsert_chord(&rec).is_ok() {
            imported += 1;
        }
    }
    Ok(Json(json!({ "imported": imported })))
}

// ---- Presentation & Stage & AUX Handlers ----

#[derive(Deserialize)]
struct PresentVerseReq {
    book: u8,
    chapter: u16,
    verse: u16,
}

async fn post_present_verse(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PresentVerseReq>,
) -> ApiResult<Json<serde_json::Value>> {
    state
        .present_verse(body.book, body.chapter, body.verse)
        .await
        .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct PresentSongReq {
    song_id: i64,
    slide_idx: usize,
}

async fn post_present_song(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PresentSongReq>,
) -> ApiResult<Json<serde_json::Value>> {
    state
        .present_song_slide(body.song_id, body.slide_idx)
        .await
        .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct PresentSongSubReq {
    sub_index: usize,
}

async fn post_present_song_sub(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PresentSongSubReq>,
) -> ApiResult<Json<serde_json::Value>> {
    state
        .select_song_sub_slide(body.sub_index)
        .await
        .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct PresentMediaReq {
    kind: MediaKind,
    asset_url: String,
    #[serde(default = "d_true")]
    fit_contain: bool,
}
fn d_true() -> bool { true }

async fn post_present_media(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PresentMediaReq>,
) -> Json<serde_json::Value> {
    state
        .present_media(body.kind, body.asset_url, body.fit_contain)
        .await;
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
struct SimpleCommandReq {
    command: String,
}

async fn post_present_command(
    State(state): State<Arc<AppState>>,
    Json(body): Json<SimpleCommandReq>,
) -> ApiResult<Json<serde_json::Value>> {
    match body.command.as_str() {
        "next" => state
            .next_slide()
            .await
            .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?,
        "prev" => state
            .prev_slide()
            .await
            .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?,
        "next_stanza" => state
            .step_stanza(true)
            .await
            .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?,
        "prev_stanza" => state
            .step_stanza(false)
            .await
            .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?,
        "blank" => state.toggle_blank().await,
        "logo" => state.present_logo().await,
        "theme_only" => state.toggle_theme_only().await,
        "close" => state.close_presentation().await,
        other => return Err(api_err(StatusCode::BAD_REQUEST, format!("Unknown command {other}"))),
    }
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct AuxReq {
    asset_url: Option<String>,
    kind: Option<MediaKind>,
    #[serde(default = "d_true")]
    fit_contain: bool,
    caption: Option<String>,
}

async fn post_aux_media(
    State(state): State<Arc<AppState>>,
    Json(body): Json<AuxReq>,
) -> Json<serde_json::Value> {
    state
        .set_aux_media(body.asset_url, body.kind, body.fit_contain, body.caption)
        .await;
    Json(json!({ "ok": true }))
}

async fn delete_aux(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    state.close_aux().await;
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
struct AuxCtrlReq {
    command: AuxControlCmd,
}

async fn post_aux_control(
    State(state): State<Arc<AppState>>,
    Json(body): Json<AuxCtrlReq>,
) -> Json<serde_json::Value> {
    state.control_aux(body.command).await;
    Json(json!({ "ok": true }))
}

#[derive(Deserialize)]
struct TransposeReq {
    steps: i8,
    base_chords: Option<String>,
}

async fn post_stage_transpose(
    State(state): State<Arc<AppState>>,
    Json(body): Json<TransposeReq>,
) -> Json<serde_json::Value> {
    {
        let mut snap = state.snapshot.write().await;
        snap.stage.transpose_steps = body.steps;
        if let Some(raw) = body.base_chords {
            snap.stage.live_chord_text = Some(transpose_chord_text(&raw, body.steps, None));
        }
    }
    state.broadcast_snapshot().await;
    Json(json!({ "ok": true }))
}

// ---- Media & OBS ----

fn collect_backgrounds_list(dir: &Path) -> Vec<String> {
    let mut set = std::collections::BTreeSet::new();
    for e in fs::read_dir(dir).ok().into_iter().flatten().flatten() {
        if e.path().is_file()
            && let Some(name) = e.file_name().into_string().ok()
        {
            set.insert(name);
        }
    }
    set.into_iter().collect()
}

async fn get_backgrounds(State(state): State<Arc<AppState>>) -> Json<Vec<String>> {
    Json(collect_backgrounds_list(&state.paths.backgrounds_dir))
}

async fn delete_background(
    State(state): State<Arc<AppState>>,
    AxumPath(name): AxumPath<String>,
) -> ApiResult<Json<serde_json::Value>> {
    let p = safe_join_canonical(&state.paths.backgrounds_dir, &name)
        .map_err(|c| api_err(c, "Invalid file path"))?;
    fs::remove_file(p).map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(json!({ "ok": true })))
}

async fn put_obs(
    State(state): State<Arc<AppState>>,
    Json(obs): Json<ObsSettings>,
) -> ApiResult<Json<ObsSettings>> {
    state
        .update_obs_settings(obs)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let saved = state.config.read().await.obs.clone();
    Ok(Json(saved))
}

#[derive(Deserialize)]
struct ObsTestReq {
    scene_name: String,
}

async fn post_obs_test(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ObsTestReq>,
) -> ApiResult<Json<serde_json::Value>> {
    let mut obs = state.config.read().await.obs.clone();
    obs.obs_ws_enabled = true;
    trigger_obs_scene(&obs, &body.scene_name)
        .await
        .map_err(|e| api_err(StatusCode::BAD_GATEWAY, e))?;
    Ok(Json(json!({ "ok": true })))
}

// ---- Native Desktop Window Controls ----

#[derive(Deserialize)]
struct WindowActionReq {
    kind: NativeWindowKind,
    monitor_index: Option<usize>,
    fullscreen: Option<bool>,
    backend_url: Option<String>,
}

async fn get_windows_status(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    let monitors = state.monitors.read().await.clone();
    Json(json!({
        "native_ui": state.is_native_ui(),
        "monitors": monitors
    }))
}

async fn post_window_open(
    State(state): State<Arc<AppState>>,
    Json(body): Json<WindowActionReq>,
) -> Json<serde_json::Value> {
    let opened_native = state
        .request_open_window_with_backend(
            body.kind,
            body.monitor_index,
            body.fullscreen,
            body.backend_url.as_deref(),
        )
        .await;
    let url = state.window_url_with_backend(body.kind, body.backend_url.as_deref());
    Json(json!({
        "ok": true,
        "mode": if opened_native { "native" } else { "browser" },
        "url": url
    }))
}

async fn post_window_close(
    State(state): State<Arc<AppState>>,
    Json(body): Json<WindowActionReq>,
) -> Json<serde_json::Value> {
    state.request_close_window(body.kind);
    Json(json!({ "ok": true }))
}

async fn post_window_toggle_fullscreen(
    State(state): State<Arc<AppState>>,
    Json(body): Json<WindowActionReq>,
) -> Json<serde_json::Value> {
    state.request_toggle_fullscreen(body.kind);
    Json(json!({ "ok": true }))
}

// ---- Phone Remote QR & PIN Auth ----

#[derive(Serialize)]
struct RemoteInfoResponse {
    lan_ip: String,
    port: u16,
    remote_url: String,
    operator_url: String,
    broadcast_url: String,
    overlay_url: String,
    obs_url: String,
    obs_local_url: String,
    obs_verse_url: String,
    obs_song_url: String,
    require_pin: bool,
    version1_id: i64,
    qr_svg: String,
}

fn deserialize_bool_flag<'de, D>(deserializer: D) -> Result<bool, D::Error>
where
    D: serde::Deserializer<'de>,
{
    let raw = String::deserialize(deserializer)?;
    match raw.trim().to_ascii_lowercase().as_str() {
        "0" | "false" | "no" | "off" => Ok(false),
        "1" | "true" | "yes" | "on" | "" => Ok(true),
        other => Err(serde::de::Error::custom(format!(
            "invalid boolean flag `{other}`"
        ))),
    }
}

#[derive(Deserialize)]
struct RemoteInfoQuery {
    #[serde(default = "d_true", deserialize_with = "deserialize_bool_flag")]
    qr: bool,
    #[serde(default)]
    target: Option<String>,
}

async fn get_remote_info(
    State(state): State<Arc<AppState>>,
    Query(q): Query<RemoteInfoQuery>,
) -> ApiResult<Json<RemoteInfoResponse>> {
    let cfg = state.config.read().await.clone();
    let ip = cached_lan_ip().to_string();
    let port = state.bound_port.load(std::sync::atomic::Ordering::Relaxed);
    let remote_url = format!("http://{ip}:{port}/remote");
    let operator_url = format!("http://{ip}:{port}/operator");
    let broadcast_url = format!("http://{ip}:{port}/?mode=broadcast");
    let overlay_url = format!("http://{ip}:{port}/overlay");
    let obs_url = format!("http://{ip}:{port}/obs");
    let obs_local_url = format!("http://127.0.0.1:{port}/obs");
    let obs_verse_url = format!("http://127.0.0.1:{port}/obs?only=verse");
    let obs_song_url = format!("http://127.0.0.1:{port}/obs?only=song");
    let stageview_url = format!("http://{ip}:{port}/stageview");
    let qr_target = match q.target.as_deref() {
        Some("operator") => &operator_url,
        Some("broadcast") => &broadcast_url,
        Some("overlay") => &overlay_url,
        Some("obs") => &obs_url,
        Some("stageview") => &stageview_url,
        _ => &remote_url,
    };
    let qr_svg = if q.qr {
        let code = qrcode::QrCode::new(qr_target.as_bytes())
            .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
        code.render::<qrcode::render::svg::Color>()
            .min_dimensions(180, 180)
            .dark_color(qrcode::render::svg::Color("#111827"))
            .light_color(qrcode::render::svg::Color("#ffffff"))
            .build()
    } else {
        String::new()
    };
    Ok(Json(RemoteInfoResponse {
        lan_ip: ip,
        port,
        remote_url,
        operator_url,
        broadcast_url,
        overlay_url,
        obs_url,
        obs_local_url,
        obs_verse_url,
        obs_song_url,
        require_pin: cfg.remote.require_pin,
        version1_id: cfg.version1_id,
        qr_svg,
    }))
}

#[derive(Deserialize)]
struct PinAuthReq {
    pin: String,
}

async fn post_remote_auth(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PinAuthReq>,
) -> ApiResult<Json<serde_json::Value>> {
    let cfg = state.config.read().await.clone();
    if !cfg.remote.require_pin || body.pin.trim() == cfg.remote.pin {
        let token = Uuid::new_v4().to_string();
        state.remote_tokens.write().await.insert(token.clone());
        Ok(Json(json!({ "ok": true, "token": token })))
    } else {
        Err(api_err(StatusCode::UNAUTHORIZED, "Incorrect pairing PIN"))
    }
}

// ---- Voice Detection Handlers ----

async fn get_voice_devices() -> ApiResult<Json<Vec<vv_voice::AudioDeviceInfo>>> {
    let devs = list_input_devices().map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    Ok(Json(devs))
}

async fn post_voice_start(
    State(state): State<Arc<AppState>>,
    body: Option<Json<VoiceSettings>>,
) -> ApiResult<Json<serde_json::Value>> {
    let device = state
        .start_voice_listener(body.map(|b| b.0))
        .await
        .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    Ok(Json(json!({ "ok": true, "device": device })))
}

async fn post_voice_stop(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    state.stop_voice_listener().await;
    Json(json!({ "ok": true }))
}

async fn post_voice_ingest(
    State(state): State<Arc<AppState>>,
    Json(body): Json<TextReq>,
) -> ApiResult<Json<serde_json::Value>> {
    state
        .ingest_transcript(body.text)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let cands = state.snapshot.read().await.voice.candidates.clone();
    Ok(Json(json!({ "ok": true, "candidates": cands })))
}

async fn post_voice_accept(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
) -> ApiResult<Json<serde_json::Value>> {
    state
        .accept_voice_candidate(&id)
        .await
        .map_err(|e| api_err(StatusCode::BAD_REQUEST, e))?;
    Ok(Json(json!({ "ok": true })))
}

async fn post_voice_dismiss(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
) -> Json<serde_json::Value> {
    state.dismiss_voice_candidate(&id).await;
    Json(json!({ "ok": true }))
}

async fn post_voice_clear(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    {
        let mut snap = state.snapshot.write().await;
        snap.voice.candidates.clear();
        snap.voice.last_transcript.clear();
    }
    state.broadcast_snapshot().await;
    Json(json!({ "ok": true }))
}

#[cfg(test)]
mod tests {
    use axum::body::Body;
    use axum::http::Request;
    use rusqlite::params;
    use tower::ServiceExt;
    use vv_db::{AppPaths, LibraryDb};

    use super::*;

    fn test_state() -> Arc<AppState> {
        let dir = std::env::temp_dir().join(format!("vv-srv-test-{}", Uuid::new_v4()));
        let paths = AppPaths::from_root(&dir);
        let db = LibraryDb::open_in_memory().unwrap();
        let vid = db
            .upsert_bible_version("KJV", "kjv.db", "Cabin", "PD", true, &[])
            .unwrap();
        db.with_conn(|c| {
            c.execute(
                "INSERT INTO bible_verses(version_id, book, chapter, verse, word) VALUES (?1, 43, 3, 16, ?2)",
                params![vid, "For God so loved the world"],
            )?;
            Ok(())
        })
        .unwrap();
        let mut s = AppState::new(db, paths, dir).unwrap();
        {
            let arc_mut = Arc::get_mut(&mut s).unwrap();
            arc_mut.config.get_mut().version1_id = vid;
        }
        s
    }

    #[tokio::test]
    async fn api_remote_pin_and_voice_ingest_flow() {
        let state = test_state();
        let app = build_router(state.clone());

        // 1. Reject wrong PIN
        let bad = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/remote/auth")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"pin":"0000"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad.status(), StatusCode::UNAUTHORIZED);

        // 2. Accept default PIN 4829
        let ok_auth = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/remote/auth")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"pin":"4829"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ok_auth.status(), StatusCode::OK);

        // 3. Reject path traversal on media route
        let trav = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/media/backgrounds/..%2F..%2Fetc%2Fpasswd")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(trav.status(), StatusCode::BAD_REQUEST);

        // 4. Voice transcript ingest -> candidate -> accept -> legacy cmd 9 sees verse
        let ingest = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/voice/ingest")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"text":"open to john chapter 3 verse 16"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ingest.status(), StatusCode::OK);

        let cid = state.snapshot.read().await.voice.candidates[0].id.clone();
        state.accept_voice_candidate(&cid).await.unwrap();

        let leg9 = app
            .oneshot(
                Request::builder()
                    .uri("/index.html?command=9&value=0")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(leg9.status(), StatusCode::OK);
        let bytes = axum::body::to_bytes(leg9.into_body(), 65536).await.unwrap();
        let body_str = String::from_utf8(bytes.to_vec()).unwrap();
        assert!(body_str.contains("For God so loved the world"));

        // Ensure next_slide / prev_slide do not deadlock on RwLock guards
        state.next_slide().await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Verse { verse, .. } => assert_eq!(*verse, 17),
                other => panic!("Expected verse mode after next_slide, got {other:?}"),
            }
        }
        state.prev_slide().await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Verse { verse, .. } => assert_eq!(*verse, 16),
                other => panic!("Expected verse mode after prev_slide, got {other:?}"),
            }
        }
    }

    #[tokio::test]
    async fn song_stanza_auto_split_and_live_presenter_customization() {
        let state = test_state();
        let song = SongRecord {
            id: 0,
            name: "Amazing Grace".to_string(),
            title2: String::new(),
            category: "English".to_string(),
            subcat: "1".to_string(),
            font: "Cabin".to_string(),
            font2: "Baloo Thambi".to_string(),
            lyrics: "Amazing grace how sweet the sound\nThat saved a wretch like me\nI once was lost but now am found\nWas blind but now I see\n\nTwas grace that taught my heart to fear\nAnd grace my fears relieved".to_string(),
            lyrics2: "அதிசய கிருபை\nஎன்னை இரட்சித்ததே\n\nஎன் பயத்தை நீக்கின\nதேவ கிருபையே".to_string(),
            slideseq: String::new(),
            key: "G".to_string(),
            tags: String::new(),
            copy: "John Newton".to_string(),
            notes: String::new(),
            yvideo: String::new(),
            bkgndfname: String::new(),
            timestamp: String::new(),
            rating: 0,
            chordsavailable: false,
            usagecount: 0,
        };
        let sid = state.db.upsert_song(&song).unwrap();

        // Present slide 0 with default stanza-wise splitting -> 2 stanzas
        state.present_song_slide(sid, 0).await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Lyrics {
                    total_slides,
                    primary,
                    secondary,
                    show_title_header,
                    show_slide_counter,
                    ..
                } => {
                    assert_eq!(*total_slides, 2);
                    assert!(primary.contains("Amazing grace"));
                    assert!(primary.contains("Was blind but now I see"));
                    assert!(secondary.is_some());
                    assert!(!show_title_header);
                    assert!(!show_slide_counter);
                }
                other => panic!("Expected lyrics mode, got {other:?}"),
            }
        }

        // Customize presenter live: 2 lines/slide, AllSlides title, slide counter on, secondary off
        let mut cfg = state.config.read().await.clone();
        cfg.lyrics_lines_per_slide = 2;
        cfg.lyrics_title_mode = vv_core::LyricsTitleMode::AllSlides;
        cfg.lyrics_show_slide_counter = true;
        cfg.lyrics_show_secondary = false;
        state.save_and_sync_config(cfg).await.unwrap();

        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Lyrics {
                    total_slides,
                    primary,
                    secondary,
                    show_title_header,
                    show_slide_counter,
                    ..
                } => {
                    // 4-line stanza splits into 2, plus 2-line stanza = 3 slides
                    assert_eq!(*total_slides, 3);
                    assert_eq!(primary.lines().count(), 2);
                    assert!(secondary.is_none());
                    assert!(*show_title_header);
                    assert!(*show_slide_counter);
                }
                other => panic!("Expected live refreshed lyrics mode, got {other:?}"),
            }
        }
    }

    #[tokio::test]
    async fn voice_song_recognition_ingest_and_accept_presents_lyrics() {
        let state = test_state();
        let app = build_router(state.clone());
        let song = SongRecord {
            id: 0,
            name: "Amazing Grace".to_string(),
            title2: "அதிசய கிருபை".to_string(),
            category: "Hymns".to_string(),
            subcat: "45".to_string(),
            font: "Cabin".to_string(),
            font2: "Baloo Thambi".to_string(),
            lyrics: "[Verse 1]\nAmazing grace how sweet the sound\nThat saved a wretch like me\n\n[Chorus]\nMy chains are gone I've been set free".to_string(),
            lyrics2: String::new(),
            slideseq: String::new(),
            key: "G".to_string(),
            tags: String::new(),
            copy: "John Newton".to_string(),
            notes: String::new(),
            yvideo: String::new(),
            bkgndfname: String::new(),
            timestamp: String::new(),
            rating: 0,
            chordsavailable: false,
            usagecount: 0,
        };
        let sid = state.db.upsert_song(&song).unwrap();

        let ingest = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/voice/ingest")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"text":"Let's sing Amazing Grace"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ingest.status(), StatusCode::OK);
        let bytes = axum::body::to_bytes(ingest.into_body(), 65536).await.unwrap();
        let payload: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
        let cands = payload["candidates"].as_array().unwrap();
        assert!(!cands.is_empty());
        assert_eq!(cands[0]["kind"], "song");
        assert_eq!(cands[0]["song_id"], sid);
        let cid = cands[0]["id"].as_str().unwrap().to_string();

        let accept = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/voice/candidates/{cid}/accept"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(accept.status(), StatusCode::OK);

        let snap = state.snapshot.read().await;
        assert!(snap.presentation.is_live);
        match &snap.presentation.mode {
            vv_core::PresentationMode::Lyrics {
                song_id,
                title,
                stanza_label,
                ..
            } => {
                assert_eq!(*song_id, sid);
                assert_eq!(title, "Amazing Grace");
                assert_eq!(stanza_label.as_deref(), Some("Verse 1"));
            }
            other => panic!("Expected Lyrics mode, got {other:?}"),
        }
        assert_eq!(state.db.get_song(sid).unwrap().unwrap().usagecount, 1);
    }

    #[tokio::test]
    async fn song_title_intro_copyright_and_slideseq_repeat_with_split() {
        let state = test_state();
        let app = build_router(state.clone());
        let song = SongRecord {
            id: 0,
            name: "How Great Is Our God".to_string(),
            title2: "நம் தேவன் பெரியவர்".to_string(),
            category: "Worship".to_string(),
            subcat: "10".to_string(),
            font: "Cabin".to_string(),
            font2: "Baloo Thambi".to_string(),
            lyrics: "[Verse 1]\nV1 L1\nV1 L2\n\n[Chorus]\nC L1\nC L2\nC L3".to_string(),
            lyrics2: String::new(),
            slideseq: "1,2,1".to_string(),
            key: "A".to_string(),
            tags: String::new(),
            copy: "Chris Tomlin".to_string(),
            notes: String::new(),
            yvideo: String::new(),
            bkgndfname: String::new(),
            timestamp: String::new(),
            rating: 0,
            chordsavailable: false,
            usagecount: 0,
        };
        let sid = state.db.upsert_song(&song).unwrap();

        let mut cfg = state.config.read().await.clone();
        cfg.lyrics_lines_per_slide = 2;
        cfg.lyrics_show_title_intro = true;
        cfg.lyrics_show_copyright_footer = false;
        cfg.lyrics_title_mode = vv_core::LyricsTitleMode::FirstSlide;
        state.save_and_sync_config(cfg).await.unwrap();

        let resp = app
            .oneshot(
                Request::builder()
                    .uri(format!("/api/songs/{sid}/slides"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        let bytes = axum::body::to_bytes(resp.into_body(), 65536).await.unwrap();
        let slides: Vec<vv_core::SongSlidePair> = serde_json::from_slice(&bytes).unwrap();
        // Title Intro (1) + Verse 1 (1) + Chorus (2 chunks) + Verse 1 repeat (1) = 5 slides
        assert_eq!(slides.len(), 5);
        assert!(slides[0].is_title_slide);
        assert_eq!(slides[0].stanza_label.as_deref(), Some("Title"));
        assert_eq!(slides[0].primary, "How Great Is Our God");
        assert_eq!(slides[2].stanza_label.as_deref(), Some("Chorus"));
        assert_eq!(slides[3].stanza_label.as_deref(), Some("Chorus"));
        assert_eq!(slides[4].stanza_label.as_deref(), Some("Verse 1"));

        state.present_song_slide(sid, 0).await.unwrap();
        let snap = state.snapshot.read().await;
        match &snap.presentation.mode {
            vv_core::PresentationMode::Lyrics {
                is_title_slide,
                show_title_header,
                show_copyright_footer,
                stanza_label,
                ..
            } => {
                assert!(*is_title_slide);
                assert!(!show_title_header);
                assert!(!show_copyright_footer);
                assert_eq!(stanza_label.as_deref(), Some("Title"));
            }
            other => panic!("Expected Lyrics mode, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn put_obs_persists_style_custom_presets_and_updates_snapshot() {
        let state = test_state();
        let app = build_router(state.clone());

        let mut obs = ObsSettings {
            position: vv_core::ObsPosition::BottomLeft,
            ..ObsSettings::default()
        };
        obs.style.preset_id = "frosted-glass".to_string();
        obs.style.variant = vv_core::ObsCardVariant::GlassCard;
        obs.style.animation = vv_core::ObsAnimationKind::Fade;
        obs.style.max_width_pct = 150; // should normalize down to 100
        obs.style.edge_margin_px = 4; // should normalize up to 12
        obs.style.backdrop_blur_px = 20;
        obs.custom_presets.push(vv_core::ObsPreset {
            id: "custom-1".to_string(),
            name: "Sunday Morning".to_string(),
            description: "Custom frosted lower left".to_string(),
            position: vv_core::ObsPosition::BottomLeft,
            style: obs.style.clone(),
        });

        let body = serde_json::to_string(&obs).unwrap();
        let resp = app
            .oneshot(
                Request::builder()
                    .method("PUT")
                    .uri("/api/obs")
                    .header("content-type", "application/json")
                    .body(Body::from(body))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        let bytes = axum::body::to_bytes(resp.into_body(), 65536).await.unwrap();
        let returned: ObsSettings = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(returned.position, vv_core::ObsPosition::BottomLeft);
        assert_eq!(returned.style.variant, vv_core::ObsCardVariant::GlassCard);
        assert_eq!(returned.style.max_width_pct, 100);
        assert_eq!(returned.style.edge_margin_px, 12);
        assert_eq!(returned.custom_presets.len(), 1);
        assert_eq!(returned.custom_presets[0].style.max_width_pct, 100);

        let snap_obs = state.snapshot.read().await.obs.clone();
        assert_eq!(snap_obs.position, vv_core::ObsPosition::BottomLeft);
        assert_eq!(snap_obs.style.preset_id, "frosted-glass");
        assert_eq!(snap_obs.custom_presets.len(), 1);

        let loaded_cfg = vv_db::load_config(&state.paths).unwrap();
        assert_eq!(loaded_cfg.obs.position, vv_core::ObsPosition::BottomLeft);
        assert_eq!(loaded_cfg.obs.style.backdrop_blur_px, 20);
        assert_eq!(loaded_cfg.obs.custom_presets.len(), 1);
    }

    #[tokio::test]
    async fn separate_song_presentation_and_obs_song_profile_work_independently() {
        let state = test_state();
        let app = build_router(state.clone());

        let song = SongRecord {
            id: 0,
            name: "Way Maker".to_string(),
            title2: String::new(),
            category: "Worship".to_string(),
            subcat: String::new(),
            font: "Cabin".to_string(),
            font2: String::new(),
            lyrics: "[Chorus]\nYou are here\nMoving in our midst".to_string(),
            lyrics2: String::new(),
            slideseq: String::new(),
            key: "E".to_string(),
            tags: String::new(),
            copy: "Sinach".to_string(),
            notes: String::new(),
            yvideo: String::new(),
            bkgndfname: String::new(),
            timestamp: String::new(),
            rating: 0,
            chordsavailable: false,
            usagecount: 0,
        };
        let sid = state.db.upsert_song(&song).unwrap();

        let mut cfg = state.config.read().await.clone();
        cfg.background_asset = Some("verse_bg.jpg".to_string());
        cfg.text1_color = "#ffffff".to_string();
        cfg.song_visuals_separate = true;
        cfg.song_background_asset = Some("worship_bg.mp4".to_string());
        cfg.song_is_video_background = true;
        cfg.song_text1_color = "#fef08a".to_string();
        cfg.active_verse_theme = 0;
        cfg.active_lyrics_theme = 1;
        state.save_and_sync_config(cfg).await.unwrap();

        // Verse presentation uses Verse visuals + theme
        state.present_verse(43, 3, 16).await.unwrap();
        {
            let snap = state.snapshot.read().await;
            assert_eq!(
                snap.presentation.background_url.as_deref(),
                Some("/media/backgrounds/verse_bg.jpg")
            );
            assert!(!snap.presentation.is_video_background);
            assert_eq!(snap.presentation.text1_color, "#ffffff");
        }

        // Song presentation switches independently to Song visuals + theme
        state.present_song_slide(sid, 0).await.unwrap();
        {
            let snap = state.snapshot.read().await;
            assert_eq!(
                snap.presentation.background_url.as_deref(),
                Some("/media/backgrounds/worship_bg.mp4")
            );
            assert!(snap.presentation.is_video_background);
            assert_eq!(snap.presentation.text1_color, "#fef08a");
        }

        // OBS PUT preserves separate Verse vs Song profiles + /api/remote/info returns filter URLs
        let mut obs = ObsSettings {
            position: vv_core::ObsPosition::TopLeft,
            song_separate: true,
            song_position: vv_core::ObsPosition::BottomThird,
            song_show_secondary: false,
            ..ObsSettings::default()
        };
        obs.song_style.preset_id = "frosted_glass".to_string();
        state.update_obs_settings(obs).await.unwrap();

        let ri_resp = app
            .oneshot(
                Request::builder()
                    .uri("/api/remote/info")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ri_resp.status(), StatusCode::OK);
        let ri_bytes = axum::body::to_bytes(ri_resp.into_body(), 65536).await.unwrap();
        let ri_json: serde_json::Value = serde_json::from_slice(&ri_bytes).unwrap();
        assert!(ri_json["obs_verse_url"].as_str().unwrap().ends_with("/obs?only=verse"));
        assert!(ri_json["obs_song_url"].as_str().unwrap().ends_with("/obs?only=song"));
    }

    #[tokio::test]
    async fn obs_two_line_subpaging_steps_indep_of_stageview() {
        let state = test_state();
        let song = SongRecord {
            id: 0,
            name: "Subpaging Song".to_string(),
            title2: String::new(),
            category: "Tamil".to_string(),
            subcat: String::new(),
            font: "Baloo Thambi".to_string(),
            font2: String::new(),
            lyrics: "[Verse 1]\nLine 1\nLine 2\nLine 3\nLine 4\n\n[Chorus]\nHoly is the Lord\nWorthy of all praise\nForever You reign".to_string(),
            lyrics2: "Trans 1\nTrans 2\nTrans 3\nTrans 4\n\nCh T1\nCh T2\nCh T3".to_string(),
            slideseq: String::new(),
            key: "C".to_string(),
            tags: String::new(),
            copy: String::new(),
            notes: String::new(),
            yvideo: String::new(),
            bkgndfname: String::new(),
            timestamp: String::new(),
            rating: 0,
            chordsavailable: false,
            usagecount: 0,
        };
        let sid = state.db.upsert_song(&song).unwrap();

        // Verse 1 has 4 lines -> 1 full stanza slide (Stageview), 2 OBS 2-line chunks
        state.present_song_slide(sid, 0).await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Lyrics {
                    slide_idx,
                    primary,
                    obs_primary,
                    obs_sub_index,
                    obs_sub_count,
                    ..
                } => {
                    assert_eq!(*slide_idx, 0);
                    assert_eq!(primary.lines().count(), 4);
                    assert_eq!(obs_primary, "Line 1\nLine 2");
                    assert_eq!(*obs_sub_index, 0);
                    assert_eq!(*obs_sub_count, 2);
                }
                other => panic!("Expected lyrics mode, got {other:?}"),
            }
        }

        // Next stays on slide_idx 0 for Stageview, advances OBS to lines 3-4
        state.next_slide().await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Lyrics {
                    slide_idx,
                    primary,
                    obs_primary,
                    obs_sub_index,
                    obs_sub_count,
                    ..
                } => {
                    assert_eq!(*slide_idx, 0);
                    assert_eq!(primary.lines().count(), 4);
                    assert_eq!(obs_primary, "Line 3\nLine 4");
                    assert_eq!(*obs_sub_index, 1);
                    assert_eq!(*obs_sub_count, 2);
                }
                other => panic!("Expected lyrics mode, got {other:?}"),
            }
        }

        // Next again moves to Chorus (slide_idx 1, sub 0)
        state.next_slide().await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Lyrics {
                    slide_idx,
                    obs_primary,
                    obs_sub_index,
                    obs_sub_count,
                    ..
                } => {
                    assert_eq!(*slide_idx, 1);
                    assert_eq!(obs_primary, "Holy is the Lord\nWorthy of all praise");
                    assert_eq!(*obs_sub_index, 0);
                    assert_eq!(*obs_sub_count, 2);
                }
                other => panic!("Expected lyrics mode, got {other:?}"),
            }
        }

        // Prev from slide_idx 1 sub 0 lands back on slide_idx 0 sub 1 (Line 3/4)
        state.prev_slide().await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Lyrics {
                    slide_idx,
                    obs_primary,
                    obs_sub_index,
                    ..
                } => {
                    assert_eq!(*slide_idx, 0);
                    assert_eq!(obs_primary, "Line 3\nLine 4");
                    assert_eq!(*obs_sub_index, 1);
                }
                other => panic!("Expected lyrics mode, got {other:?}"),
            }
        }

        // SelectSongSubSlide jumps to sub 0 directly; NextStanza jumps to slide_idx 1
        state.select_song_sub_slide(0).await.unwrap();
        state.step_stanza(true).await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Lyrics {
                    slide_idx,
                    obs_sub_index,
                    ..
                } => {
                    assert_eq!(*slide_idx, 1);
                    assert_eq!(*obs_sub_index, 0);
                }
                other => panic!("Expected lyrics mode, got {other:?}"),
            }
        }
    }

    #[tokio::test]
    async fn two_verses_per_slide_steps_by_two_and_back_cleanly() {
        let state = test_state();
        let vid = state
            .db
            .upsert_bible_version("English KJV", "kjv.db", "Cabin", "PD", true, &[])
            .unwrap();
        state
            .db
            .with_conn(|conn| {
                for v in 1..=5 {
                    conn.execute(
                        "INSERT INTO bible_verses(version_id, book, chapter, verse, word) VALUES (?1, 43, 3, ?2, ?3)",
                        rusqlite::params![vid, v, format!("Verse text {v}")],
                    )?;
                }
                Ok(())
            })
            .unwrap();

        let mut cfg = state.config.read().await.clone();
        cfg.version1_id = vid;
        cfg.two_verses_per_slide = true;
        state.save_and_sync_config(cfg).await.unwrap();

        state.present_verse(43, 3, 1).await.unwrap();
        state.next_slide().await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Verse { verse, ref_text, .. } => {
                    assert_eq!(*verse, 3);
                    assert!(ref_text.contains("3:3-4"));
                }
                other => panic!("Expected Verse 3:3-4, got {other:?}"),
            }
        }

        state.next_slide().await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Verse { verse, .. } => assert_eq!(*verse, 5),
                other => panic!("Expected Verse 5, got {other:?}"),
            }
        }

        state.prev_slide().await.unwrap();
        {
            let snap = state.snapshot.read().await;
            match &snap.presentation.mode {
                vv_core::PresentationMode::Verse { verse, .. } => assert_eq!(*verse, 3),
                other => panic!("Expected back on Verse 3, got {other:?}"),
            }
        }
    }

    #[tokio::test]
    async fn put_schedule_broadcasts_schedule_updated_ws_event() {
        let state = test_state();
        let app = build_router(state.clone());
        let mut rx = state.tx.subscribe();

        let items = vec![ScheduleItem::Verse {
            id: "sch-1".to_string(),
            book: 43,
            chapter: 3,
            verse: 16,
            label: "John 3:16".to_string(),
        }];
        let resp = app
            .oneshot(
                Request::builder()
                    .method("PUT")
                    .uri("/api/schedule")
                    .header("content-type", "application/json")
                    .body(Body::from(serde_json::to_string(&items).unwrap()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);

        match rx.try_recv().unwrap() {
            vv_core::WsServerEvent::ScheduleUpdated { schedule } => {
                assert_eq!(schedule.len(), 1);
            }
            other => panic!("Expected ScheduleUpdated, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn bootstrap_suggest_and_tamil_transliterate_work() {
        let state = test_state();
        let app = build_router(state.clone());

        let song = SongRecord {
            id: 0,
            name: "En Yesuve".to_string(),
            title2: "என் இயேசுவே".to_string(),
            category: "Tamil".to_string(),
            subcat: "1".to_string(),
            font: "Baloo Thambi".to_string(),
            font2: "Cabin".to_string(),
            lyrics: "என் இயேசுவே".to_string(),
            lyrics2: String::new(),
            slideseq: String::new(),
            key: "C".to_string(),
            tags: String::new(),
            copy: String::new(),
            notes: String::new(),
            yvideo: String::new(),
            bkgndfname: String::new(),
            timestamp: String::new(),
            rating: 0,
            chordsavailable: false,
            usagecount: 0,
        };
        state.db.upsert_song(&song).unwrap();

        let boot_resp = app
            .clone()
            .oneshot(Request::builder().uri("/api/bootstrap").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(boot_resp.status(), StatusCode::OK);
        let boot_bytes = axum::body::to_bytes(boot_resp.into_body(), 65536).await.unwrap();
        let boot_json: serde_json::Value = serde_json::from_slice(&boot_bytes).unwrap();
        assert!(boot_json["bibles"].is_array());
        assert!(boot_json["categories"].is_array());
        assert!(boot_json["remote_basic"]["obs_local_url"].as_str().is_some());

        let sug_resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/songs/suggest?q=en%20yesu")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(sug_resp.status(), StatusCode::OK);
        let sug_bytes = axum::body::to_bytes(sug_resp.into_body(), 65536).await.unwrap();
        let sug_json: Vec<String> = serde_json::from_slice(&sug_bytes).unwrap();
        assert_eq!(sug_json, vec!["En Yesuve".to_string()]);

        let tr_resp = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/songs/transliterate")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"text":"என் இயேசுவே"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(tr_resp.status(), StatusCode::OK);
        let tr_bytes = axum::body::to_bytes(tr_resp.into_body(), 65536).await.unwrap();
        let tr_json: serde_json::Value = serde_json::from_slice(&tr_bytes).unwrap();
        assert_eq!(tr_json["text"].as_str().unwrap(), "en iyaesuvae");
    }
}
