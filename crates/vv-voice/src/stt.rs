use async_trait::async_trait;
use reqwest::multipart::{Form, Part};
use serde::Deserialize;
use vv_core::{SttProviderKind, VoiceSettings};

use crate::audio::encode_wav_16k;

#[async_trait]
pub trait SttEngine: Send + Sync {
    async fn transcribe(&self, pcm_16k: &[f32]) -> anyhow::Result<String>;
}

#[derive(Debug, Deserialize)]
struct OpenAiSttResponse {
    text: String,
}

pub async fn transcribe_chunk(settings: &VoiceSettings, pcm_16k: &[f32]) -> anyhow::Result<String> {
    match settings.provider {
        SttProviderKind::TranscriptOnly => Ok(String::new()),
        SttProviderKind::OpenAiCompatible => transcribe_openai_compatible(settings, pcm_16k).await,
        SttProviderKind::WhisperLocalCli => transcribe_whisper_cli(settings, pcm_16k).await,
    }
}

async fn transcribe_openai_compatible(settings: &VoiceSettings, pcm_16k: &[f32]) -> anyhow::Result<String> {
    let wav = encode_wav_16k(pcm_16k);
    let client = reqwest::Client::new();
    let file_part = Part::bytes(wav)
        .file_name("chunk.wav")
        .mime_str("audio/wav")?;

    let mut form = Form::new()
        .part("file", file_part)
        .text("model", settings.model_name.clone());

    if !settings.language_hint.is_empty() {
        let primary_lang = settings
            .language_hint
            .split(',')
            .next()
            .unwrap_or("en")
            .trim()
            .to_string();
        if !primary_lang.is_empty() {
            form = form.text("language", primary_lang);
        }
    }

    let mut req = client.post(&settings.api_endpoint).multipart(form);
    if !settings.api_key.trim().is_empty() {
        req = req.bearer_auth(settings.api_key.trim());
    }

    let resp = req.send().await?;
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        anyhow::bail!("STT HTTP {status}: {body}");
    }
    let parsed: OpenAiSttResponse = resp.json().await?;
    Ok(parsed.text.trim().to_string())
}

async fn transcribe_whisper_cli(settings: &VoiceSettings, pcm_16k: &[f32]) -> anyhow::Result<String> {
    let wav = encode_wav_16k(pcm_16k);
    let tmp_wav = std::env::temp_dir().join(format!("vv-voice-{}.wav", uuid::Uuid::new_v4()));
    tokio::fs::write(&tmp_wav, wav).await?;

    let bin = if settings.api_endpoint.trim().is_empty() {
        "whisper-cli".to_string()
    } else {
        settings.api_endpoint.trim().to_string()
    };

    let mut cmd = tokio::process::Command::new(&bin);
    if !settings.model_name.trim().is_empty() {
        cmd.arg("-m").arg(settings.model_name.trim());
    }
    cmd.arg("-f").arg(&tmp_wav).arg("-nt").arg("-np");

    let output = cmd.output().await;
    let _ = tokio::fs::remove_file(&tmp_wav).await;

    let out = output?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        anyhow::bail!("whisper-cli exited {}: {err}", out.status);
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}
