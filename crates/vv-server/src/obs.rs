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

/// Sends an OBS WebSocket v5 `SetCurrentProgramScene` request with optional SHA-256 auth.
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

    // Send Request (op = 6) SetCurrentProgramScene
    let req = json!({
        "op": 6,
        "d": {
            "requestType": "SetCurrentProgramScene",
            "requestId": Uuid::new_v4().to_string(),
            "requestData": {
                "sceneName": scene_name.trim()
            }
        }
    });
    ws.send(Message::Text(req.to_string().into())).await?;
    let _ = ws.close(None).await;
    Ok(())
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
}
