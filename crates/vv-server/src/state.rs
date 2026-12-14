use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU16, Ordering};

use anyhow::Result;
use tokio::sync::{Mutex, RwLock, broadcast};
use uuid::Uuid;
use vv_core::{
    AppConfig, AuxControlCmd, AuxState, BibleVersionMeta, CandidateTargetKind, DisplayMonitorInfo,
    LiveSnapshot, LyricsTitleMode, MatchKind, MediaKind, NativeWindowKind, ObsSettings,
    PresentationMode, PresentationState, ScheduleItem, SongRecord, SongSlidePair,
    SongTitleIntroMeta, StageState, ThemePreset, VoiceSettings, WindowManagerCommand,
    WsServerEvent, book_meta, chapters_in_book, parse_song_slides_full, transpose_chord_text,
    verses_in_chapter,
};
use vv_db::{
    AppPaths, LibraryDb, load_config, load_schedule, load_themes, save_config, save_schedule,
    save_themes,
};
use vv_voice::{
    AudioCaptureEvent, AudioCaptureStopper, detect_songs_from_transcript,
    detect_verses_from_transcript, start_capture, transcribe_chunk,
};

use crate::obs::trigger_obs_scene;

pub struct AppState {
    pub db: LibraryDb,
    pub paths: AppPaths,
    pub web_dist_dir: PathBuf,
    pub bound_port: AtomicU16,
    pub native_ui: AtomicBool,
    pub monitors: RwLock<Vec<DisplayMonitorInfo>>,
    pub window_tx: broadcast::Sender<WindowManagerCommand>,
    pub config: RwLock<AppConfig>,
    pub themes: RwLock<Vec<ThemePreset>>,
    pub schedule: RwLock<Vec<ScheduleItem>>,
    pub snapshot: RwLock<LiveSnapshot>,
    pub active_song: RwLock<Option<(SongRecord, Vec<SongSlidePair>)>>,
    pub active_verse: RwLock<Option<(u8, u16, u16)>>,
    pub remote_tokens: RwLock<HashSet<String>>,
    pub tx: broadcast::Sender<WsServerEvent>,
    voice_stopper: Mutex<Option<AudioCaptureStopper>>,
}

impl AppState {
    pub fn new(db: LibraryDb, paths: AppPaths, web_dist_dir: PathBuf) -> Result<Arc<Self>> {
        paths.ensure_dirs()?;
        let config = load_config(&paths)?;
        let themes = load_themes(&paths)?;
        let schedule = load_schedule(&paths)?;

        let mut pres = PresentationState::default();
        if let Some(t) = themes.get(config.active_verse_theme).or_else(|| themes.first()) {
            pres.theme = t.clone();
        }
        pres.background_url = config
            .background_asset
            .as_deref()
            .map(Self::bg_asset_to_url);
        pres.is_video_background = config.is_video_background;
        pres.shaded_background = config.shaded_background;
        pres.layer_color = config.layer_color.clone();
        pres.text1_color = config.text1_color.clone();
        pres.text2_color = config.text2_color.clone();
        pres.enable_transition = config.enable_transition;
        pres.show_date = config.show_date;
        pres.show_vv_logo = config.show_vv_logo;
        pres.show_custom_logo = config.show_custom_logo;
        pres.logo_line1 = config.logo_line1.clone();
        pres.logo_line2 = config.logo_line2.clone();

        let snap = LiveSnapshot {
            presentation: pres,
            aux: AuxState::default(),
            stage: StageState::default(),
            obs: config.obs.clone(),
            voice: Default::default(),
        };

        let (tx, _) = broadcast::channel(64);
        let (window_tx, _) = broadcast::channel(32);
        let default_port = config.remote.port;
        Ok(Arc::new(Self {
            db,
            paths,
            web_dist_dir,
            bound_port: AtomicU16::new(default_port),
            native_ui: AtomicBool::new(false),
            monitors: RwLock::new(Vec::new()),
            window_tx,
            config: RwLock::new(config),
            themes: RwLock::new(themes),
            schedule: RwLock::new(schedule),
            snapshot: RwLock::new(snap),
            active_song: RwLock::new(None),
            active_verse: RwLock::new(None),
            remote_tokens: RwLock::new(HashSet::new()),
            tx,
            voice_stopper: Mutex::new(None),
        }))
    }

    pub async fn broadcast_snapshot(&self) {
        let snap = self.snapshot.read().await.clone();
        let _ = self.tx.send(WsServerEvent::Snapshot(snap));
    }

    fn resolve_versions(&self, cfg: &AppConfig) -> (Option<BibleVersionMeta>, Option<BibleVersionMeta>) {
        let versions = self.db.list_bible_versions().unwrap_or_default();
        let v1 = versions
            .iter()
            .find(|v| v.id == cfg.version1_id)
            .cloned()
            .or_else(|| versions.first().cloned());
        let v2 = cfg
            .version2_id
            .and_then(|id| versions.iter().find(|v| v.id == id).cloned())
            .or_else(|| versions.get(1).cloned());
        (v1, v2)
    }

    fn format_book_label(book: u8, cfg: &AppConfig, v1: Option<&BibleVersionMeta>, v2: Option<&BibleVersionMeta>) -> String {
        let eng = book_meta(book).map(|b| b.english).unwrap_or("Book");
        let n1 = v1
            .and_then(|v| v.booknames.get((book - 1) as usize))
            .map(|s| s.as_str())
            .unwrap_or(eng);
        let n2 = v2
            .and_then(|v| v.booknames.get((book - 1) as usize))
            .map(|s| s.as_str())
            .unwrap_or(eng);
        match cfg.book_name_style {
            0 => eng.to_string(),
            1 => n1.to_string(),
            2 => if n1 == eng { eng.to_string() } else { format!("{n1} ({eng})") },
            3 => if n1 == n2 { n1.to_string() } else { format!("{n1} ({n2})") },
            _ => eng.to_string(),
        }
    }

    pub async fn present_verse(&self, book: u8, chapter: u16, verse: u16) -> Result<()> {
        let cfg = self.config.read().await.clone();
        let themes = self.themes.read().await.clone();
        let (v1_opt, v2_opt) = self.resolve_versions(&cfg);
        let Some(v1) = v1_opt else {
            anyhow::bail!("No Bible version imported yet");
        };

        let row1 = self.db.get_single_verse(v1.id, book, chapter, verse)?;
        let next_row1 = self.db.get_single_verse(v1.id, book, chapter, verse + 1)?;
        let row2 = if cfg.show_dual_in_projector {
            match &v2_opt {
                Some(v2) => self.db.get_single_verse(v2.id, book, chapter, verse)?,
                None => None,
            }
        } else {
            None
        };
        let next_row2 = if cfg.show_dual_in_projector {
            match &v2_opt {
                Some(v2) => self.db.get_single_verse(v2.id, book, chapter, verse + 1)?,
                None => None,
            }
        } else {
            None
        };

        let mut p1_text = row1.map(|r| r.word).unwrap_or_default();
        let mut p2_text = row2.map(|r| r.word);
        let next1 = next_row1.map(|r| r.word);
        let next2 = next_row2.map(|r| r.word);

        if cfg.two_verses_per_slide {
            if let Some(ref n1) = next1 {
                p1_text = format!("{verse}. {p1_text}\n{}. {n1}", verse + 1);
            }
            if let (Some(curr2), Some(n2)) = (p2_text.as_mut(), next2.as_ref()) {
                *curr2 = format!("{verse}. {curr2}\n{}. {n2}", verse + 1);
            }
        }

        let book_label = Self::format_book_label(book, &cfg, Some(&v1), v2_opt.as_ref());
        let ref_text = if cfg.two_verses_per_slide && next1.is_some() {
            format!("{book_label} {chapter}:{verse}-{}", verse + 1)
        } else {
            format!("{book_label} {chapter}:{verse}")
        };

        let obs_scene = cfg.obs.scene_on_verse.clone();
        let obs_cfg = cfg.obs.clone();

        *self.active_verse.write().await = Some((book, chapter, verse));
        *self.active_song.write().await = None;

        {
            let mut snap = self.snapshot.write().await;
            snap.presentation.is_live = true;
            snap.presentation.theme_only = false;
            if let Some(t) = themes.get(cfg.active_verse_theme).or_else(|| themes.first()) {
                snap.presentation.theme = t.clone();
            }
            Self::sync_pres_visuals(&mut snap.presentation, &cfg);
            snap.presentation.mode = PresentationMode::Verse {
                book,
                chapter,
                verse,
                ref_text,
                primary: p1_text,
                secondary: p2_text,
                primary_next: next1,
                secondary_next: next2,
                primary_font: v1.selected_font.clone(),
                secondary_font: v2_opt.as_ref().map(|v| v.selected_font.clone()),
                copyright: v1.copyright.clone(),
                primary_rtl: !v1.left_to_right,
                secondary_rtl: v2_opt.as_ref().map(|v| !v.left_to_right).unwrap_or(false),
            };
            snap.presentation.revision += 1;
            snap.stage.live_chord_title = None;
            snap.stage.live_chord_text = None;
            snap.stage.live_chord_key = None;
        }
        self.broadcast_snapshot().await;
        self.maybe_auto_open_presentation(&cfg).await;

        if obs_cfg.obs_ws_enabled && !obs_scene.is_empty() {
            tokio::spawn(async move {
                let _ = trigger_obs_scene(&obs_cfg, &obs_scene).await;
            });
        }
        Ok(())
    }

    /// Parses a song's slides using the active `AppConfig` split, stanza, `slideseq`,
    /// and Title Intro card settings.
    pub fn parse_slides_for_song(song: &SongRecord, cfg: &AppConfig) -> Vec<SongSlidePair> {
        let intro_meta = if cfg.lyrics_show_title_intro {
            Some(SongTitleIntroMeta {
                title: song.name.clone(),
                title2: if song.title2.trim().is_empty() {
                    None
                } else {
                    Some(song.title2.clone())
                },
                key: if song.key.trim().is_empty() {
                    None
                } else {
                    Some(song.key.clone())
                },
                author: None,
                copyright: if song.copy.trim().is_empty() {
                    None
                } else {
                    Some(song.copy.clone())
                },
            })
        } else {
            None
        };
        parse_song_slides_full(
            &song.lyrics,
            if song.lyrics2.is_empty() {
                None
            } else {
                Some(&song.lyrics2)
            },
            &song.slideseq,
            cfg.effective_lyrics_lines_per_slide(),
            cfg.hide_stanza_number,
            intro_meta.as_ref(),
        )
    }

    fn build_lyrics_presentation_mode(
        song: &SongRecord,
        slides: &[SongSlidePair],
        idx: usize,
        cfg: &AppConfig,
    ) -> PresentationMode {
        let curr = &slides[idx];
        let next = slides.get(idx + 1);
        let show_title_header = if curr.is_title_slide {
            false
        } else {
            match cfg.lyrics_title_mode {
                LyricsTitleMode::Off => false,
                LyricsTitleMode::FirstSlide => {
                    idx == 0 || (slides.first().is_some_and(|s| s.is_title_slide) && idx == 1)
                }
                LyricsTitleMode::AllSlides => true,
            }
        };
        let primary_font = if cfg.lyrics_use_song_font {
            song.font.clone()
        } else {
            String::new()
        };
        let secondary_font = if cfg.lyrics_use_song_font && !song.font2.is_empty() {
            Some(song.font2.clone())
        } else {
            None
        };
        PresentationMode::Lyrics {
            song_id: song.id,
            title: song.name.clone(),
            slide_idx: idx,
            total_slides: slides.len(),
            primary: curr.primary.clone(),
            secondary: if cfg.lyrics_show_secondary {
                curr.secondary.clone()
            } else {
                None
            },
            primary_next: next.map(|n| n.primary.clone()),
            secondary_next: if cfg.lyrics_show_secondary {
                next.and_then(|n| n.secondary.clone())
            } else {
                None
            },
            primary_font,
            secondary_font,
            copyright: song.copy.clone(),
            show_title_header,
            show_slide_counter: cfg.lyrics_show_slide_counter,
            stanza_label: curr.stanza_label.clone(),
            is_title_slide: curr.is_title_slide,
            show_copyright_footer: cfg.lyrics_show_copyright_footer,
        }
    }

    pub async fn present_song_slide(&self, song_id: i64, slide_idx: usize) -> Result<()> {
        let cfg = self.config.read().await.clone();
        let themes = self.themes.read().await.clone();
        let song = self
            .db
            .get_song(song_id)?
            .ok_or_else(|| anyhow::anyhow!("Song {song_id} not found"))?;
        let slides = Self::parse_slides_for_song(&song, &cfg);
        if slides.is_empty() {
            anyhow::bail!("Song has no slides");
        }
        if slide_idx == 0 {
            let _ = self.db.increment_song_usage(song_id);
        }
        let idx = slide_idx.min(slides.len() - 1);
        let mode = Self::build_lyrics_presentation_mode(&song, &slides, idx, &cfg);

        // Lookup optional matching chord sheet for musicians' StageView
        let chord_opt = self
            .db
            .get_chords_for_song(
                if song.subcat.is_empty() { None } else { Some(&song.subcat) },
                Some(&song.name),
            )
            .ok()
            .and_then(|mut list| list.pop());

        let obs_scene = cfg.obs.scene_on_lyrics.clone();
        let obs_cfg = cfg.obs.clone();

        *self.active_song.write().await = Some((song.clone(), slides.clone()));
        *self.active_verse.write().await = None;

        {
            let mut snap = self.snapshot.write().await;
            snap.presentation.is_live = true;
            snap.presentation.theme_only = false;
            if let Some(t) = themes.get(cfg.active_lyrics_theme).or_else(|| themes.first()) {
                snap.presentation.theme = t.clone();
            }
            Self::sync_pres_visuals(&mut snap.presentation, &cfg);
            snap.presentation.mode = mode;
            snap.presentation.revision += 1;
            if let Some(ch) = chord_opt {
                let steps = snap.stage.transpose_steps;
                snap.stage.live_chord_title = Some(ch.title);
                snap.stage.live_chord_key = Some(ch.key);
                snap.stage.live_chord_text = Some(transpose_chord_text(&ch.chords, steps, None));
            } else {
                snap.stage.live_chord_title = None;
                snap.stage.live_chord_text = None;
                snap.stage.live_chord_key = None;
            }
        }
        self.broadcast_snapshot().await;
        self.maybe_auto_open_presentation(&cfg).await;

        if obs_cfg.obs_ws_enabled && !obs_scene.is_empty() {
            tokio::spawn(async move {
                let _ = trigger_obs_scene(&obs_cfg, &obs_scene).await;
            });
        }
        Ok(())
    }

    pub async fn next_slide(&self) -> Result<()> {
        let active_song = self.active_song.read().await.clone();
        if let Some((song, slides)) = active_song {
            let curr_idx = {
                let snap = self.snapshot.read().await;
                match &snap.presentation.mode {
                    PresentationMode::Lyrics { slide_idx, .. } => *slide_idx,
                    _ => 0,
                }
            };
            if curr_idx + 1 < slides.len() {
                return self.present_song_slide(song.id, curr_idx + 1).await;
            }
            return Ok(());
        }
        let active_verse = *self.active_verse.read().await;
        if let Some((b, c, v)) = active_verse {
            let max_v = verses_in_chapter(b, c);
            if v < max_v {
                return self.present_verse(b, c, v + 1).await;
            } else if (c as usize) < chapters_in_book(b) {
                return self.present_verse(b, c + 1, 1).await;
            }
        }
        Ok(())
    }

    pub async fn prev_slide(&self) -> Result<()> {
        let active_song = self.active_song.read().await.clone();
        if let Some((song, _)) = active_song {
            let curr_idx = {
                let snap = self.snapshot.read().await;
                match &snap.presentation.mode {
                    PresentationMode::Lyrics { slide_idx, .. } => *slide_idx,
                    _ => 0,
                }
            };
            if curr_idx > 0 {
                return self.present_song_slide(song.id, curr_idx - 1).await;
            }
            return Ok(());
        }
        let active_verse = *self.active_verse.read().await;
        if let Some((b, c, v)) = active_verse {
            if v > 1 {
                return self.present_verse(b, c, v - 1).await;
            } else if c > 1 {
                let prev_max = verses_in_chapter(b, c - 1);
                return self.present_verse(b, c - 1, prev_max).await;
            }
        }
        Ok(())
    }

    pub async fn toggle_blank(&self) {
        let cfg = self.config.read().await.clone();
        {
            let mut snap = self.snapshot.write().await;
            if matches!(snap.presentation.mode, PresentationMode::Blank) && snap.presentation.is_live {
                snap.presentation.is_live = false;
            } else {
                snap.presentation.is_live = true;
                snap.presentation.mode = PresentationMode::Blank;
            }
            snap.presentation.revision += 1;
        }
        self.broadcast_snapshot().await;
        if cfg.obs.obs_ws_enabled && !cfg.obs.scene_on_blank.is_empty() {
            let s = cfg.obs.scene_on_blank.clone();
            tokio::spawn(async move {
                let _ = trigger_obs_scene(&cfg.obs, &s).await;
            });
        }
    }

    pub async fn present_logo(&self) {
        let cfg = self.config.read().await.clone();
        let asset_url = cfg
            .logo_asset
            .as_deref()
            .or(cfg.background_asset.as_deref())
            .map(Self::bg_asset_to_url)
            .unwrap_or_else(|| "/media/backgrounds/a.jpg".to_string());
        {
            let mut snap = self.snapshot.write().await;
            snap.presentation.is_live = true;
            snap.presentation.theme_only = false;
            snap.presentation.mode = PresentationMode::Logo { asset_url };
            snap.presentation.revision += 1;
        }
        self.broadcast_snapshot().await;
        self.maybe_auto_open_presentation(&cfg).await;
    }

    pub async fn present_media(&self, kind: MediaKind, asset_url: String, fit_contain: bool) {
        let cfg = self.config.read().await.clone();
        {
            let mut snap = self.snapshot.write().await;
            snap.presentation.is_live = true;
            snap.presentation.theme_only = false;
            snap.presentation.mode = PresentationMode::Media {
                kind,
                asset_url,
                fit_contain,
                paused: false,
                muted: false,
            };
            snap.presentation.revision += 1;
        }
        self.broadcast_snapshot().await;
        self.maybe_auto_open_presentation(&cfg).await;
    }

    pub async fn toggle_theme_only(&self) {
        {
            let mut snap = self.snapshot.write().await;
            snap.presentation.theme_only = !snap.presentation.theme_only;
            snap.presentation.revision += 1;
        }
        self.broadcast_snapshot().await;
    }

    pub async fn close_presentation(&self) {
        let cfg = self.config.read().await.clone();
        {
            let mut snap = self.snapshot.write().await;
            snap.presentation.is_live = false;
            snap.presentation.mode = PresentationMode::Blank;
            snap.presentation.revision += 1;
        }
        self.broadcast_snapshot().await;
        self.request_close_window(NativeWindowKind::Projector);
        if cfg.screens.stage_screen_enable {
            self.request_close_window(NativeWindowKind::Stageview);
        }
    }

    pub async fn set_aux_media(
        &self,
        asset_url: Option<String>,
        kind: Option<MediaKind>,
        fit_contain: bool,
        caption: Option<String>,
    ) {
        let cfg = self.config.read().await.clone();
        let should_open = (asset_url.is_some() || caption.is_some()) && cfg.screens.auto_open_on_present;
        {
            let mut snap = self.snapshot.write().await;
            snap.aux.is_live = asset_url.is_some() || caption.is_some();
            snap.aux.asset_url = asset_url;
            snap.aux.kind = kind;
            snap.aux.fit_contain = fit_contain;
            snap.aux.paused = false;
            snap.aux.caption = caption;
            snap.aux.revision += 1;
        }
        self.broadcast_snapshot().await;
        if should_open {
            let _ = self.request_open_window(NativeWindowKind::Aux, None, None).await;
        }
    }

    pub async fn control_aux(&self, cmd: AuxControlCmd) {
        {
            let mut snap = self.snapshot.write().await;
            match cmd {
                AuxControlCmd::TogglePause => snap.aux.paused = !snap.aux.paused,
                AuxControlCmd::ToggleMute => snap.aux.muted = !snap.aux.muted,
                AuxControlCmd::Play => snap.aux.paused = false,
                AuxControlCmd::Pause => snap.aux.paused = true,
            }
            snap.aux.revision += 1;
        }
        self.broadcast_snapshot().await;
    }

    pub async fn close_aux(&self) {
        {
            let mut snap = self.snapshot.write().await;
            snap.aux.is_live = false;
            snap.aux.asset_url = None;
            snap.aux.caption = None;
            snap.aux.revision += 1;
        }
        self.broadcast_snapshot().await;
        self.request_close_window(NativeWindowKind::Aux);
    }

    pub async fn add_song_to_schedule(&self, song_id: i64) -> Result<()> {
        if let Some(song) = self.db.get_song(song_id)? {
            let mut sch = self.schedule.write().await;
            sch.push(ScheduleItem::Song {
                id: Uuid::new_v4().to_string(),
                song_id: song.id,
                title: song.name,
            });
            save_schedule(&self.paths, &sch)?;
        }
        Ok(())
    }

    pub async fn refresh_live_song_if_active(&self, updated_song_id: Option<i64>) -> Result<()> {
        let live_pos = {
            let snap = self.snapshot.read().await;
            match &snap.presentation.mode {
                PresentationMode::Lyrics { song_id, slide_idx, .. } => Some((*song_id, *slide_idx)),
                _ => None,
            }
        };
        let Some((live_id, slide_idx)) = live_pos else {
            return Ok(());
        };
        if let Some(target_id) = updated_song_id
            && target_id != live_id
        {
            return Ok(());
        }
        let cfg = self.config.read().await.clone();
        let themes = self.themes.read().await.clone();
        let Some(song) = self.db.get_song(live_id)? else {
            return Ok(());
        };
        let slides = Self::parse_slides_for_song(&song, &cfg);
        if slides.is_empty() {
            return Ok(());
        }
        let idx = slide_idx.min(slides.len() - 1);
        let mode = Self::build_lyrics_presentation_mode(&song, &slides, idx, &cfg);
        *self.active_song.write().await = Some((song, slides));
        {
            let mut snap = self.snapshot.write().await;
            if let Some(t) = themes.get(cfg.active_lyrics_theme).or_else(|| themes.first()) {
                snap.presentation.theme = t.clone();
            }
            Self::sync_pres_visuals(&mut snap.presentation, &cfg);
            snap.presentation.mode = mode;
            snap.presentation.revision += 1;
        }
        self.broadcast_snapshot().await;
        Ok(())
    }

    pub async fn save_and_sync_config(&self, mut new_cfg: AppConfig) -> Result<()> {
        if new_cfg.lyrics_lines_per_slide > 0 {
            new_cfg.show_lyrics_two_lines = new_cfg.lyrics_lines_per_slide == 2;
        }
        new_cfg.obs.normalize();
        save_config(&self.paths, &new_cfg)?;
        {
            let mut cfg_w = self.config.write().await;
            *cfg_w = new_cfg.clone();
        }
        let themes = self.themes.read().await.clone();
        let is_lyrics_live = {
            let mut snap = self.snapshot.write().await;
            snap.obs = new_cfg.obs.clone();
            Self::sync_pres_visuals(&mut snap.presentation, &new_cfg);
            if matches!(snap.presentation.mode, PresentationMode::Verse { .. }) {
                if let Some(t) = themes.get(new_cfg.active_verse_theme) {
                    snap.presentation.theme = t.clone();
                }
                snap.presentation.revision += 1;
                false
            } else if matches!(snap.presentation.mode, PresentationMode::Lyrics { .. }) {
                if let Some(t) = themes.get(new_cfg.active_lyrics_theme) {
                    snap.presentation.theme = t.clone();
                }
                true
            } else {
                snap.presentation.revision += 1;
                false
            }
        };
        if is_lyrics_live {
            self.refresh_live_song_if_active(None).await?;
        } else {
            self.broadcast_snapshot().await;
        }
        Ok(())
    }

    pub async fn save_and_sync_themes(&self, new_themes: Vec<ThemePreset>) -> Result<()> {
        save_themes(&self.paths, &new_themes)?;
        *self.themes.write().await = new_themes.clone();
        let cfg = self.config.read().await.clone();
        {
            let mut snap = self.snapshot.write().await;
            if matches!(snap.presentation.mode, PresentationMode::Verse { .. }) {
                if let Some(t) = new_themes.get(cfg.active_verse_theme).or_else(|| new_themes.first()) {
                    snap.presentation.theme = t.clone();
                    snap.presentation.revision += 1;
                }
            } else if matches!(snap.presentation.mode, PresentationMode::Lyrics { .. }) {
                if let Some(t) = new_themes.get(cfg.active_lyrics_theme).or_else(|| new_themes.first()) {
                    snap.presentation.theme = t.clone();
                    snap.presentation.revision += 1;
                }
            }
        }
        self.broadcast_snapshot().await;
        Ok(())
    }

    pub async fn update_obs_settings(&self, obs: ObsSettings) -> Result<()> {
        let mut cfg = self.config.read().await.clone();
        cfg.obs = obs;
        self.save_and_sync_config(cfg).await
    }

    pub async fn ingest_transcript(self: &Arc<Self>, transcript: String) -> Result<()> {
        let cfg = self.config.read().await.clone();
        let mut candidates = detect_verses_from_transcript(
            &self.db,
            cfg.version1_id,
            &transcript,
            cfg.voice.min_candidate_confidence,
        );
        // Bilingual fallback: if primary Bible (e.g. Tamil) yields no phrase hits, check secondary/other versions
        if !candidates.iter().any(|c| c.match_kind == MatchKind::PhraseMatch) {
            let versions = self.db.list_bible_versions().unwrap_or_default();
            let mut try_ids: Vec<i64> = Vec::new();
            if let Some(v2) = cfg.version2_id {
                try_ids.push(v2);
            }
            for v in versions {
                if v.id != cfg.version1_id && !try_ids.contains(&v.id) {
                    try_ids.push(v.id);
                }
            }
            for vid in try_ids {
                let extra = detect_verses_from_transcript(
                    &self.db,
                    vid,
                    &transcript,
                    cfg.voice.min_candidate_confidence,
                );
                if extra.iter().any(|c| c.match_kind == MatchKind::PhraseMatch) {
                    for e in extra {
                        if !candidates.iter().any(|c| c.book == e.book && c.chapter == e.chapter && c.verse == e.verse) {
                            candidates.push(e);
                        }
                    }
                    break;
                }
            }
        }
        let song_candidates = detect_songs_from_transcript(
            &self.db,
            &transcript,
            cfg.voice.min_candidate_confidence,
        );
        for sc in song_candidates {
            if !candidates
                .iter()
                .any(|c| c.kind == CandidateTargetKind::Song && c.song_id == sc.song_id)
            {
                candidates.push(sc);
            }
        }
        candidates.sort_by(|a, b| {
            b.confidence
                .partial_cmp(&a.confidence)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        let auto_hit = cfg.voice.auto_project_threshold.and_then(|thr| {
            candidates
                .first()
                .filter(|c| {
                    matches!(
                        c.match_kind,
                        MatchKind::SpokenReference | MatchKind::SongTitleMatch
                    ) && c.confidence >= thr
                })
                .cloned()
        });

        {
            let mut snap = self.snapshot.write().await;
            snap.voice.last_transcript = transcript;
            for c in candidates.into_iter().rev() {
                snap.voice.candidates.retain(|x| match (c.kind, x.kind) {
                    (CandidateTargetKind::Song, CandidateTargetKind::Song) => x.song_id != c.song_id,
                    (CandidateTargetKind::Verse, CandidateTargetKind::Verse) => {
                        !(x.book == c.book && x.chapter == c.chapter && x.verse == c.verse)
                    }
                    _ => true,
                });
                snap.voice.candidates.insert(0, c);
            }
            snap.voice.candidates.truncate(12);
        }
        self.broadcast_snapshot().await;

        if let Some(hit) = auto_hit {
            match hit.kind {
                CandidateTargetKind::Song => {
                    if let Some(song_id) = hit.song_id {
                        let _ = self.present_song_slide(song_id, 0).await;
                    }
                }
                CandidateTargetKind::Verse => {
                    let _ = self.present_verse(hit.book, hit.chapter, hit.verse).await;
                }
            }
        }
        Ok(())
    }

    pub async fn start_voice_listener(self: &Arc<Self>, voice_cfg: Option<VoiceSettings>) -> Result<String> {
        if let Some(vc) = voice_cfg {
            let mut cfg = self.config.read().await.clone();
            cfg.voice = vc;
            self.save_and_sync_config(cfg).await?;
        }
        self.stop_voice_listener().await;

        let cfg = self.config.read().await.clone();
        let (ev_tx, mut ev_rx) = tokio::sync::mpsc::channel::<AudioCaptureEvent>(32);
        let (stopper, actual_device) = start_capture(cfg.voice.input_device.clone(), ev_tx)?;

        *self.voice_stopper.lock().await = Some(stopper);
        {
            let mut snap = self.snapshot.write().await;
            snap.voice.listening = true;
            snap.voice.device_name = Some(actual_device.clone());
            snap.voice.provider = format!("{:?}", cfg.voice.provider).to_lowercase();
        }
        self.broadcast_snapshot().await;

        let weak = Arc::downgrade(self);
        tokio::spawn(async move {
            while let Some(ev) = ev_rx.recv().await {
                let Some(state) = weak.upgrade() else {
                    break;
                };
                match ev {
                    AudioCaptureEvent::LevelRms(rms) => {
                        let _ = state.tx.send(WsServerEvent::VoiceLevel { rms });
                    }
                    AudioCaptureEvent::SpeechChunk16k(pcm) => {
                        let v_cfg = state.config.read().await.voice.clone();
                        match transcribe_chunk(&v_cfg, &pcm).await {
                            Ok(txt) if !txt.is_empty() => {
                                let _ = state.ingest_transcript(txt).await;
                            }
                            Ok(_) => {}
                            Err(e) => {
                                tracing::warn!("STT chunk error: {e}");
                            }
                        }
                    }
                }
            }
        });

        Ok(actual_device)
    }

    pub async fn stop_voice_listener(&self) {
        if let Some(stopper) = self.voice_stopper.lock().await.take() {
            stopper.stop();
        }
        {
            let mut snap = self.snapshot.write().await;
            snap.voice.listening = false;
            snap.voice.level_rms = 0.0;
        }
        self.broadcast_snapshot().await;
    }

    pub async fn accept_voice_candidate(&self, candidate_id: &str) -> Result<()> {
        let found = {
            let snap = self.snapshot.read().await;
            snap.voice
                .candidates
                .iter()
                .find(|c| c.id == candidate_id)
                .cloned()
        };
        if let Some(c) = found {
            match c.kind {
                CandidateTargetKind::Song => {
                    let song_id = c
                        .song_id
                        .ok_or_else(|| anyhow::anyhow!("Song candidate missing song_id"))?;
                    self.present_song_slide(song_id, 0).await?;
                }
                CandidateTargetKind::Verse => {
                    self.present_verse(c.book, c.chapter, c.verse).await?;
                }
            }
            let mut snap = self.snapshot.write().await;
            snap.voice.candidates.retain(|x| x.id != candidate_id);
        }
        self.broadcast_snapshot().await;
        Ok(())
    }

    pub async fn dismiss_voice_candidate(&self, candidate_id: &str) {
        {
            let mut snap = self.snapshot.write().await;
            snap.voice.candidates.retain(|x| x.id != candidate_id);
        }
        self.broadcast_snapshot().await;
    }

    pub fn set_bound_port(&self, port: u16) {
        self.bound_port.store(port, Ordering::Relaxed);
    }

    pub async fn set_native_ui(&self, monitors: Vec<DisplayMonitorInfo>) {
        self.native_ui.store(true, Ordering::Relaxed);
        *self.monitors.write().await = monitors;
    }

    pub fn is_native_ui(&self) -> bool {
        self.native_ui.load(Ordering::Relaxed)
    }

    pub fn subscribe_windows(&self) -> broadcast::Receiver<WindowManagerCommand> {
        self.window_tx.subscribe()
    }

    pub fn resolve_window_target(
        kind: NativeWindowKind,
        cfg: &AppConfig,
        monitors: &[DisplayMonitorInfo],
        override_mon: Option<usize>,
        override_full: Option<bool>,
    ) -> (Option<usize>, bool) {
        let clamp_mon = |m: usize| {
            if monitors.is_empty() {
                None
            } else {
                Some(m.min(monitors.len() - 1))
            }
        };
        match kind {
            NativeWindowKind::Projector => {
                let mon = override_mon
                    .or(cfg.screens.main_monitor_index)
                    .or_else(|| if monitors.len() > 1 { Some(1) } else { Some(0) });
                let full = override_full
                    .or(cfg.screens.main_fullscreen)
                    .unwrap_or_else(|| monitors.len() > 1);
                (mon.and_then(clamp_mon), full)
            }
            NativeWindowKind::Stageview => {
                let mon = override_mon.or(cfg.screens.stage_monitor_index).or(Some(0));
                let full = override_full.unwrap_or(cfg.screens.stage_fullscreen);
                (mon.and_then(clamp_mon), full)
            }
            NativeWindowKind::Aux => {
                let mon = override_mon
                    .or(cfg.screens.aux_monitor_index)
                    .or_else(|| if monitors.len() > 1 { Some(1) } else { Some(0) });
                let full = override_full.unwrap_or(cfg.screens.aux_fullscreen);
                (mon.and_then(clamp_mon), full)
            }
            NativeWindowKind::Obs | NativeWindowKind::Remote => {
                let mon = override_mon.or(Some(0)).and_then(clamp_mon);
                let full = override_full.unwrap_or(false);
                (mon, full)
            }
        }
    }

    pub fn window_url(&self, kind: NativeWindowKind) -> String {
        let port = self.bound_port.load(Ordering::Relaxed);
        let path = match kind {
            NativeWindowKind::Projector => "projector",
            NativeWindowKind::Stageview => "stageview",
            NativeWindowKind::Aux => "aux",
            NativeWindowKind::Obs => "obs",
            NativeWindowKind::Remote => "remote",
        };
        format!("http://127.0.0.1:{port}/{path}")
    }

    pub async fn request_open_window(
        &self,
        kind: NativeWindowKind,
        override_mon: Option<usize>,
        override_full: Option<bool>,
    ) -> bool {
        if !self.is_native_ui() {
            return false;
        }
        let cfg = self.config.read().await.clone();
        let monitors = self.monitors.read().await.clone();
        let (monitor_index, fullscreen) =
            Self::resolve_window_target(kind, &cfg, &monitors, override_mon, override_full);
        let url = self.window_url(kind);
        let _ = self.window_tx.send(WindowManagerCommand::Open {
            kind,
            monitor_index,
            fullscreen,
            url,
        });
        true
    }

    pub fn request_close_window(&self, kind: NativeWindowKind) {
        if self.is_native_ui() {
            let _ = self.window_tx.send(WindowManagerCommand::Close { kind });
        }
    }

    pub fn request_toggle_fullscreen(&self, kind: NativeWindowKind) {
        if self.is_native_ui() {
            let _ = self
                .window_tx
                .send(WindowManagerCommand::ToggleFullscreen { kind });
        }
    }

    async fn maybe_auto_open_presentation(&self, cfg: &AppConfig) {
        if !self.is_native_ui() || !cfg.screens.auto_open_on_present {
            return;
        }
        if cfg.screens.main_screen_enable {
            let _ = self
                .request_open_window(NativeWindowKind::Projector, None, None)
                .await;
        }
        if cfg.screens.stage_screen_enable {
            let _ = self
                .request_open_window(NativeWindowKind::Stageview, None, None)
                .await;
        }
    }

    fn bg_asset_to_url(raw: &str) -> String {
        if raw.starts_with('/') || raw.starts_with("http://") || raw.starts_with("https://") {
            raw.to_string()
        } else {
            format!("/media/backgrounds/{raw}")
        }
    }

    fn sync_pres_visuals(pres: &mut PresentationState, cfg: &AppConfig) {
        pres.background_url = cfg
            .background_asset
            .as_deref()
            .map(Self::bg_asset_to_url);
        pres.is_video_background = cfg.is_video_background;
        pres.shaded_background = cfg.shaded_background;
        pres.layer_color = cfg.layer_color.clone();
        pres.text1_color = cfg.text1_color.clone();
        pres.text2_color = cfg.text2_color.clone();
        pres.enable_transition = cfg.enable_transition;
        pres.show_date = cfg.show_date;
        pres.show_vv_logo = cfg.show_vv_logo;
        pres.show_custom_logo = cfg.show_custom_logo;
        pres.logo_line1 = cfg.logo_line1.clone();
        pres.logo_line2 = cfg.logo_line2.clone();
    }
}
