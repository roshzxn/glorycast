use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::Ordering;
use std::sync::{Arc, RwLock};

use axum::extract::ws::{Message, WebSocket};
use axum::extract::{DefaultBodyLimit, Path as AxumPath, State, WebSocketUpgrade};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::broadcast;
use uuid::Uuid;

use vv_broadcast::BroadcastStore;
use vv_broadcast::html_export::build_standalone_html_bundle;
use vv_broadcast::models::{
    ContactTrigger, ContactTriggerAction, FontAsset, LayerPreset, LayerPresetKind, LogoAsset,
    LowerThirdTrigger, LowerThirdTriggerAction, OverlayPreset, ServerSnapshotMessage, ServerUrls,
    StudioState,
};
use vv_broadcast::presets::{
    apply_layer_preset_to_state, apply_preset_to_state, builtin_presets, merge_json_objects,
    normalize_theme, now_ms,
};

use crate::{AppState, cached_lan_ip, safe_join_canonical, serve_file_with_mime};

type ApiResult<T> = Result<T, (StatusCode, Json<Value>)>;

fn api_err(status: StatusCode, msg: impl ToString) -> (StatusCode, Json<Value>) {
    (status, Json(json!({ "error": msg.to_string() })))
}

fn sanitize_slug(raw: &str) -> String {
    let mut out = String::new();
    let mut prev_underscore = false;
    for ch in raw.trim().to_lowercase().chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch);
            prev_underscore = false;
        } else if !prev_underscore && !out.is_empty() {
            out.push('_');
            prev_underscore = true;
        }
    }
    while out.ends_with('_') {
        out.pop();
    }
    if out.is_empty() {
        format!("preset_{}", now_ms())
    } else {
        out
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportJob {
    pub id: String,
    pub status: String,
    pub output_path: String,
    pub mode: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Holds the Berachah broadcast overlay state, WebSocket broadcast channel, and WebM export jobs.
pub struct BroadcastContext {
    pub store: BroadcastStore,
    pub tx: broadcast::Sender<String>,
    pub export_jobs: RwLock<HashMap<String, ExportJob>>,
}

impl BroadcastContext {
    pub fn new(store: BroadcastStore) -> Self {
        let (tx, _) = broadcast::channel(64);
        Self {
            store,
            tx,
            export_jobs: RwLock::new(HashMap::new()),
        }
    }

    pub fn build_snapshot(&self, port: u16) -> ServerSnapshotMessage {
        self.build_snapshot_with_presets(port, true)
    }

    pub fn build_light_snapshot(&self, port: u16) -> ServerSnapshotMessage {
        self.build_snapshot_with_presets(port, false)
    }

    fn build_snapshot_with_presets(&self, port: u16, include_presets: bool) -> ServerSnapshotMessage {
        let lan_ip = cached_lan_ip();
        ServerSnapshotMessage {
            r#type: "snapshot".into(),
            server_now_ms: now_ms(),
            state: self.store.get_state(),
            presets: if include_presets {
                Some(self.store.get_all_presets())
            } else {
                None
            },
            layer_presets: if include_presets {
                Some(self.store.get_all_layer_presets())
            } else {
                None
            },
            urls: ServerUrls {
                local_base: format!("http://127.0.0.1:{}", port),
                lan_base: format!("http://{}:{}", lan_ip, port),
            },
        }
    }

    pub fn broadcast_snapshot(&self, port: u16) {
        if let Ok(payload) = serde_json::to_string(&self.build_light_snapshot(port)) {
            let _ = self.tx.send(payload);
        }
    }

    pub fn broadcast_full_snapshot(&self, port: u16) {
        if let Ok(payload) = serde_json::to_string(&self.build_snapshot(port)) {
            let _ = self.tx.send(payload);
        }
    }
}

fn current_port(state: &AppState) -> u16 {
    state.bound_port.load(Ordering::Relaxed)
}

/// Builds the `/api/broadcast/*` Axum router.
pub fn broadcast_api_router() -> Router<Arc<AppState>> {
    Router::new()
        .route("/health", get(get_health))
        .route("/state", get(get_state).put(put_state))
        .route("/ticker/toggle", post(post_ticker_toggle))
        .route("/banner/toggle", post(post_banner_toggle))
        .route("/lower-third/show", post(post_lt_show))
        .route("/lower-third/hide", post(post_lt_hide))
        .route("/contact/trigger", post(post_contact_trigger))
        .route("/panic-clear", post(post_panic_clear))
        .route("/presets", get(get_presets).post(post_create_preset))
        .route("/presets/apply", post(post_apply_preset))
        .route("/presets/import", post(post_import_presets))
        .route("/presets/{id}", put(put_custom_preset).delete(delete_custom_preset))
        .route("/layer-presets", get(get_layer_presets).post(post_create_layer_preset))
        .route("/layer-presets/apply", post(post_apply_layer_preset))
        .route(
            "/layer-presets/{id}",
            put(put_custom_layer_preset).delete(delete_custom_layer_preset),
        )
        .route("/logos", post(post_upload_logo))
        .route("/logos/{id}", delete(delete_logo))
        .route("/fonts", post(post_upload_font))
        .route("/fonts/{id}", delete(delete_font))
        .route("/local-fonts", get(get_local_fonts))
        .route("/local-fonts/import", post(post_import_local_font))
        .route("/export/html", post(post_export_html))
        .route("/export/webm", post(post_export_webm))
        .route("/export/webm/{jobId}", get(get_export_webm))
        .layer(DefaultBodyLimit::max(16 * 1024 * 1024))
}

pub async fn ws_broadcast_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
) -> Response {
    ws.on_upgrade(move |socket| handle_ws_socket(socket, state))
}

async fn handle_ws_socket(socket: WebSocket, state: Arc<AppState>) {
    let (mut sender, mut receiver) = socket.split();
    let port = current_port(&state);
    if let Ok(initial) = serde_json::to_string(&state.broadcast.build_snapshot(port))
        && sender.send(Message::Text(initial.into())).await.is_err()
    {
        return;
    }

    let mut rx = state.broadcast.tx.subscribe();
    let send_task = tokio::spawn(async move {
        while let Ok(msg) = rx.recv().await {
            if sender.send(Message::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    while let Some(Ok(msg)) = receiver.next().await {
        if matches!(msg, Message::Close(_)) {
            break;
        }
    }
    send_task.abort();
}

pub async fn serve_uploaded_logo(
    State(state): State<Arc<AppState>>,
    AxumPath(rel): AxumPath<String>,
) -> Response {
    match safe_join_canonical(&state.broadcast.store.logos_dir, &rel) {
        Ok(p) => serve_file_with_mime(&p, Some("public, max-age=86400")),
        Err(code) => (code, "Logo not found").into_response(),
    }
}

pub async fn serve_uploaded_font(
    State(state): State<Arc<AppState>>,
    AxumPath(rel): AxumPath<String>,
) -> Response {
    match safe_join_canonical(&state.broadcast.store.fonts_dir, &rel) {
        Ok(p) => serve_file_with_mime(&p, Some("public, max-age=86400")),
        Err(code) => (code, "Uploaded font not found").into_response(),
    }
}

async fn get_health() -> Json<Value> {
    Json(json!({ "ok": true, "serverNowMs": now_ms() }))
}

async fn get_state(State(state): State<Arc<AppState>>) -> Json<ServerSnapshotMessage> {
    Json(state.broadcast.build_snapshot(current_port(&state)))
}

async fn put_state(
    State(state): State<Arc<AppState>>,
    Json(patch): Json<Value>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let current = state.broadcast.store.get_state();
    let mut current_val =
        serde_json::to_value(&current).map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    merge_json_objects(&mut current_val, patch);
    let mut merged: StudioState = serde_json::from_value(current_val)
        .map_err(|e| api_err(StatusCode::BAD_REQUEST, format!("Invalid state payload: {e}")))?;
    merged.contact.r#loop = false;
    state
        .broadcast
        .store
        .set_state(merged)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_light_snapshot(port)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct TickerToggleBody {
    visible: Option<bool>,
}

async fn post_ticker_toggle(
    State(state): State<Arc<AppState>>,
    body: Option<Json<TickerToggleBody>>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut current = state.broadcast.store.get_state();
    let next_vis = body
        .and_then(|b| b.visible)
        .unwrap_or(!current.ticker.visible);
    current.ticker.visible = next_vis;
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_light_snapshot(port)))
}

async fn post_banner_toggle(
    State(state): State<Arc<AppState>>,
    body: Option<Json<TickerToggleBody>>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut current = state.broadcast.store.get_state();
    let next_vis = body
        .and_then(|b| b.visible)
        .unwrap_or(!current.banner.visible);
    current.banner.visible = next_vis;
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_light_snapshot(port)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LtShowBody {
    item_id: Option<String>,
    auto_hide_sec: Option<f64>,
}

async fn post_lt_show(
    State(state): State<Arc<AppState>>,
    body: Option<Json<LtShowBody>>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut current = state.broadcast.store.get_state();
    let req = body.map(|b| b.0).unwrap_or(LtShowBody {
        item_id: None,
        auto_hide_sec: None,
    });
    let item_id = req
        .item_id
        .filter(|s| !s.trim().is_empty())
        .or_else(|| current.lower_third.active_item_id.clone())
        .or_else(|| current.lower_third.items.first().map(|i| i.id.clone()))
        .unwrap_or_default();
    let auto_hide_sec = req
        .auto_hide_sec
        .unwrap_or(current.lower_third.auto_hide_sec)
        .max(0.0);

    current.lower_third.active_item_id = if item_id.is_empty() {
        None
    } else {
        Some(item_id.clone())
    };
    current.lower_third.visible = true;
    current.lower_third.auto_hide_sec = auto_hide_sec;
    current.lower_third.trigger = Some(LowerThirdTrigger {
        id: Uuid::new_v4().to_string(),
        item_id,
        started_at_ms: now_ms(),
        action: LowerThirdTriggerAction::Show,
        auto_hide_sec,
    });

    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_light_snapshot(port)))
}

async fn post_lt_hide(State(state): State<Arc<AppState>>) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut current = state.broadcast.store.get_state();
    current.lower_third.visible = false;
    current.lower_third.trigger = Some(LowerThirdTrigger {
        id: Uuid::new_v4().to_string(),
        item_id: current
            .lower_third
            .active_item_id
            .clone()
            .unwrap_or_default(),
        started_at_ms: now_ms(),
        action: LowerThirdTriggerAction::Hide,
        auto_hide_sec: 0.0,
    });
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_light_snapshot(port)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ContactTriggerBody {
    item_id: Option<String>,
    action: Option<String>,
}

async fn post_contact_trigger(
    State(state): State<Arc<AppState>>,
    body: Option<Json<ContactTriggerBody>>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut current = state.broadcast.store.get_state();
    let req = body.map(|b| b.0).unwrap_or(ContactTriggerBody {
        item_id: None,
        action: None,
    });
    let action = req.action.unwrap_or_else(|| "play".into());
    let item_id = req
        .item_id
        .filter(|s| !s.trim().is_empty())
        .or_else(|| current.contact.active_item_id.clone())
        .or_else(|| current.contact.items.first().map(|i| i.id.clone()))
        .unwrap_or_default();

    let existing = current.contact.trigger.clone();
    let next_trigger = match action.as_str() {
        "pause" => match existing {
            Some(mut tr) if tr.action == ContactTriggerAction::Play => {
                let total_ms = tr.in_duration_ms + tr.hold_duration_ms + tr.out_duration_ms;
                let elapsed_ms = (now_ms() - tr.started_at_ms).max(0) as f64;
                if elapsed_ms < total_ms {
                    tr.action = ContactTriggerAction::Pause;
                    tr.paused_elapsed_ms = Some(elapsed_ms);
                    Some(tr)
                } else {
                    None
                }
            }
            other => other,
        },
        "resume" => match existing {
            Some(mut tr) if tr.action == ContactTriggerAction::Pause => {
                let elapsed = tr.paused_elapsed_ms.unwrap_or(0.0) as i64;
                tr.action = ContactTriggerAction::Play;
                tr.started_at_ms = now_ms() - elapsed;
                tr.paused_elapsed_ms = None;
                Some(tr)
            }
            other => other,
        },
        "force_out" => existing.map(|mut tr| {
            tr.action = ContactTriggerAction::ForceOut;
            tr.force_out_at_ms = Some(now_ms());
            tr.paused_elapsed_ms = None;
            tr
        }),
        other => Some(ContactTrigger {
            trigger_id: Uuid::new_v4().to_string(),
            item_id: item_id.clone(),
            started_at_ms: now_ms(),
            in_duration_ms: current.contact.in_duration_ms,
            hold_duration_ms: current.contact.hold_duration_ms,
            out_duration_ms: current.contact.out_duration_ms,
            action: if other == "pin" {
                ContactTriggerAction::Pin
            } else {
                ContactTriggerAction::Play
            },
            paused_elapsed_ms: None,
            force_out_at_ms: None,
        }),
    };

    if !item_id.is_empty() {
        current.contact.active_item_id = Some(item_id);
    }
    current.contact.r#loop = false;
    current.contact.trigger = next_trigger;

    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

async fn post_panic_clear(
    State(state): State<Arc<AppState>>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut current = state.broadcast.store.get_state();
    let now = now_ms();
    current.ticker.visible = false;
    current.banner.visible = false;
    if current.lower_third.visible {
        current.lower_third.visible = false;
        current.lower_third.trigger = Some(LowerThirdTrigger {
            id: Uuid::new_v4().to_string(),
            item_id: current
                .lower_third
                .active_item_id
                .clone()
                .unwrap_or_default(),
            started_at_ms: now,
            action: LowerThirdTriggerAction::Hide,
            auto_hide_sec: 0.0,
        });
    } else {
        current.lower_third.visible = false;
        current.lower_third.trigger = None;
    }
    current.contact.trigger = current.contact.trigger.map(|mut tr| {
        tr.action = ContactTriggerAction::ForceOut;
        tr.force_out_at_ms = Some(now);
        tr.paused_elapsed_ms = None;
        tr
    });

    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

async fn get_presets(State(state): State<Arc<AppState>>) -> Json<Value> {
    Json(json!({ "presets": state.broadcast.store.get_all_presets() }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApplyPresetBody {
    preset_id: String,
}

async fn post_apply_preset(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ApplyPresetBody>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let preset = state
        .broadcast
        .store
        .get_all_presets()
        .into_iter()
        .find(|p| p.id == body.preset_id)
        .ok_or_else(|| {
            api_err(
                StatusCode::NOT_FOUND,
                format!("Preset \"{}\" not found", body.preset_id),
            )
        })?;
    let current = state.broadcast.store.get_state();
    let next = apply_preset_to_state(&current, &preset);
    state
        .broadcast
        .store
        .set_state(next)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SavePresetBody {
    name: String,
    description: Option<String>,
    theme: Option<Value>,
    ticker_patch: Option<Value>,
    lower_third_patch: Option<Value>,
    contact_patch: Option<Value>,
    contact_style_patch: Option<Value>,
}

async fn post_create_preset(
    State(state): State<Arc<AppState>>,
    Json(body): Json<SavePresetBody>,
) -> ApiResult<(StatusCode, Json<ServerSnapshotMessage>)> {
    let clean_name = body.name.trim().to_string();
    if clean_name.is_empty() {
        return Err(api_err(StatusCode::BAD_REQUEST, "Preset name is required"));
    }

    let all_existing = state.broadcast.store.get_all_presets();
    let base_id = sanitize_slug(&clean_name);
    let mut id = base_id.clone();
    let mut counter = 2;
    while all_existing.iter().any(|p| p.id == id) {
        id = format!("{}_{}", base_id, counter);
        counter += 1;
    }

    let mut current = state.broadcast.store.get_state();
    let theme = match body.theme {
        Some(val) => {
            normalize_theme(serde_json::from_value(val).unwrap_or_else(|_| current.theme.clone()))
        }
        None => current.theme.clone(),
    };

    let new_preset = OverlayPreset {
        id: id.clone(),
        name: clean_name,
        description: body
            .description
            .map(|d| d.trim().to_string())
            .filter(|d| !d.is_empty())
            .unwrap_or_else(|| "Custom broadcast preset".into()),
        is_builtin: false,
        theme,
        ticker_patch: body.ticker_patch.or_else(|| {
            Some(json!({
                "heightPx": current.ticker.height_px,
                "bottomOffsetPx": current.ticker.bottom_offset_px,
                "horizontalMarginPx": current.ticker.horizontal_margin_px,
                "entranceAnim": current.ticker.entrance_anim,
                "separator": current.ticker.separator,
                "showBadge": current.ticker.show_badge,
                "showLogoInBadge": current.ticker.show_logo_in_badge,
            }))
        }),
        lower_third_patch: body.lower_third_patch.or_else(|| {
            Some(json!({
                "layoutVariant": current.lower_third.layout_variant,
                "animation": current.lower_third.animation,
                "logoShape": current.lower_third.logo_shape,
                "logoGlow": current.lower_third.logo_glow,
                "logoEntrance": current.lower_third.logo_entrance,
                "position": current.lower_third.position,
            }))
        }),
        contact_patch: body.contact_patch.or_else(|| {
            Some(json!({
                "animation": current.contact.animation,
                "position": current.contact.position,
            }))
        }),
        contact_style_patch: body.contact_style_patch,
    };

    let mut custom = state.broadcast.store.get_custom_presets();
    custom.push(new_preset);
    state
        .broadcast
        .store
        .save_custom_presets(custom)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;

    current.active_preset_id = id;
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_full_snapshot(port);
    Ok((
        StatusCode::CREATED,
        Json(state.broadcast.build_snapshot(port)),
    ))
}

async fn put_custom_preset(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
    Json(body): Json<Value>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut custom = state.broadcast.store.get_custom_presets();
    let idx = custom.iter().position(|p| p.id == id).ok_or_else(|| {
        api_err(
            StatusCode::BAD_REQUEST,
            "Only custom presets can be modified or preset not found",
        )
    })?;

    let current = state.broadcast.store.get_state();
    let mut prev = custom[idx].clone();
    if let Some(name) = body.get("name").and_then(|v| v.as_str())
        && !name.trim().is_empty()
    {
        prev.name = name.trim().to_string();
    }
    if let Some(desc) = body.get("description").and_then(|v| v.as_str()) {
        prev.description = desc.trim().to_string();
    }
    if let Some(t) = body.get("theme") {
        if let Ok(parsed) = serde_json::from_value(t.clone()) {
            prev.theme = normalize_theme(parsed);
        }
    } else {
        prev.theme = normalize_theme(current.theme);
    }
    prev.is_builtin = false;
    custom[idx] = prev;

    state
        .broadcast
        .store
        .save_custom_presets(custom)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_full_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

async fn delete_custom_preset(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let custom = state.broadcast.store.get_custom_presets();
    if !custom.iter().any(|p| p.id == id) {
        return Err(api_err(StatusCode::NOT_FOUND, "Custom preset not found"));
    }
    let next: Vec<OverlayPreset> = custom.into_iter().filter(|p| p.id != id).collect();
    state
        .broadcast
        .store
        .save_custom_presets(next)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_full_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

async fn get_layer_presets(State(state): State<Arc<AppState>>) -> Json<Value> {
    Json(json!({ "layerPresets": state.broadcast.store.get_all_layer_presets() }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ApplyLayerPresetBody {
    preset_id: String,
}

async fn post_apply_layer_preset(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ApplyLayerPresetBody>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let preset = state
        .broadcast
        .store
        .get_all_layer_presets()
        .into_iter()
        .find(|p| p.id == body.preset_id)
        .ok_or_else(|| {
            api_err(
                StatusCode::NOT_FOUND,
                format!("Layer preset \"{}\" not found", body.preset_id),
            )
        })?;
    let current = state.broadcast.store.get_state();
    let next = apply_layer_preset_to_state(&current, &preset);
    state
        .broadcast
        .store
        .set_state(next)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveLayerPresetBody {
    layer: LayerPresetKind,
    name: String,
    description: Option<String>,
    patch: Option<Value>,
}

fn extract_layer_patch(state: &StudioState, layer: LayerPresetKind) -> Value {
    match layer {
        LayerPresetKind::Ticker => {
            let mut val = serde_json::to_value(&state.ticker).unwrap_or_default();
            if let Some(obj) = val.as_object_mut() {
                obj.remove("visible");
                obj.remove("items");
            }
            val
        }
        LayerPresetKind::LowerThird => {
            let mut val = serde_json::to_value(&state.lower_third).unwrap_or_default();
            if let Some(obj) = val.as_object_mut() {
                obj.remove("visible");
                obj.remove("items");
                obj.remove("activeItemId");
                obj.remove("trigger");
            }
            val
        }
        LayerPresetKind::Contact => {
            let mut val = serde_json::to_value(&state.contact).unwrap_or_default();
            if let Some(obj) = val.as_object_mut() {
                obj.remove("items");
                obj.remove("activeItemId");
                obj.remove("trigger");
                obj.remove("loop");
            }
            val
        }
        LayerPresetKind::Banner => {
            let mut val = serde_json::to_value(&state.banner).unwrap_or_default();
            if let Some(obj) = val.as_object_mut() {
                obj.remove("visible");
                obj.remove("items");
                obj.remove("activeItemId");
            }
            val
        }
    }
}

async fn post_create_layer_preset(
    State(state): State<Arc<AppState>>,
    Json(body): Json<SaveLayerPresetBody>,
) -> ApiResult<(StatusCode, Json<ServerSnapshotMessage>)> {
    let clean_name = body.name.trim().to_string();
    if clean_name.is_empty() {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Layer preset name is required",
        ));
    }

    let all_existing = state.broadcast.store.get_all_layer_presets();
    let prefix = match body.layer {
        LayerPresetKind::Ticker => "ticker",
        LayerPresetKind::LowerThird => "lt",
        LayerPresetKind::Contact => "contact",
        LayerPresetKind::Banner => "banner",
    };
    let base_id = format!("{}_{}", prefix, sanitize_slug(&clean_name));
    let mut id = base_id.clone();
    let mut counter = 2;
    while all_existing.iter().any(|p| p.id == id) {
        id = format!("{}_{}", base_id, counter);
        counter += 1;
    }

    let mut current = state.broadcast.store.get_state();
    let patch = body
        .patch
        .unwrap_or_else(|| extract_layer_patch(&current, body.layer));

    let new_preset = LayerPreset {
        id: id.clone(),
        layer: body.layer,
        name: clean_name,
        description: body
            .description
            .map(|d| d.trim().to_string())
            .filter(|d| !d.is_empty())
            .unwrap_or_else(|| "Custom layer preset".into()),
        is_builtin: false,
        patch,
    };

    let mut custom = state.broadcast.store.get_custom_layer_presets();
    custom.push(new_preset);
    state
        .broadcast
        .store
        .save_custom_layer_presets(custom)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;

    match body.layer {
        LayerPresetKind::Ticker => current.active_layer_presets.ticker = Some(id),
        LayerPresetKind::LowerThird => current.active_layer_presets.lower_third = Some(id),
        LayerPresetKind::Contact => current.active_layer_presets.contact = Some(id),
        LayerPresetKind::Banner => current.active_layer_presets.banner = Some(id),
    }
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_full_snapshot(port);
    Ok((
        StatusCode::CREATED,
        Json(state.broadcast.build_snapshot(port)),
    ))
}

async fn put_custom_layer_preset(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
    Json(body): Json<Value>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut custom = state.broadcast.store.get_custom_layer_presets();
    let idx = custom.iter().position(|p| p.id == id).ok_or_else(|| {
        api_err(
            StatusCode::BAD_REQUEST,
            "Only custom layer presets can be modified or preset not found",
        )
    })?;
    let current = state.broadcast.store.get_state();
    let mut prev = custom[idx].clone();
    if let Some(name) = body.get("name").and_then(|v| v.as_str())
        && !name.trim().is_empty()
    {
        prev.name = name.trim().to_string();
    }
    if let Some(desc) = body.get("description").and_then(|v| v.as_str()) {
        prev.description = desc.trim().to_string();
    }
    prev.patch = body
        .get("patch")
        .cloned()
        .unwrap_or_else(|| extract_layer_patch(&current, prev.layer));
    prev.is_builtin = false;
    custom[idx] = prev;
    state
        .broadcast
        .store
        .save_custom_layer_presets(custom)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_full_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

async fn delete_custom_layer_preset(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let custom = state.broadcast.store.get_custom_layer_presets();
    if !custom.iter().any(|p| p.id == id) {
        return Err(api_err(
            StatusCode::NOT_FOUND,
            "Custom layer preset not found",
        ));
    }
    let next: Vec<LayerPreset> = custom.into_iter().filter(|p| p.id != id).collect();
    state
        .broadcast
        .store
        .save_custom_layer_presets(next)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_full_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

async fn post_import_presets(
    State(state): State<Arc<AppState>>,
    Json(body): Json<Value>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let incoming: Vec<Value> = if let Some(arr) = body.get("presets").and_then(|v| v.as_array()) {
        arr.clone()
    } else if body.is_array() {
        body.as_array().cloned().unwrap_or_default()
    } else if body.is_object() {
        vec![body]
    } else {
        Vec::new()
    };

    if incoming.is_empty() {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Provide a preset object or { presets: [...] }",
        ));
    }

    let mut custom = state.broadcast.store.get_custom_presets();
    let existing_builtin = builtin_presets();

    for raw_val in incoming {
        let Ok(mut preset) = serde_json::from_value::<OverlayPreset>(raw_val) else {
            continue;
        };
        if preset.name.trim().is_empty() {
            continue;
        }
        let base_id = sanitize_slug(if preset.id.trim().is_empty() {
            &preset.name
        } else {
            &preset.id
        });
        let mut id = base_id.clone();
        let mut n = 2;
        while custom.iter().any(|p| p.id == id) || existing_builtin.iter().any(|p| p.id == id) {
            id = format!("{}_{}", base_id, n);
            n += 1;
        }
        preset.id = id;
        preset.name = preset.name.trim().to_string();
        preset.is_builtin = false;
        preset.theme = normalize_theme(preset.theme);
        custom.push(preset);
    }

    state
        .broadcast
        .store
        .save_custom_presets(custom)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadLogoBody {
    name: Option<String>,
    data_url: String,
}

async fn post_upload_logo(
    State(state): State<Arc<AppState>>,
    Json(body): Json<UploadLogoBody>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    let name = body
        .name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Custom Logo".into());

    let (header_part, b64) = body
        .data_url
        .split_once(";base64,")
        .ok_or_else(|| api_err(StatusCode::BAD_REQUEST, "Invalid image data URL"))?;
    let mime = header_part.strip_prefix("data:").unwrap_or("").to_lowercase();
    let ext = match mime.as_str() {
        "image/png" => "png",
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        "image/svg+xml" => "svg",
        _ => {
            return Err(api_err(
                StatusCode::BAD_REQUEST,
                "Invalid image data URL (PNG/JPEG/WebP/SVG only)",
            ));
        }
    };
    let bytes = STANDARD
        .decode(b64.trim())
        .map_err(|_| api_err(StatusCode::BAD_REQUEST, "Invalid base64 image data"))?;
    if bytes.len() > 5 * 1024 * 1024 {
        return Err(api_err(StatusCode::BAD_REQUEST, "Logo exceeds 5MB limit"));
    }

    let id = format!("logo_{}", now_ms());
    let filename = format!("{}.{}", id, ext);
    fs::write(state.broadcast.store.logos_dir.join(&filename), bytes)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;

    let asset = LogoAsset {
        id,
        name,
        url: format!("/uploads/logos/{}", filename),
        builtin: false,
    };
    let mut current = state.broadcast.store.get_state();
    current.logos.push(asset.clone());
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);

    Ok((
        StatusCode::CREATED,
        Json(json!({ "asset": asset, "snapshot": state.broadcast.build_snapshot(port) })),
    ))
}

async fn delete_logo(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut current = state.broadcast.store.get_state();
    let idx = current
        .logos
        .iter()
        .position(|l| l.id == id && !l.builtin)
        .ok_or_else(|| {
            api_err(
                StatusCode::BAD_REQUEST,
                "Cannot delete built-in or missing logo",
            )
        })?;
    let removed = current.logos.remove(idx);
    if let Some(fname) = Path::new(&removed.url).file_name() {
        let _ = fs::remove_file(state.broadcast.store.logos_dir.join(fname));
    }
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UploadFontBody {
    family: String,
    filename: Option<String>,
    data_url: String,
}

async fn post_upload_font(
    State(state): State<Arc<AppState>>,
    Json(body): Json<UploadFontBody>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    let family = body.family.trim().to_string();
    let (_, b64) = body
        .data_url
        .split_once(";base64,")
        .ok_or_else(|| api_err(StatusCode::BAD_REQUEST, "Font family and base64 dataUrl required"))?;
    if family.is_empty() {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Font family name is required",
        ));
    }

    let raw_name = body.filename.unwrap_or_else(|| "custom.ttf".into());
    let ext = Path::new(&raw_name)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_lowercase())
        .filter(|s| matches!(s.as_str(), "ttf" | "otf" | "woff" | "woff2"))
        .unwrap_or_else(|| "ttf".into());

    let format = match ext.as_str() {
        "otf" => "opentype",
        "woff2" => "woff2",
        "woff" => "woff",
        _ => "truetype",
    }
    .to_string();

    let bytes = STANDARD
        .decode(b64.trim())
        .map_err(|_| api_err(StatusCode::BAD_REQUEST, "Invalid base64 font data"))?;
    if bytes.len() > 8 * 1024 * 1024 {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Font file exceeds 8MB limit",
        ));
    }

    let id = format!("font_{}", now_ms());
    let filename = format!("{}.{}", id, ext);
    fs::write(state.broadcast.store.fonts_dir.join(&filename), bytes)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;

    let asset = FontAsset {
        id,
        family,
        filename: filename.clone(),
        format,
        url: format!("/uploads/fonts/{}", filename),
    };
    let mut current = state.broadcast.store.get_state();
    current.custom_fonts.push(asset.clone());
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);

    Ok((
        StatusCode::CREATED,
        Json(json!({ "asset": asset, "snapshot": state.broadcast.build_snapshot(port) })),
    ))
}

async fn delete_font(
    State(state): State<Arc<AppState>>,
    AxumPath(id): AxumPath<String>,
) -> ApiResult<Json<ServerSnapshotMessage>> {
    let mut current = state.broadcast.store.get_state();
    let idx = current
        .custom_fonts
        .iter()
        .position(|f| f.id == id)
        .ok_or_else(|| api_err(StatusCode::NOT_FOUND, "Custom font not found"))?;
    let removed = current.custom_fonts.remove(idx);
    if let Some(fname) = Path::new(&removed.url).file_name() {
        let _ = fs::remove_file(state.broadcast.store.fonts_dir.join(fname));
    }
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);
    Ok(Json(state.broadcast.build_snapshot(port)))
}

#[derive(Clone)]
struct LocalFontEntry {
    family: String,
    file: PathBuf,
    ext: String,
    is_user_font: bool,
    has_file: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LocalFontPublic {
    family: String,
    is_user_font: bool,
    has_file: bool,
}

fn scan_local_fonts() -> Vec<LocalFontEntry> {
    let home = std::env::var("HOME").unwrap_or_default();
    let user_font_prefixes: Vec<String> = if home.is_empty() {
        Vec::new()
    } else {
        vec![
            format!("{}/.local/share/fonts", home),
            format!("{}/.fonts", home),
        ]
    };

    let mut by_family: HashMap<String, LocalFontEntry> = HashMap::new();
    let Ok(output) = std::process::Command::new("fc-list")
        .args(["--format=%{family[0]}\t%{file}\n"])
        .output()
    else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines() {
        let Some((raw_fam, raw_file)) = line.split_once('\t') else {
            continue;
        };
        let family = raw_fam.trim().to_string();
        let file_str = raw_file.trim();
        if family.is_empty() || file_str.is_empty() {
            continue;
        }
        let path = PathBuf::from(file_str);
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|s| s.to_lowercase())
            .unwrap_or_default();
        let has_file = matches!(ext.as_str(), "ttf" | "otf" | "woff" | "woff2");
        let is_user_font = user_font_prefixes
            .iter()
            .any(|prefix| file_str.starts_with(prefix));

        let score = |e: &LocalFontEntry| -> (u8, u8, u8) {
            let u = if e.is_user_font { 1 } else { 0 };
            let h = if e.has_file { 1 } else { 0 };
            let reg = if e
                .file
                .file_name()
                .and_then(|n| n.to_str())
                .map(|n| n.to_lowercase().contains("regular"))
                .unwrap_or(false)
            {
                1
            } else {
                0
            };
            (u, h, reg)
        };

        let candidate = LocalFontEntry {
            family: family.clone(),
            file: path,
            ext,
            is_user_font,
            has_file,
        };
        match by_family.get(&family) {
            Some(existing) if score(existing) >= score(&candidate) => {}
            _ => {
                by_family.insert(family, candidate);
            }
        }
    }

    let mut list: Vec<LocalFontEntry> = by_family.into_values().collect();
    list.sort_by(|a, b| {
        b.is_user_font
            .cmp(&a.is_user_font)
            .then_with(|| a.family.to_lowercase().cmp(&b.family.to_lowercase()))
    });
    list
}

async fn get_local_fonts() -> Json<Value> {
    let entries = tokio::task::spawn_blocking(scan_local_fonts)
        .await
        .unwrap_or_default();
    let public_list: Vec<LocalFontPublic> = entries
        .into_iter()
        .map(|e| LocalFontPublic {
            family: e.family,
            is_user_font: e.is_user_font,
            has_file: e.has_file,
        })
        .collect();
    Json(json!({ "fonts": public_list }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportLocalFontBody {
    family: String,
}

async fn post_import_local_font(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ImportLocalFontBody>,
) -> ApiResult<(StatusCode, Json<Value>)> {
    let target_family = body.family.trim().to_string();
    if target_family.is_empty() {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Font family is required",
        ));
    }

    let entries = tokio::task::spawn_blocking(scan_local_fonts)
        .await
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let found = entries
        .iter()
        .find(|e| e.family == target_family && e.has_file)
        .or_else(|| {
            entries
                .iter()
                .find(|e| e.family.eq_ignore_ascii_case(&target_family) && e.has_file)
        })
        .cloned()
        .ok_or_else(|| {
            api_err(
                StatusCode::NOT_FOUND,
                "Matching local .ttf/.otf/.woff font file not found on system",
            )
        })?;

    let bytes = fs::read(&found.file).map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    if bytes.len() > 12 * 1024 * 1024 {
        return Err(api_err(
            StatusCode::BAD_REQUEST,
            "Local font file exceeds 12MB limit",
        ));
    }

    let format = match found.ext.as_str() {
        "otf" => "opentype",
        "woff2" => "woff2",
        "woff" => "woff",
        _ => "truetype",
    }
    .to_string();

    let id = format!("font_{}", now_ms());
    let filename = format!("{}.{}", id, found.ext);
    fs::write(state.broadcast.store.fonts_dir.join(&filename), bytes)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;

    let asset = FontAsset {
        id,
        family: found.family.clone(),
        filename: filename.clone(),
        format,
        url: format!("/uploads/fonts/{}", filename),
    };

    let mut current = state.broadcast.store.get_state();
    current.custom_fonts.retain(|f| {
        if f.family.eq_ignore_ascii_case(&found.family) {
            if let Some(old_name) = Path::new(&f.url).file_name() {
                let _ = fs::remove_file(state.broadcast.store.fonts_dir.join(old_name));
            }
            false
        } else {
            true
        }
    });
    current.custom_fonts.push(asset.clone());
    state
        .broadcast
        .store
        .set_state(current)
        .map_err(|e| api_err(StatusCode::INTERNAL_SERVER_ERROR, e))?;
    let port = current_port(&state);
    state.broadcast.broadcast_snapshot(port);

    Ok((
        StatusCode::CREATED,
        Json(json!({ "asset": asset, "snapshot": state.broadcast.build_snapshot(port) })),
    ))
}

fn resolve_public_assets_dir(web_dist_dir: &Path) -> PathBuf {
    if web_dist_dir.join("assets").exists() {
        return web_dist_dir.to_path_buf();
    }
    if let Some(parent) = web_dist_dir.parent() {
        let dev_public = parent.join("public");
        if dev_public.join("assets").exists() {
            return dev_public;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../web/public")
}

async fn post_export_html(State(state): State<Arc<AppState>>) -> Response {
    let public_dir = resolve_public_assets_dir(&state.web_dist_dir);
    let html = build_standalone_html_bundle(
        &state.broadcast.store.get_state(),
        &public_dir,
        &state.broadcast.store.logos_dir,
        &state.broadcast.store.fonts_dir,
    );
    (
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("text/html; charset=utf-8"),
            ),
            (
                header::CONTENT_DISPOSITION,
                HeaderValue::from_static(r#"attachment; filename="berachah-obs-overlay.html""#),
            ),
        ],
        html,
    )
        .into_response()
}

fn resolve_render_webm_script(web_dist_dir: &Path) -> Option<PathBuf> {
    if let Some(env_path) = std::env::var_os("GLORYCAST_WEBM_SCRIPT") {
        let p = PathBuf::from(env_path);
        if p.is_file() {
            return Some(p);
        }
    }
    let mut candidates = vec![
        PathBuf::from("scripts/render-webm.mjs"),
        web_dist_dir.join("../../scripts/render-webm.mjs"),
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../scripts/render-webm.mjs"),
    ];
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors() {
            candidates.push(ancestor.join("scripts/render-webm.mjs"));
        }
    }
    candidates.into_iter().find(|p| p.is_file())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExportWebmBody {
    mode: Option<String>,
    output_path: Option<String>,
}

async fn post_export_webm(
    State(state): State<Arc<AppState>>,
    body: Option<Json<ExportWebmBody>>,
) -> (StatusCode, Json<ExportJob>) {
    let req = body.map(|b| b.0).unwrap_or(ExportWebmBody {
        mode: None,
        output_path: None,
    });
    let mode = req.mode.unwrap_or_else(|| "contact".into());
    let default_dir = dirs::video_dir().unwrap_or_else(|| PathBuf::from("/home/bca/Videos"));
    let output_path = req.output_path.unwrap_or_else(|| {
        default_dir
            .join(format!("berachah_{}_{}.webm", mode, now_ms()))
            .display()
            .to_string()
    });
    let job_id = Uuid::new_v4().to_string();

    let Some(script_path) = resolve_render_webm_script(&state.web_dist_dir) else {
        let err_job = ExportJob {
            id: job_id.clone(),
            status: "error".into(),
            output_path,
            mode,
            error: Some("scripts/render-webm.mjs not found".into()),
        };
        state
            .broadcast
            .export_jobs
            .write()
            .expect("jobs lock")
            .insert(job_id, err_job.clone());
        return (StatusCode::ACCEPTED, Json(err_job));
    };

    let job = ExportJob {
        id: job_id.clone(),
        status: "running".into(),
        output_path: output_path.clone(),
        mode: mode.clone(),
        error: None,
    };
    state
        .broadcast
        .export_jobs
        .write()
        .expect("jobs lock")
        .insert(job_id.clone(), job.clone());

    let state_clone = Arc::clone(&state);
    let port_str = current_port(&state).to_string();
    let job_id_clone = job_id.clone();

    tokio::spawn(async move {
        let result = tokio::process::Command::new("node")
            .arg(&script_path)
            .arg("--mode")
            .arg(&mode)
            .arg("--output")
            .arg(&output_path)
            .arg("--port")
            .arg(&port_str)
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .output()
            .await;

        let mut jobs = state_clone.broadcast.export_jobs.write().expect("jobs lock");
        if let Some(entry) = jobs.get_mut(&job_id_clone) {
            match result {
                Ok(out) if out.status.success() => {
                    entry.status = "done".into();
                }
                Ok(out) => {
                    entry.status = "error".into();
                    let err = String::from_utf8_lossy(&out.stderr);
                    entry.error = Some(
                        err.chars()
                            .rev()
                            .take(600)
                            .collect::<String>()
                            .chars()
                            .rev()
                            .collect(),
                    );
                }
                Err(e) => {
                    entry.status = "error".into();
                    entry.error = Some(e.to_string());
                }
            }
        }
    });

    (StatusCode::ACCEPTED, Json(job))
}

async fn get_export_webm(
    State(state): State<Arc<AppState>>,
    AxumPath(job_id): AxumPath<String>,
) -> ApiResult<Json<ExportJob>> {
    let jobs = state.broadcast.export_jobs.read().expect("jobs lock");
    let job = jobs
        .get(&job_id)
        .cloned()
        .ok_or_else(|| api_err(StatusCode::NOT_FOUND, "Export job not found"))?;
    Ok(Json(job))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::Body;
    use axum::http::Request;
    use tower::ServiceExt;
    use vv_broadcast::models::ContactPosition;
    use vv_db::{AppPaths, LibraryDb};

    fn test_app_state() -> (Arc<AppState>, PathBuf) {
        let tmp_dir = std::env::temp_dir().join(format!("vv-bc-srv-{}", Uuid::new_v4()));
        let paths = AppPaths::from_root(&tmp_dir);
        paths.ensure_dirs().unwrap();
        let db = LibraryDb::open_in_memory().unwrap();
        let web_dist = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../web/public");
        let state = AppState::new(db, paths, web_dist).unwrap();
        (state, tmp_dir)
    }

    #[tokio::test]
    async fn broadcast_presets_pause_resume_and_html_export() {
        let (state, tmp_dir) = test_app_state();
        let app = crate::build_router(state.clone());

        // 1. 12+ built-in presets via /api/broadcast/state
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/broadcast/state")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::OK);
        let bytes = axum::body::to_bytes(resp.into_body(), 2 * 1024 * 1024)
            .await
            .unwrap();
        let snap: ServerSnapshotMessage = serde_json::from_slice(&bytes).unwrap();
        assert!(snap.presets.as_deref().unwrap_or(&[]).len() >= 12);

        // 2. Per-layer style override via PUT /api/broadcast/state
        let put_resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PUT")
                    .uri("/api/broadcast/state")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "ticker": { "pauseScroll": true, "style": { "useCustomColors": true, "accentPrimary": "#22d3ee" } },
                            "lowerThird": { "logoPosition": "right", "nameFontSizePx": 42 },
                            "contact": { "position": "top_center" }
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(put_resp.status(), StatusCode::OK);
        let put_bytes = axum::body::to_bytes(put_resp.into_body(), 2 * 1024 * 1024)
            .await
            .unwrap();
        let put_snap: ServerSnapshotMessage = serde_json::from_slice(&put_bytes).unwrap();
        assert!(put_snap.state.ticker.pause_scroll);
        assert!(put_snap.state.ticker.style.use_custom_colors);
        assert_eq!(put_snap.state.lower_third.name_font_size_px, 42.0);
        assert_eq!(put_snap.state.contact.position, ContactPosition::TopCenter);

        // 3. Play -> Pause -> Resume Contact
        let play_resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/broadcast/contact/trigger")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"action":"play"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(play_resp.status(), StatusCode::OK);

        tokio::time::sleep(std::time::Duration::from_millis(60)).await;

        let pause_resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/broadcast/contact/trigger")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"action":"pause"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        let pause_bytes = axum::body::to_bytes(pause_resp.into_body(), 2 * 1024 * 1024)
            .await
            .unwrap();
        let pause_snap: ServerSnapshotMessage = serde_json::from_slice(&pause_bytes).unwrap();
        let tr = pause_snap.state.contact.trigger.unwrap();
        assert_eq!(tr.action, ContactTriggerAction::Pause);
        assert!(tr.paused_elapsed_ms.unwrap() >= 0.0);

        let resume_resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/broadcast/contact/trigger")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"action":"resume"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        let resume_bytes = axum::body::to_bytes(resume_resp.into_body(), 2 * 1024 * 1024)
            .await
            .unwrap();
        let resume_snap: ServerSnapshotMessage = serde_json::from_slice(&resume_bytes).unwrap();
        let tr2 = resume_snap.state.contact.trigger.unwrap();
        assert_eq!(tr2.action, ContactTriggerAction::Play);
        assert!(tr2.paused_elapsed_ms.is_none());

        // 4. Custom font upload & standalone HTML export
        let font_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../../web/public/fonts/Lato-Bold.ttf");
        if font_path.exists() {
            let font_bytes = fs::read(font_path).unwrap();
            let font_resp = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/api/broadcast/fonts")
                        .header("content-type", "application/json")
                        .body(Body::from(
                            json!({
                                "family": "Rust Test Font",
                                "filename": "Lato-Bold.ttf",
                                "dataUrl": format!("data:font/ttf;base64,{}", STANDARD.encode(font_bytes))
                            })
                            .to_string(),
                        ))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(font_resp.status(), StatusCode::CREATED);

            let html_resp = app
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/api/broadcast/export/html")
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(html_resp.status(), StatusCode::OK);
            let html_bytes = axum::body::to_bytes(html_resp.into_body(), 8 * 1024 * 1024)
                .await
                .unwrap();
            let html = String::from_utf8_lossy(&html_bytes);
            assert!(html.contains("Rust Test Font"));
        }

        let _ = fs::remove_dir_all(tmp_dir);
    }
}
