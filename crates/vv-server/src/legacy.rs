use std::collections::HashMap;
use std::sync::Arc;

use axum::response::{IntoResponse, Response};
use axum::{Json, http::StatusCode};
use serde_json::{Value, json};
use vv_core::{PresentationMode, parse_bible_ref};

use crate::state::AppState;

/// Handles legacy HTTP remote / stageview queries (`?command=<id>&value=...`).
pub async fn handle_legacy_command(
    state: Arc<AppState>,
    params: &HashMap<String, String>,
) -> Response {
    let cmd_num: i32 = params
        .get("command")
        .and_then(|s| s.trim_end_matches('?').parse().ok())
        .unwrap_or(-1);
    let val1 = params
        .get("value")
        .map(|s| s.trim_end_matches('?').replace("%20", " "))
        .unwrap_or_default();
    let val2 = params
        .get("value2")
        .map(|s| s.trim_end_matches('?').replace("%20", " "))
        .unwrap_or_default();

    let cfg = state.config.read().await.clone();
    if !cfg.remote.legacy_http_compat && cmd_num != 9 && cmd_num != 10 {
        return (StatusCode::FORBIDDEN, "Legacy HTTP commands disabled").into_response();
    }

    match cmd_num {
        2 => {
            let _ = state.next_slide().await;
            Json(json!({})).into_response()
        }
        3 => {
            let _ = state.prev_slide().await;
            Json(json!({})).into_response()
        }
        4 => {
            state.close_presentation().await;
            Json(json!({})).into_response()
        }
        7 => {
            // Get Bible chapter verses matching reference
            match parse_bible_ref(&val1, None) {
                Ok(r) => {
                    let rows = state
                        .db
                        .get_chapter_verses(cfg.version1_id, r.book, r.chapter)
                        .unwrap_or_default();
                    let list: Vec<Value> = rows
                        .into_iter()
                        .enumerate()
                        .map(|(i, row)| {
                            let mut obj = json!({ "word": row.word });
                            if i == 0 {
                                obj["bValue"] = json!(r.book);
                                obj["chValue"] = json!(r.chapter);
                                obj["verValue"] = json!(r.verse);
                                obj["goodref"] = json!(true);
                            }
                            obj
                        })
                        .collect();
                    Json(Value::Array(list)).into_response()
                }
                Err(_) => Json(json!([{ "goodref": false }])).into_response(),
            }
        }
        8 => {
            // Remote present verse "book:chapter:verseIndex0" or ref string
            let parts: Vec<&str> = val1.split(':').collect();
            if parts.len() >= 3
                && let (Ok(b), Ok(c), Ok(v0)) = (
                    parts[0].parse::<u8>(),
                    parts[1].parse::<u16>(),
                    parts[2].parse::<u16>(),
                )
            {
                let _ = state.present_verse(b, c, v0 + 1).await;
            } else if let Ok(r) = parse_bible_ref(&val1, None) {
                let _ = state.present_verse(r.book, r.chapter, r.verse).await;
            }
            Json(json!({})).into_response()
        }
        9 => {
            // Legacy StageView / Lower3rd poll payload
            let snap = state.snapshot.read().await;
            let p = &snap.presentation;
            if !p.is_live || p.theme_only {
                return Json(json!({
                    "content1": "", "content2": "", "content1next": "", "content2next": "",
                    "font1": "", "font2": "", "title": ""
                }))
                .into_response();
            }
            let payload = match &p.mode {
                PresentationMode::Verse {
                    ref_text,
                    primary,
                    secondary,
                    primary_next,
                    secondary_next,
                    primary_font,
                    secondary_font,
                    ..
                } => json!({
                    "content1": primary,
                    "content2": secondary.clone().unwrap_or_default(),
                    "content1next": primary_next.clone().unwrap_or_default(),
                    "content2next": secondary_next.clone().unwrap_or_default(),
                    "font1": primary_font,
                    "font2": secondary_font.clone().unwrap_or_default(),
                    "title": ref_text,
                }),
                PresentationMode::Lyrics {
                    title,
                    primary,
                    secondary,
                    primary_next,
                    secondary_next,
                    primary_font,
                    secondary_font,
                    ..
                } => json!({
                    "content1": primary,
                    "content2": secondary.clone().unwrap_or_default(),
                    "content1next": primary_next.clone().unwrap_or_default(),
                    "content2next": secondary_next.clone().unwrap_or_default(),
                    "font1": primary_font,
                    "font2": secondary_font.clone().unwrap_or_default(),
                    "title": title,
                }),
                _ => json!({
                    "content1": "", "content2": "", "content1next": "", "content2next": "",
                    "font1": "", "font2": "", "title": ""
                }),
            };
            Json(payload).into_response()
        }
        10 => {
            let snap = state.snapshot.read().await;
            Json(json!({
                "StageAlertMessage": snap.stage.alert_message,
                "StageShowTime": snap.stage.show_time,
                "StageGreenScreen": snap.stage.green_screen,
            }))
            .into_response()
        }
        14 => {
            state.present_logo().await;
            Json(json!({})).into_response()
        }
        15 => {
            state.toggle_blank().await;
            Json(json!({})).into_response()
        }
        17 => {
            if let Ok(song_id) = val1.parse::<i64>() {
                let slide_idx = val2.parse::<usize>().unwrap_or(0);
                let _ = state.present_song_slide(song_id, slide_idx).await;
            }
            Json(json!({})).into_response()
        }
        20 => {
            let mode = if val1.chars().all(|c| c.is_ascii_digit()) && !val1.is_empty() {
                "number"
            } else {
                "title"
            };
            let songs = state
                .db
                .list_songs(None, None, Some(&val1), mode, 60)
                .unwrap_or_default();
            Json(songs).into_response()
        }
        21 | 31 => {
            if let Ok(id) = val1.parse::<i64>()
                && let Ok(Some(song)) = state.db.get_song(id)
            {
                return Json(vec![song]).into_response();
            }
            Json(json!([])).into_response()
        }
        22 => {
            if let Ok(id) = val1.parse::<i64>() {
                let _ = state.add_song_to_schedule(id).await;
            }
            Json(json!({})).into_response()
        }
        30 => {
            let sch = state.schedule.read().await.clone();
            Json(sch).into_response()
        }
        40 => Json(json!(true)).into_response(),
        _ => Json(json!({})).into_response(),
    }
}
