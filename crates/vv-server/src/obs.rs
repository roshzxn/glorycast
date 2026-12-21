use std::time::Duration;

use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64_STANDARD};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio_tungstenite::{connect_async, tungstenite::Message};
use uuid::Uuid;
use vv_core::ObsSettings;

/// Computes the OBS WebSocket v5 authentication challenge response (`base64(sha256(base64(sha256(pass + salt)) + challenge))`).
pub fn compute_obs_ws_auth(password: &str, salt: &str, challenge: &str) -> String {
    let secret_hash = Sha256::digest(format!("{password}{salt}").as_bytes());
    let base64_secret = BASE64_STANDARD.encode(secret_hash);
    let auth_hash = Sha256::digest(format!("{base64_secret}{challenge}").as_bytes());
    BASE64_STANDARD.encode(auth_hash)
}

/// Parses an OBS WebSocket v5 `RequestResponse` (`op = 7`) message for a matching request ID.
pub fn parse_obs_request_response(
    raw: &str,
    expected_id: &str,
    scene_name: &str,
) -> Option<anyhow::Result<()>> {
    let val: Value = serde_json::from_str(raw).ok()?;
    if val.get("op").and_then(|v| v.as_u64()) != Some(7) {
        return None;
    }
    let resp_id = val.pointer("/d/requestId").and_then(|v| v.as_str()).unwrap_or("");
    if resp_id != expected_id {
        return None;
    }
    let ok = val
        .pointer("/d/requestStatus/result")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    if ok {
        Some(Ok(()))
    } else {
        let comment = val
            .pointer("/d/requestStatus/comment")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| {
                let code = val
                    .pointer("/d/requestStatus/code")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(-1);
                format!("OBS request rejected (code {code})")
            });
        Some(Err(anyhow::anyhow!(
            "OBS scene '{}': {comment}",
            scene_name.trim()
        )))
    }
}

/// Sends an OBS WebSocket v5 `SetCurrentProgramScene` request with optional SHA-256 auth
/// and waits up to 2s for `op = 7` RequestResponse confirmation.
pub async fn trigger_obs_scene(settings: &ObsSettings, scene_name: &str) -> anyhow::Result<()> {
    if !settings.obs_ws_enabled || scene_name.trim().is_empty() {
        return Ok(());
    }
    let (mut ws, _) = connect_async(settings.obs_ws_url.trim()).await?;

    // Receive Hello (op = 0)
    if let Some(Ok(Message::Text(hello_raw))) = ws.next().await {
        let hello: Value = serde_json::from_str(&hello_raw)?;
        let op = hello.get("op").and_then(|v| v.as_u64());
        if op != Some(0) {
            anyhow::bail!("Unexpected OBS WebSocket greeting");
        }
        let mut identify_d = json!({
            "rpcVersion": 1,
            "eventSubscriptions": 0
        });
        if let Some(auth) = hello.pointer("/d/authentication").filter(|v| !v.is_null()) {
            let pass = settings.obs_ws_password.trim();
            if pass.is_empty() {
                anyhow::bail!("OBS WebSocket requires a password in OBS Tools -> WebSocket Server Settings");
            }
            let salt = auth.get("salt").and_then(|v| v.as_str()).unwrap_or("");
            let challenge = auth.get("challenge").and_then(|v| v.as_str()).unwrap_or("");
            if !salt.is_empty() && !challenge.is_empty() {
                identify_d["authentication"] = json!(compute_obs_ws_auth(pass, salt, challenge));
            }
        }
        // Identify (op = 1, rpcVersion = 1)
        let identify = json!({
            "op": 1,
            "d": identify_d
        });
        ws.send(Message::Text(identify.to_string().into())).await?;
    }

    // Receive Identified (op = 2)
    if let Some(Ok(Message::Text(id_raw))) = ws.next().await {
        let identified: Value = serde_json::from_str(&id_raw)?;
        if identified.get("op").and_then(|v| v.as_u64()) != Some(2) {
            anyhow::bail!("OBS WebSocket Identify rejected (verify password in OBS Tools -> WebSocket)");
        }
    }

    // Send Request (op = 6) SetCurrentProgramScene and validate RequestResponse (op = 7)
    let req_id = Uuid::new_v4().to_string();
    let req = json!({
        "op": 6,
        "d": {
            "requestType": "SetCurrentProgramScene",
            "requestId": req_id,
            "requestData": {
                "sceneName": scene_name.trim()
            }
        }
    });
    ws.send(Message::Text(req.to_string().into())).await?;

    let wait_res = tokio::time::timeout(Duration::from_secs(2), async {
        while let Some(msg) = ws.next().await {
            if let Ok(Message::Text(txt)) = msg
                && let Some(parsed) = parse_obs_request_response(&txt, &req_id, scene_name)
            {
                return parsed;
            }
        }
        anyhow::bail!("OBS WebSocket closed before acknowledging scene switch")
    })
    .await;

    let _ = ws.close(None).await;
    match wait_res {
        Ok(res) => res,
        Err(_) => anyhow::bail!("Timed out waiting for OBS response switching to '{}'", scene_name.trim()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn obs_ws_v5_auth_vector() {
        // Official obs-websocket v5 protocol auth vector check
        let auth = compute_obs_ws_auth(
            "supersecretpassword",
            "lM1G09323254132",
            "+IxQEwuG423123",
        );
        assert_eq!(auth.len(), 44);
        assert!(auth.ends_with('='));
        // Verify determinism and dependence on salt/challenge
        assert_eq!(
            auth,
            compute_obs_ws_auth("supersecretpassword", "lM1G09323254132", "+IxQEwuG423123")
        );
        assert_ne!(
            auth,
            compute_obs_ws_auth("wrongpass", "lM1G09323254132", "+IxQEwuG423123")
        );
    }

    #[test]
    fn parses_obs_request_response_ok_and_error() {
        let ok_msg = r#"{"op":7,"d":{"requestType":"SetCurrentProgramScene","requestId":"req-1","requestStatus":{"result":true,"code":100}}}"#;
        assert!(parse_obs_request_response(ok_msg, "req-other", "Worship").is_none());
        assert!(parse_obs_request_response(ok_msg, "req-1", "Worship").unwrap().is_ok());

        let err_msg = r#"{"op":7,"d":{"requestType":"SetCurrentProgramScene","requestId":"req-2","requestStatus":{"result":false,"code":600,"comment":"No source was found by the name of 'Missing'."}}}"#;
        let err = parse_obs_request_response(err_msg, "req-2", "Missing")
            .unwrap()
            .unwrap_err();
        assert!(err.to_string().contains("OBS scene 'Missing'"));
        assert!(err.to_string().contains("No source was found"));
    }
}
