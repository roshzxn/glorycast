use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use tokio_tungstenite::{connect_async, tungstenite::Message};
use uuid::Uuid;
use vv_core::ObsSettings;

/// Sends a lightweight OBS WebSocket v5 SetCurrentProgramScene request when scene switching is configured.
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
        // Check if authentication is required; if so and password is provided, report clear hint if sha2 needed
        let requires_auth = hello
            .pointer("/d/authentication")
            .is_some_and(|v| !v.is_null());
        if requires_auth && settings.obs_ws_password.trim().is_empty() {
            anyhow::bail!("OBS WebSocket requires a password in OBS settings");
        }
        // Identify (op = 1, rpcVersion = 1)
        let identify = json!({
            "op": 1,
            "d": {
                "rpcVersion": 1,
                "eventSubscriptions": 0
            }
        });
        ws.send(Message::Text(identify.to_string().into())).await?;
    }

    // Receive Identified (op = 2)
    if let Some(Ok(Message::Text(id_raw))) = ws.next().await {
        let identified: Value = serde_json::from_str(&id_raw)?;
        if identified.get("op").and_then(|v| v.as_u64()) != Some(2) {
            anyhow::bail!("OBS WebSocket Identify rejected (check auth settings in OBS Tools -> WebSocket)");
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
