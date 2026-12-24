use std::fs;
use std::path::{Path, PathBuf};
use std::sync::RwLock;

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::models::{LayerPreset, OverlayPreset, StudioState};
use crate::presets::{
    builtin_layer_presets, builtin_presets, create_initial_state, normalize_state, normalize_theme,
};

fn write_json_atomic<T: Serialize>(path: &Path, data: &T) -> anyhow::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp_name = format!(
        "{}.tmp-{}-{}",
        path.file_name().and_then(|n| n.to_str()).unwrap_or("data"),
        std::process::id(),
        crate::presets::now_ms()
    );
    let tmp_path = path.with_file_name(tmp_name);
    let body = serde_json::to_string_pretty(data)?;
    fs::write(&tmp_path, body)?;
    fs::rename(&tmp_path, path)?;
    Ok(())
}

fn read_json_safe<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let raw = fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

/// Persistent store for Berachah broadcast overlay state, presets, logos, and custom fonts.
pub struct BroadcastStore {
    pub logos_dir: PathBuf,
    pub fonts_dir: PathBuf,
    state_path: PathBuf,
    presets_path: PathBuf,
    layer_presets_path: PathBuf,
    state: RwLock<StudioState>,
    custom_presets: RwLock<Vec<OverlayPreset>>,
    custom_layer_presets: RwLock<Vec<LayerPreset>>,
}

impl BroadcastStore {
    /// Opens or initializes the broadcast store using GloryCast's config and data directories.
    pub fn new(config_dir: PathBuf, data_dir: PathBuf) -> anyhow::Result<Self> {
        let logos_dir = data_dir.join("logos");
        let fonts_dir = data_dir.join("fonts");
        fs::create_dir_all(&config_dir)?;
        fs::create_dir_all(&logos_dir)?;
        fs::create_dir_all(&fonts_dir)?;

        let state_path = config_dir.join("state.json");
        let presets_path = config_dir.join("presets.json");
        let layer_presets_path = config_dir.join("layer_presets.json");

        let custom_presets = read_json_safe::<Vec<OverlayPreset>>(&presets_path)
            .unwrap_or_default()
            .into_iter()
            .filter(|p| !p.id.trim().is_empty() && !p.name.trim().is_empty())
            .map(|mut p| {
                p.is_builtin = false;
                p.theme = normalize_theme(p.theme);
                p
            })
            .collect();

        let custom_layer_presets = read_json_safe::<Vec<LayerPreset>>(&layer_presets_path)
            .unwrap_or_default()
            .into_iter()
            .filter(|p| !p.id.trim().is_empty() && !p.name.trim().is_empty())
            .map(|mut p| {
                p.is_builtin = false;
                p
            })
            .collect();

        let mut loaded_state =
            read_json_safe::<StudioState>(&state_path).unwrap_or_else(create_initial_state);
        // Never revive stale contact triggers across server restarts
        loaded_state.contact.trigger = None;
        let normalized_state = normalize_state(loaded_state);
        write_json_atomic(&state_path, &normalized_state)?;

        Ok(Self {
            logos_dir,
            fonts_dir,
            state_path,
            presets_path,
            layer_presets_path,
            state: RwLock::new(normalized_state),
            custom_presets: RwLock::new(custom_presets),
            custom_layer_presets: RwLock::new(custom_layer_presets),
        })
    }

    pub fn get_state(&self) -> StudioState {
        self.state.read().expect("state lock").clone()
    }

    pub fn set_state(&self, next: StudioState) -> anyhow::Result<StudioState> {
        let normalized = normalize_state(next);
        write_json_atomic(&self.state_path, &normalized)?;
        *self.state.write().expect("state lock") = normalized.clone();
        Ok(normalized)
    }

    pub fn get_custom_presets(&self) -> Vec<OverlayPreset> {
        self.custom_presets.read().expect("presets lock").clone()
    }

    pub fn get_all_presets(&self) -> Vec<OverlayPreset> {
        let mut all = builtin_presets();
        all.extend(self.get_custom_presets());
        all
    }

    pub fn save_custom_presets(
        &self,
        presets: Vec<OverlayPreset>,
    ) -> anyhow::Result<Vec<OverlayPreset>> {
        let cleaned: Vec<OverlayPreset> = presets
            .into_iter()
            .map(|mut p| {
                p.is_builtin = false;
                p.theme = normalize_theme(p.theme);
                p
            })
            .collect();
        write_json_atomic(&self.presets_path, &cleaned)?;
        *self.custom_presets.write().expect("presets lock") = cleaned.clone();
        Ok(cleaned)
    }

    pub fn get_custom_layer_presets(&self) -> Vec<LayerPreset> {
        self.custom_layer_presets.read().expect("layer presets lock").clone()
    }

    pub fn get_all_layer_presets(&self) -> Vec<LayerPreset> {
        let mut all = builtin_layer_presets();
        all.extend(self.get_custom_layer_presets());
        all
    }

    pub fn save_custom_layer_presets(
        &self,
        presets: Vec<LayerPreset>,
    ) -> anyhow::Result<Vec<LayerPreset>> {
        let cleaned: Vec<LayerPreset> = presets
            .into_iter()
            .map(|mut p| {
                p.is_builtin = false;
                p
            })
            .collect();
        write_json_atomic(&self.layer_presets_path, &cleaned)?;
        *self.custom_layer_presets
            .write()
            .expect("layer presets lock") = cleaned.clone();
        Ok(cleaned)
    }
}
