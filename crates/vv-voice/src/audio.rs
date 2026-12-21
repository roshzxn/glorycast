use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use serde::{Deserialize, Serialize};
use tokio::sync::mpsc;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioDeviceInfo {
    pub name: String,
    pub is_default: bool,
    pub is_monitor_hint: bool,
    pub channels: u16,
    pub sample_rate: u32,
}

pub fn list_input_devices() -> anyhow::Result<Vec<AudioDeviceInfo>> {
    let host = cpal::default_host();
    let default_name = host
        .default_input_device()
        .and_then(|d| d.name().ok())
        .unwrap_or_default();
    let mut out = Vec::new();
    if let Ok(devs) = host.input_devices() {
        for d in devs {
            let name = d.name().unwrap_or_else(|_| "Unknown Input".to_string());
            let is_default = name == default_name;
            let is_monitor_hint = name.to_lowercase().contains("monitor");
            let (channels, sample_rate) = d
                .default_input_config()
                .map(|c| (c.channels(), c.sample_rate().0))
                .unwrap_or((1, 48000));
            out.push(AudioDeviceInfo {
                name,
                is_default,
                is_monitor_hint,
                channels,
                sample_rate,
            });
        }
    }
    Ok(out)
}

pub enum AudioCaptureEvent {
    LevelRms(f32),
    SpeechChunk16k(Vec<f32>),
}

pub struct AudioCaptureStopper {
    stop_tx: std::sync::mpsc::Sender<()>,
}

impl AudioCaptureStopper {
    pub fn stop(self) {
        let _ = self.stop_tx.send(());
    }
}

pub fn start_capture(
    device_name: Option<String>,
    events_tx: mpsc::Sender<AudioCaptureEvent>,
) -> anyhow::Result<(AudioCaptureStopper, String)> {
    let host = cpal::default_host();
    let device = if let Some(ref target) = device_name {
        host.input_devices()?
            .find(|d| d.name().ok().as_deref() == Some(target.as_str()))
            .or_else(|| host.default_input_device())
    } else {
        host.default_input_device()
    }
    .ok_or_else(|| anyhow::anyhow!("No audio input device available"))?;

    let actual_name = device.name().unwrap_or_else(|_| "Default Input".to_string());
    let cfg = device.default_input_config()?;
    let channels = cfg.channels() as usize;
    let src_rate = cfg.sample_rate().0;
    let sample_format = cfg.sample_format();
    let stream_cfg: cpal::StreamConfig = cfg.into();

    let (stop_tx, stop_rx) = std::sync::mpsc::channel::<()>();

    std::thread::spawn(move || {
        let (pcm_tx, pcm_rx) = std::sync::mpsc::channel::<Vec<f32>>();

        let stream_res = match sample_format {
            cpal::SampleFormat::F32 => device.build_input_stream(
                &stream_cfg,
                move |data: &[f32], _| {
                    let mono = downmix_to_mono_f32(data, channels);
                    let _ = pcm_tx.send(mono);
                },
                |err| tracing::warn!("Audio stream error: {err}"),
                None,
            ),
            cpal::SampleFormat::I16 => device.build_input_stream(
                &stream_cfg,
                move |data: &[i16], _| {
                    let floats: Vec<f32> = data.iter().map(|&s| s as f32 / 32768.0).collect();
                    let mono = downmix_to_mono_f32(&floats, channels);
                    let _ = pcm_tx.send(mono);
                },
                |err| tracing::warn!("Audio stream error: {err}"),
                None,
            ),
            cpal::SampleFormat::U16 => device.build_input_stream(
                &stream_cfg,
                move |data: &[u16], _| {
                    let floats: Vec<f32> =
                        data.iter().map(|&s| (s as f32 - 32768.0) / 32768.0).collect();
                    let mono = downmix_to_mono_f32(&floats, channels);
                    let _ = pcm_tx.send(mono);
                },
                |err| tracing::warn!("Audio stream error: {err}"),
                None,
            ),
            _ => return,
        };

        let Ok(stream) = stream_res else {
            return;
        };
        if stream.play().is_err() {
            return;
        }

        let mut speech_buf: Vec<f32> = Vec::with_capacity(16000 * 8);
        let mut silence_frames = 0usize;
        let mut ticks = 0usize;
        let vad_threshold = 0.015f32;
        let max_samples = 16000 * 6;
        let min_samples = 16000 * 3 / 2;

        loop {
            if stop_rx.try_recv().is_ok() {
                break;
            }
            match pcm_rx.recv_timeout(std::time::Duration::from_millis(80)) {
                Ok(mono_src) => {
                    let resampled = resample_to_16k(&mono_src, src_rate);
                    let rms = calc_rms(&resampled);
                    ticks += 1;
                    if ticks.is_multiple_of(3) {
                        let _ = events_tx.try_send(AudioCaptureEvent::LevelRms(rms));
                    }

                    if rms > vad_threshold {
                        silence_frames = 0;
                        speech_buf.extend_from_slice(&resampled);
                    } else if !speech_buf.is_empty() {
                        silence_frames += resampled.len();
                        speech_buf.extend_from_slice(&resampled);
                        if silence_frames >= 7200 && speech_buf.len() >= min_samples {
                            let chunk = std::mem::take(&mut speech_buf);
                            let _ = events_tx.try_send(AudioCaptureEvent::SpeechChunk16k(chunk));
                            silence_frames = 0;
                        }
                    }

                    if speech_buf.len() >= max_samples {
                        // Keep 0.6s tail overlap for phrases spanning chunk boundary
                        let overlap_start = speech_buf.len().saturating_sub(9600);
                        let tail = speech_buf[overlap_start..].to_vec();
                        let chunk = std::mem::take(&mut speech_buf);
                        speech_buf = tail;
                        let _ = events_tx.try_send(AudioCaptureEvent::SpeechChunk16k(chunk));
                    }
                }
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => continue,
                Err(_) => break,
            }
        }
        drop(stream);
    });

    Ok((AudioCaptureStopper { stop_tx }, actual_name))
}

fn downmix_to_mono_f32(data: &[f32], channels: usize) -> Vec<f32> {
    if channels <= 1 {
        return data.to_vec();
    }
    data.chunks_exact(channels)
        .map(|frame| frame.iter().sum::<f32>() / channels as f32)
        .collect()
}

pub fn resample_to_16k(input: &[f32], src_rate: u32) -> Vec<f32> {
    if src_rate == 16000 || input.is_empty() {
        return input.to_vec();
    }
    let ratio = src_rate as f64 / 16000.0;
    let out_len = ((input.len() as f64) / ratio).floor() as usize;
    let mut out = Vec::with_capacity(out_len);
    for i in 0..out_len {
        let pos = i as f64 * ratio;
        let idx = pos.floor() as usize;
        let frac = (pos - idx as f64) as f32;
        let a = input.get(idx).copied().unwrap_or(0.0);
        let b = input.get(idx + 1).copied().unwrap_or(a);
        out.push(a + (b - a) * frac);
    }
    out
}

pub fn calc_rms(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum_sq: f32 = samples.iter().map(|s| s * s).sum();
    (sum_sq / samples.len() as f32).sqrt()
}

pub fn encode_wav_16k(samples: &[f32]) -> Vec<u8> {
    let data_bytes = (samples.len() * 2) as u32;
    let mut buf = Vec::with_capacity(44 + data_bytes as usize);
    buf.extend_from_slice(b"RIFF");
    buf.extend_from_slice(&(36 + data_bytes).to_le_bytes());
    buf.extend_from_slice(b"WAVEfmt ");
    buf.extend_from_slice(&16u32.to_le_bytes());
    buf.extend_from_slice(&1u16.to_le_bytes()); // PCM
    buf.extend_from_slice(&1u16.to_le_bytes()); // mono
    buf.extend_from_slice(&16000u32.to_le_bytes());
    buf.extend_from_slice(&32000u32.to_le_bytes());
    buf.extend_from_slice(&2u16.to_le_bytes());
    buf.extend_from_slice(&16u16.to_le_bytes());
    buf.extend_from_slice(b"data");
    buf.extend_from_slice(&data_bytes.to_le_bytes());
    for &s in samples {
        let clamped = (s.clamp(-1.0, 1.0) * 32767.0) as i16;
        buf.extend_from_slice(&clamped.to_le_bytes());
    }
    buf
}
