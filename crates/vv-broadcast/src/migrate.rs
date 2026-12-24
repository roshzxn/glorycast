use std::fs;
use std::path::{Path, PathBuf};

fn copy_dir_files(src: &Path, dst: &Path) -> std::io::Result<usize> {
    if !src.is_dir() {
        return Ok(0);
    }
    fs::create_dir_all(dst)?;
    let mut copied = 0;
    for entry in fs::read_dir(src)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_file()
            && let Some(name) = path.file_name()
        {
            let target = dst.join(name);
            if !target.exists() {
                fs::copy(&path, &target)?;
                copied += 1;
            }
        }
    }
    Ok(copied)
}

fn find_legacy_berachah_data_dir() -> Option<PathBuf> {
    if let Ok(env_dir) = std::env::var("BERACHAH_DATA_DIR") {
        let p = PathBuf::from(env_dir);
        if p.join("state.json").exists() {
            return Some(p);
        }
    }
    let mut candidates = Vec::new();
    if let Some(home) = dirs::home_dir() {
        candidates.push(home.join("Projects/berachah-obs-studio/data"));
    }
    if let Ok(exe) = std::env::current_exe() {
        for ancestor in exe.ancestors() {
            candidates.push(ancestor.join("berachah-obs-studio/data"));
        }
    }
    candidates.push(
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../berachah-obs-studio/data"),
    );
    candidates
        .into_iter()
        .find(|c| c.join("state.json").exists())
}

/// Migrates existing standalone `berachah-obs-studio/data` state, presets, logos, and fonts
/// into GloryCast's broadcast directories on first run without overwriting existing files.
pub fn migrate_legacy_berachah_if_needed(config_dir: &Path, data_dir: &Path) {
    let target_state = config_dir.join("state.json");
    if target_state.exists() {
        return;
    }
    let Some(src_dir) = find_legacy_berachah_data_dir() else {
        return;
    };
    migrate_from_dir(&src_dir, config_dir, data_dir);
}

/// Copies broadcast JSON configs and asset directories from `src_dir` into target dirs.
pub fn migrate_from_dir(src_dir: &Path, config_dir: &Path, data_dir: &Path) {
    if !src_dir.is_dir() {
        return;
    }
    let _ = fs::create_dir_all(config_dir);
    let _ = fs::create_dir_all(data_dir);

    let mut migrated_files = 0usize;
    for json_name in ["state.json", "presets.json", "layer_presets.json"] {
        let src = src_dir.join(json_name);
        let dst = config_dir.join(json_name);
        if src.is_file() && !dst.exists() && fs::copy(&src, &dst).is_ok() {
            migrated_files += 1;
        }
    }
    let logos_copied = copy_dir_files(&src_dir.join("logos"), &data_dir.join("logos")).unwrap_or(0);
    let fonts_copied = copy_dir_files(&src_dir.join("fonts"), &data_dir.join("fonts")).unwrap_or(0);

    if migrated_files > 0 || logos_copied > 0 || fonts_copied > 0 {
        tracing::info!(
            "Migrated Berachah OBS Studio data from {} ({} config file(s), {} logo(s), {} font(s))",
            src_dir.display(),
            migrated_files,
            logos_copied,
            fonts_copied
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrates_legacy_state_logos_and_fonts_non_destructively() {
        let base = std::env::temp_dir().join(format!("vv-bc-mig-{}", uuid::Uuid::new_v4()));
        let src = base.join("legacy-data");
        let cfg = base.join("gc-config/broadcast");
        let dat = base.join("gc-data/broadcast");

        fs::create_dir_all(src.join("logos")).unwrap();
        fs::create_dir_all(src.join("fonts")).unwrap();
        fs::write(src.join("state.json"), r#"{"activePresetId":"test"}"#).unwrap();
        fs::write(src.join("presets.json"), "[]").unwrap();
        fs::write(src.join("logos/custom.png"), b"png").unwrap();
        fs::write(src.join("fonts/custom.ttf"), b"ttf").unwrap();

        migrate_from_dir(&src, &cfg, &dat);
        assert!(cfg.join("state.json").exists());
        assert!(cfg.join("presets.json").exists());
        assert!(dat.join("logos/custom.png").exists());
        assert!(dat.join("fonts/custom.ttf").exists());

        // Subsequent edits in GloryCast must not be overwritten
        fs::write(cfg.join("state.json"), r#"{"activePresetId":"edited"}"#).unwrap();
        migrate_from_dir(&src, &cfg, &dat);
        let content = fs::read_to_string(cfg.join("state.json")).unwrap();
        assert!(content.contains("edited"));

        let _ = fs::remove_dir_all(&base);
    }
}
