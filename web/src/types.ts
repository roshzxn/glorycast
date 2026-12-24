export type UiThemeKind = "oled" | "midnight";
export type LyricsTitleMode = "off" | "first_slide" | "all_slides";
export type Justification = "left" | "center" | "right";
export type VerticalAlign = "top" | "center" | "bottom";
export type MediaKind = "image" | "video" | "audio";
export type ObsBgMode = "transparent" | "green_screen";
export type ObsPosition =
  | "bottom_third"
  | "bottom_left"
  | "bottom_right"
  | "top_third"
  | "top_left"
  | "top_right"
  | "full_overlay";
export type ObsCardVariant =
  | "accent_bar"
  | "glass_card"
  | "gradient_banner"
  | "split_badge"
  | "floating_outline"
  | "broadcast_ticker";
export type ObsAnimationKind = "slide_up" | "slide_left" | "fade" | "zoom_soft" | "none";
export type SttProviderKind = "whisper_local_cli" | "open_ai_compatible" | "transcript_only";
export type CandidateTargetKind = "verse" | "song";
export type MatchKind =
  | "spoken_reference"
  | "phrase_match"
  | "song_title_match"
  | "song_lyric_match";

export interface BibleVersionMeta {
  id: number;
  name: string;
  file_slug: string;
  selected_font: string;
  copyright: string;
  left_to_right: boolean;
  booknames: string[];
}

export interface BibleVerseRow {
  book: number;
  chapter: number;
  verse: number;
  word: string;
}

export interface BibleSearchHit {
  version_id: number;
  book: number;
  chapter: number;
  verse: number;
  word: string;
  rank: number;
}

export interface CrossReferenceItem {
  book: number;
  start_chapter: number;
  start_verse: number;
  end_chapter: number;
  end_verse: number;
  weight: number;
  verse_text: string;
}

export interface SongSummary {
  id: number;
  name: string;
  title2: string;
  category: string;
  subcat: string;
  font: string;
  chordsavailable: boolean;
}

export interface SongRecord {
  id: number;
  name: string;
  title2: string;
  category: string;
  subcat: string;
  font: string;
  font2: string;
  lyrics: string;
  lyrics2: string;
  slideseq: string;
  key: string;
  tags: string;
  copy: string;
  notes: string;
  yvideo: string;
  bkgndfname: string;
  timestamp: string;
  rating: number;
  chordsavailable: boolean;
  usagecount: number;
}

export interface SongSlidePair {
  index: number;
  primary: string;
  secondary?: string | null;
  stanza_label?: string | null;
  is_title_slide?: boolean;
}

export interface ChordRecord {
  id: number;
  title: string;
  lyrics: string;
  chords: string;
  key: string;
  chordsby: string;
  timestamp: string;
  bpm: number;
  notes: string;
  timesignature: string;
  rhythm: string;
  complexity: string;
  tags: string;
  rating: number;
  original: boolean;
  usagecount: number;
  category: string;
  additional: string;
  songnum: string;
}

export interface ThemePreset {
  theme_name: string;
  theme_description: string;
  content1_left: number;
  content1_top: number;
  content1_right: number;
  content1_bottom: number;
  content2_left: number;
  content2_top: number;
  content2_right: number;
  content2_bottom: number;
  show_primary_lang: boolean;
  enable_uppercase: boolean;
  enable_border: boolean;
  enable_black_box: boolean;
  swap_translations: boolean;
  enable_line_wrap: boolean;
  enable_shadow: boolean;
  enable_header_box: boolean;
  enable_outline: boolean;
  max_font_size: number;
  line_height: string;
  justification: Justification;
  header_left?: number;
  header_top?: number;
  header_right?: number;
  header_bottom?: number;
  header_auto_width?: boolean;
  header_font?: string;
  header_font_size?: number;
  header_bg_color?: string;
  header_bg_opacity?: number;
  header_text_color?: string;
  header_radius?: number;
  primary_font?: string;
  secondary_font?: string;
  font_weight?: number;
  min_font_size?: number;
  letter_spacing?: number;
  outline_width?: number;
  outline_color?: string;
  shadow_blur?: number;
  shadow_color?: string;
  vertical_align?: VerticalAlign;
  proportional_split?: boolean;
  text1_color_override?: string;
  text2_color_override?: string;
  box_bg_color?: string;
  box_bg_opacity?: number;
  box_border_color?: string;
  box_border_width?: number;
  box_radius?: number;
  background_override?: string;
  overlay_scrim_opacity?: number;
}

export type ScheduleItem =
  | { kind: "verse"; id: string; book: number; chapter: number; verse: number; label: string }
  | { kind: "song"; id: string; song_id: number; title: string }
  | { kind: "note"; id: string; title: string; body: string }
  | { kind: "media"; id: string; title: string; asset_url: string; media_kind: MediaKind };

export interface ObsOverlayStyle {
  preset_id: string;
  variant: ObsCardVariant;
  animation: ObsAnimationKind;
  max_width_pct: number;
  edge_margin_px: number;
  padding_x_px: number;
  padding_y_px: number;
  border_radius_px: number;
  text_align: Justification;
  bg_color: string;
  bg_color_secondary: string;
  bg_opacity: number;
  backdrop_blur_px: number;
  border_width_px: number;
  border_color: string;
  border_opacity: number;
  accent_color: string;
  accent_width_px: number;
  show_header_badge: boolean;
  header_uppercase: boolean;
  header_bg_color: string;
  header_bg_opacity: number;
  header_text_color: string;
  header_font_size_px: number;
  primary_font: string;
  primary_font_size_px: number;
  primary_color: string;
  primary_weight: number;
  secondary_font: string;
  secondary_font_size_px: number;
  secondary_color: string;
  text_shadow: boolean;
  text_outline_px: number;
  text_outline_color: string;
  show_copyright: boolean;
}

export interface ObsPreset {
  id: string;
  name: string;
  description: string;
  position: ObsPosition;
  style: ObsOverlayStyle;
}

export interface ObsSettings {
  enabled?: boolean;
  verse_enable?: boolean;
  song_enable?: boolean;
  bg_mode: ObsBgMode;
  theme_index: number;
  show_secondary: boolean;
  position: ObsPosition;
  song_separate?: boolean;
  song_position?: ObsPosition;
  song_show_secondary?: boolean;
  song_max_lines?: number;
  song_style?: ObsOverlayStyle;
  obs_ws_enabled: boolean;
  obs_ws_url: string;
  obs_ws_password: string;
  scene_on_verse: string;
  scene_on_lyrics: string;
  scene_on_blank: string;
  test_overlay?: boolean;
  style?: ObsOverlayStyle;
  custom_presets?: ObsPreset[];
}

export interface RemoteSettings {
  enabled: boolean;
  port: number;
  require_pin: boolean;
  pin: string;
  legacy_http_compat: boolean;
}

export interface VoiceSettings {
  enabled: boolean;
  input_device: string | null;
  provider: SttProviderKind;
  api_endpoint: string;
  api_key: string;
  model_name: string;
  language_hint: string;
  auto_project_threshold: number | null;
  min_candidate_confidence: number;
}

export interface DisplayMonitorInfo {
  index: number;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  is_primary: boolean;
}

export type NativeWindowKind = "projector" | "stageview" | "aux" | "obs" | "remote";

export interface ScreenSettings {
  main_screen_enable: boolean;
  main_verse_enable?: boolean;
  main_song_enable?: boolean;
  main_monitor_index: number | null;
  main_fullscreen: boolean | null;
  stage_screen_enable: boolean;
  stage_output_enable?: boolean;
  stage_verse_enable?: boolean;
  stage_song_enable?: boolean;
  stage_monitor_index: number | null;
  stage_fullscreen: boolean;
  aux_screen_enable?: boolean;
  aux_monitor_index: number | null;
  aux_fullscreen: boolean;
  auto_open_on_present: boolean;
}

export interface AppConfig {
  version1_id: number;
  version2_id: number | null;
  show_dual_in_projector: boolean;
  two_verses_per_slide: boolean;
  book_name_style: number;
  book_selection_in_english: boolean;
  dark_mode: boolean;
  ui_theme?: UiThemeKind;
  active_verse_theme: number;
  active_lyrics_theme: number;
  background_asset: string | null;
  is_video_background: boolean;
  logo_asset: string | null;
  shaded_background: boolean;
  layer_color: string;
  text1_color: string;
  text2_color: string;
  song_visuals_separate?: boolean;
  song_background_asset?: string | null;
  song_is_video_background?: boolean;
  song_shaded_background?: boolean;
  song_layer_color?: string;
  song_text1_color?: string;
  song_text2_color?: string;
  enable_transition: boolean;
  show_date: boolean;
  show_vv_logo: boolean;
  show_custom_logo: boolean;
  logo_line1: string;
  logo_line2: string;
  show_lyrics_two_lines: boolean;
  hide_stanza_number: boolean;
  lyrics_lines_per_slide?: number;
  lyrics_title_mode?: LyricsTitleMode;
  lyrics_show_slide_counter?: boolean;
  lyrics_show_secondary?: boolean;
  lyrics_use_song_font?: boolean;
  lyrics_show_title_intro?: boolean;
  lyrics_show_copyright_footer?: boolean;
  obs: ObsSettings;
  remote: RemoteSettings;
  voice: VoiceSettings;
  screens?: ScreenSettings;
  stage_monitor?: StageMonitorSettings;
}

export type PresentationMode =
  | { type: "blank" }
  | { type: "logo"; asset_url: string }
  | {
      type: "verse";
      book: number;
      chapter: number;
      verse: number;
      ref_text: string;
      primary: string;
      secondary?: string | null;
      primary_next?: string | null;
      secondary_next?: string | null;
      primary_font: string;
      secondary_font?: string | null;
      copyright: string;
      primary_rtl: boolean;
      secondary_rtl: boolean;
    }
  | {
      type: "lyrics";
      song_id: number;
      title: string;
      slide_idx: number;
      total_slides: number;
      primary: string;
      secondary?: string | null;
      primary_next?: string | null;
      secondary_next?: string | null;
      primary_font: string;
      secondary_font?: string | null;
      copyright: string;
      show_title_header?: boolean;
      show_slide_counter?: boolean;
      stanza_label?: string | null;
      is_title_slide?: boolean;
      show_copyright_footer?: boolean;
      obs_primary?: string;
      obs_secondary?: string | null;
      obs_sub_index?: number;
      obs_sub_count?: number;
    }
  | {
      type: "media";
      kind: MediaKind;
      asset_url: string;
      fit_contain: boolean;
      paused: boolean;
      muted: boolean;
    };

export interface PresentationState {
  is_live: boolean;
  theme_only: boolean;
  mode: PresentationMode;
  theme: ThemePreset;
  background_url: string | null;
  is_video_background: boolean;
  shaded_background: boolean;
  layer_color: string;
  text1_color: string;
  text2_color: string;
  song_visuals_separate?: boolean;
  song_background_asset?: string | null;
  song_is_video_background?: boolean;
  song_shaded_background?: boolean;
  song_layer_color?: string;
  song_text1_color?: string;
  song_text2_color?: string;
  enable_transition: boolean;
  show_date: boolean;
  show_vv_logo: boolean;
  show_custom_logo: boolean;
  logo_line1: string;
  logo_line2: string;
  revision: number;
}

export interface AuxState {
  is_live: boolean;
  asset_url: string | null;
  kind: MediaKind | null;
  fit_contain: boolean;
  paused: boolean;
  muted: boolean;
  caption: string | null;
  revision: number;
}

export interface StageMonitorSettings {
  show_time: boolean;
  show_header: boolean;
  show_up_next: boolean;
  show_secondary: boolean;
  show_chords: boolean;
  mirror_program: boolean;
  green_screen: boolean;
  bg_color: string;
  primary_color: string;
  secondary_color: string;
  primary_font: string;
  max_font_size: number;
  padding_px: number;
  text_align: Justification;
  up_next_font_size?: number;
  up_next_color?: string;
  chord_font_size?: number;
}

export interface StageState {
  alert_message: string;
  show_time: boolean;
  green_screen: boolean;
  live_chord_title: string | null;
  live_chord_key: string | null;
  live_chord_text: string | null;
  transpose_steps: number;
  settings?: StageMonitorSettings;
}

export interface DetectionCandidate {
  id: string;
  kind?: CandidateTargetKind;
  transcript_snippet: string;
  book: number;
  chapter: number;
  verse: number;
  end_verse: number | null;
  song_id?: number | null;
  title?: string;
  ref_label: string;
  preview_text: string;
  confidence: number;
  match_kind: MatchKind;
  detected_at_ms: number;
}

export interface VoiceStatus {
  listening: boolean;
  device_name: string | null;
  provider: string;
  level_rms: number;
  last_transcript: string;
  candidates: DetectionCandidate[];
}

export interface LiveSnapshot {
  presentation: PresentationState;
  aux: AuxState;
  stage: StageState;
  obs: ObsSettings;
  voice: VoiceStatus;
  screens?: ScreenSettings;
}

export interface AudioDeviceInfo {
  name: string;
  is_default: boolean;
  is_monitor_hint: boolean;
  channels: number;
  sample_rate: number;
}

export interface RemoteInfo {
  lan_ip: string;
  port: number;
  remote_url: string;
  operator_url?: string;
  broadcast_url?: string;
  overlay_url?: string;
  obs_url: string;
  obs_local_url?: string;
  obs_verse_url?: string;
  obs_song_url?: string;
  require_pin: boolean;
  version1_id?: number;
  qr_svg: string;
}

export interface OnlineBibleCatalogItem {
  id: string;
  language: string;
  name: string;
  url: string;
  format: string;
  license_note: string;
  recommended_font: string;
}

export interface OnlineBibleCatalogResponse {
  source: "live" | "cached" | string;
  source_url: string;
  items: OnlineBibleCatalogItem[];
}
