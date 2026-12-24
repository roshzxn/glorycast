use std::fs;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use serde::Serialize;
use serde::de::DeserializeOwned;
use vv_core::{AppConfig, Justification, ScheduleItem, ThemePreset};

#[derive(Debug, Clone)]
pub struct AppPaths {
    pub config_dir: PathBuf,
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
    pub backgrounds_dir: PathBuf,
    pub chord_diagrams_dir: PathBuf,
    pub fonts_dir: PathBuf,
    pub broadcast_config_dir: PathBuf,
    pub broadcast_data_dir: PathBuf,
}

impl AppPaths {
    pub fn from_root(root: impl AsRef<Path>) -> Self {
        let root = root.as_ref();
        let config_dir = root.join("config");
        let data_dir = root.join("data");
        Self {
            db_path: data_dir.join("library.db"),
            backgrounds_dir: data_dir.join("backgrounds"),
            chord_diagrams_dir: data_dir.join("chords"),
            fonts_dir: data_dir.join("fonts"),
            broadcast_config_dir: config_dir.join("broadcast"),
            broadcast_data_dir: data_dir.join("broadcast"),
            config_dir,
            data_dir,
        }
    }

    pub fn system_default() -> Self {
        let config_dir = dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("glorycast");
        let data_dir = dirs::data_local_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("glorycast");
        Self {
            db_path: data_dir.join("library.db"),
            backgrounds_dir: data_dir.join("backgrounds"),
            chord_diagrams_dir: data_dir.join("chords"),
            fonts_dir: data_dir.join("fonts"),
            broadcast_config_dir: config_dir.join("broadcast"),
            broadcast_data_dir: data_dir.join("broadcast"),
            config_dir,
            data_dir,
        }
    }

    pub fn ensure_dirs(&self) -> Result<()> {
        for dir in [
            &self.config_dir,
            &self.data_dir,
            &self.backgrounds_dir,
            &self.chord_diagrams_dir.join("guitar"),
            &self.chord_diagrams_dir.join("piano"),
            &self.fonts_dir,
            &self.broadcast_config_dir,
            &self.broadcast_data_dir,
        ] {
            fs::create_dir_all(dir)
                .with_context(|| format!("failed to create directory {}", dir.display()))?;
        }
        Ok(())
    }

    pub fn config_file(&self) -> PathBuf {
        self.config_dir.join("config.json")
    }

    pub fn themes_file(&self) -> PathBuf {
        self.config_dir.join("themes.json")
    }

    pub fn schedule_file(&self) -> PathBuf {
        self.config_dir.join("schedule.json")
    }
}

pub fn atomic_write_json<T: Serialize>(path: &Path, value: &T) -> Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("json.tmp");
    let body = serde_json::to_string_pretty(value)?;
    fs::write(&tmp, body)?;
    fs::rename(&tmp, path)?;
    Ok(())
}

pub fn read_or_init_json<T: Serialize + DeserializeOwned>(
    path: &Path,
    default_fn: impl FnOnce() -> T,
) -> Result<T> {
    if path.exists() {
        let data = fs::read_to_string(path)
            .with_context(|| format!("failed to read {}", path.display()))?;
        Ok(serde_json::from_str(&data)
            .with_context(|| format!("invalid JSON in {}", path.display()))?)
    } else {
        let val = default_fn();
        atomic_write_json(path, &val)?;
        Ok(val)
    }
}

pub fn default_themes() -> Vec<ThemePreset> {
    vec![
        ThemePreset::default(),
        ThemePreset {
            theme_name: "Full screen - Horizontal / Small line space".to_string(),
            theme_description: "Dual translations stacked with compact line height".to_string(),
            content1_left: 80,
            content1_top: 120,
            content1_right: 1835,
            content1_bottom: 545,
            content2_left: 180,
            content2_top: 545,
            content2_right: 1735,
            content2_bottom: 970,
            enable_line_wrap: true,
            line_height: "1".to_string(),
            ..ThemePreset::default()
        },
        ThemePreset {
            theme_name: "Top Section - Horizontal".to_string(),
            theme_description: "Single translation on upper 30% band".to_string(),
            content1_left: 180,
            content1_top: 120,
            content1_right: 1735,
            content1_bottom: 222,
            content2_left: 180,
            content2_top: 222,
            content2_right: 1735,
            content2_bottom: 324,
            show_primary_lang: true,
            ..ThemePreset::default()
        },
        ThemePreset {
            theme_name: "Full screen - Vertical".to_string(),
            theme_description: "Dual translations side by side".to_string(),
            content1_left: 220,
            content1_top: 190,
            content1_right: 910,
            content1_bottom: 890,
            content2_left: 1010,
            content2_top: 190,
            content2_right: 1695,
            content2_bottom: 890,
            ..ThemePreset::default()
        },
        ThemePreset {
            theme_name: "Full screen Box - Horizontal".to_string(),
            theme_description: "Centered single translation with dark translucent backdrop".to_string(),
            content1_left: 180,
            content1_top: 360,
            content1_right: 1735,
            content1_bottom: 540,
            content2_left: 180,
            content2_top: 540,
            content2_right: 1735,
            content2_bottom: 720,
            show_primary_lang: true,
            enable_uppercase: true,
            enable_black_box: true,
            ..ThemePreset::default()
        },
        ThemePreset {
            theme_name: "Full screen White Border - Horizontal".to_string(),
            theme_description: "Centered single translation with white frame".to_string(),
            content1_left: 180,
            content1_top: 360,
            content1_right: 1735,
            content1_bottom: 540,
            content2_left: 180,
            content2_top: 540,
            content2_right: 1735,
            content2_bottom: 720,
            show_primary_lang: true,
            enable_uppercase: true,
            enable_border: true,
            ..ThemePreset::default()
        },
        ThemePreset {
            theme_name: "Vertical Shorts Format".to_string(),
            theme_description: "9:16 portrait center framing".to_string(),
            content1_left: 760,
            content1_top: 130,
            content1_right: 1160,
            content1_bottom: 550,
            content2_left: 760,
            content2_top: 550,
            content2_right: 1160,
            content2_bottom: 970,
            show_primary_lang: true,
            enable_uppercase: true,
            enable_line_wrap: true,
            ..ThemePreset::default()
        },
        ThemePreset {
            theme_name: "Full screen - Minimum margins".to_string(),
            theme_description: "Edge-to-edge layout".to_string(),
            content1_left: 50,
            content1_top: 50,
            content1_right: 1835,
            content1_bottom: 515,
            content2_left: 50,
            content2_top: 515,
            content2_right: 1835,
            content2_bottom: 980,
            show_primary_lang: true,
            enable_line_wrap: true,
            line_height: "1.1".to_string(),
            justification: Justification::Center,
            ..ThemePreset::default()
        },
        ThemePreset {
            theme_name: "GloryCast Lower Third".to_string(),
            theme_description: "Clean dark translucent sanctuary lower-third band".to_string(),
            content1_left: 90,
            content1_top: 720,
            content1_right: 1830,
            content1_bottom: 880,
            content2_left: 90,
            content2_top: 885,
            content2_right: 1830,
            content2_bottom: 1020,
            header_top: 638,
            header_bg_color: "#0f172a".to_string(),
            header_text_color: "#e2e8f0".to_string(),
            enable_black_box: true,
            box_bg_color: "#020617".to_string(),
            box_bg_opacity: 0.78,
            max_font_size: 62,
            ..ThemePreset::default()
        },
        ThemePreset {
            theme_name: "GloryCast Warm Gradient".to_string(),
            theme_description: "Sanctuary deep sapphire gradient backdrop with soft scrim".to_string(),
            background_override: "linear-gradient(135deg, #090d16 0%, #172554 50%, #1e1b4b 100%)".to_string(),
            overlay_scrim_opacity: 0.25,
            header_bg_color: "#fef3c7".to_string(),
            header_text_color: "#1e1b4b".to_string(),
            text2_color_override: "#fde68a".to_string(),
            ..ThemePreset::default()
        },
    ]
}

pub fn load_config(paths: &AppPaths) -> Result<AppConfig> {
    read_or_init_json(&paths.config_file(), AppConfig::default)
}

pub fn save_config(paths: &AppPaths, cfg: &AppConfig) -> Result<()> {
    atomic_write_json(&paths.config_file(), cfg)
}

pub fn load_themes(paths: &AppPaths) -> Result<Vec<ThemePreset>> {
    read_or_init_json(&paths.themes_file(), default_themes)
}

pub fn save_themes(paths: &AppPaths, themes: &[ThemePreset]) -> Result<()> {
    let vec_copy = themes.to_vec();
    atomic_write_json(&paths.themes_file(), &vec_copy)
}

pub fn load_schedule(paths: &AppPaths) -> Result<Vec<ScheduleItem>> {
    read_or_init_json(&paths.schedule_file(), Vec::new)
}

pub fn save_schedule(paths: &AppPaths, items: &[ScheduleItem]) -> Result<()> {
    let vec_copy = items.to_vec();
    atomic_write_json(&paths.schedule_file(), &vec_copy)
}
