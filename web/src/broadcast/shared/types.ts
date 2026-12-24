export type TickerSeparator = "cross" | "dot" | "diamond" | "bar";
export type TickerEntranceAnim = "slide_up" | "curtain_wipe" | "expand_center" | "fade";

export type LowerThirdPosition = "bottom_left" | "bottom_center" | "bottom_right";
export type LowerThirdLayoutVariant =
  | "berachah_card"
  | "minimal_split"
  | "editorial_boxes"
  | "outline_frame"
  | "racing_cyber"
  | "diagonal_slash"
  | "bold_shadow"
  | "golden_ornamental"
  | "live_callout"
  | "glass_pill_capsule"
  | "newspaper_headline"
  | "sidebar_drawer"
  | "liquid_ribbon_tag"
  | "berachah_full_banner";
export type LowerThirdAnimation =
  | "anchor_unfold"
  | "slide_wipe"
  | "glass_rise"
  | "split_ribbon"
  | "cinema_fade"
  | "curtain_reveal"
  | "elastic_pop"
  | "flip_unfold"
  | "glitch_flicker"
  | "kinetic_split"
  | "diagonal_sweep";
export type LogoShape = "circle" | "rounded_square" | "none";
export type LogoEntrance = "spin_settle" | "pop_scale" | "fade";

export type ContactPosition =
  | "bottom_right"
  | "bottom_center"
  | "bottom_left"
  | "top_right"
  | "top_center"
  | "top_left";
export type ContactLayoutVariant =
  | "studio_card"
  | "compact_pill"
  | "split_badge_card"
  | "minimal_strip"
  | "full_banner";
export type ContactIconShape = "squircle" | "circle" | "none";
export type ContactAnimation =
  | "obsidian_scan"
  | "brand_ribbon"
  | "glass_pop"
  | "minimal_slide";
export type ContactIconKind =
  | "phone"
  | "whatsapp"
  | "prayer"
  | "giving"
  | "globe"
  | "logo";

export interface LayerStyleOverride {
  useCustomColors: boolean;
  bgPrimary: string;
  bgSecondary: string;
  bgOpacity: number;
  backdropBlurPx: number;
  borderColor: string;
  borderOpacity: number;
  borderWidthPx: number;
  borderRadiusPx: number;
  accentPrimary: string;
  accentSecondary: string;
  badgeBg: string;
  badgeText: string;
  textPrimary: string;
  textSecondary: string;
  accentGlow: boolean;
  textShadow: boolean;
  enableSheen: boolean;
  fontFamily: string;
  tamilFontFamily: string;
}

export interface ContactCustomStyle extends LayerStyleOverride {
  layoutVariant: ContactLayoutVariant;
  labelFontSizePx: number;
  numberFontSizePx: number;
  subTextFontSizePx: number;
  letterSpacingPx: number;
  paddingX: number;
  paddingY: number;
  showIcon: boolean;
  iconShape: ContactIconShape;
  iconSizePx: number;
  showSpine: boolean;
  showDivider: boolean;
  showPulseRing: boolean;
  showScanBeam: boolean;
  logoId: string;
  iconBgPrimary: string;
  iconBgSecondary: string;
}

export interface OverlayThemeStyle {
  bgPrimary: string;
  bgSecondary: string;
  bgOpacity: number;
  backdropBlurPx: number;
  borderColor: string;
  borderOpacity: number;
  borderWidthPx: number;
  borderRadiusPx: number;
  accentPrimary: string;
  accentSecondary: string;
  accentGlow: boolean;
  badgeBg: string;
  badgeText: string;
  textPrimary: string;
  textSecondary: string;
  primaryFont: string;
  tamilFont: string;
  textShadow: boolean;
  enableSheen: boolean;
}

export interface TickerItem {
  id: string;
  label: string;
  text: string;
  enabled: boolean;
}

export type OverlaySourceId = "ticker" | "lowerThird" | "contact" | "banner";

export type BannerLayoutVariant =
  | "center_logo_solid"
  | "split_accent_band"
  | "floating_wide_card"
  | "top_bar_ribbon";

export type BannerAnimation =
  | "slide_up"
  | "curtain_reveal"
  | "cinema_fade"
  | "elastic_pop"
  | "wipe_left";

export interface BannerItem {
  id: string;
  leftTitle: string;
  rightHeading: string;
  rightSubtext: string;
  badgeText: string;
  logoId: string;
}

export interface BannerConfig {
  visible: boolean;
  items: BannerItem[];
  activeItemId: string | null;
  layoutVariant: BannerLayoutVariant;
  animation: BannerAnimation;
  position: "bottom" | "center" | "top";
  bottomOffsetPx: number;
  horizontalMarginPx: number;
  heightPx: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  logoSizePx: number;
  showLogo: boolean;
  logoShape: LogoShape;
  leftFontSizePx: number;
  rightHeadingFontSizePx: number;
  rightSubtextFontSizePx: number;
  leftFontWeight: number;
  rightFontWeight: number;
  showBadge: boolean;
  showDividerLine: boolean;
  paddingX: number;
  paddingY: number;
  style: LayerStyleOverride;
}

export interface SceneLayoutConfig {
  order: OverlaySourceId[];
  locked: Record<OverlaySourceId, boolean>;
}

export interface TickerConfig {
  visible: boolean;
  items: TickerItem[];
  speedPxPerSec: number;
  heightPx: number;
  bottomOffsetPx: number;
  horizontalMarginPx: number;
  offsetX: number;
  scale: number;
  fontSizePx: number;
  fontWeight: number;
  itemGapPx: number;
  edgeFadePx: number;
  pauseScroll: boolean;
  uppercase: boolean;
  showBadge: boolean;
  badgeText: string;
  showLogoInBadge: boolean;
  liveDotPulse: boolean;
  separator: TickerSeparator;
  entranceAnim: TickerEntranceAnim;
  style: LayerStyleOverride;
}

export interface LowerThirdItem {
  id: string;
  name: string;
  role: string;
  subLabel: string;
  badgeText: string;
  logoId: string;
}

export interface LowerThirdTrigger {
  id: string;
  itemId: string;
  startedAtMs: number;
  action: "show" | "hide";
  autoHideSec: number;
}

export interface LowerThirdConfig {
  items: LowerThirdItem[];
  activeItemId: string | null;
  visible: boolean;
  layoutVariant: LowerThirdLayoutVariant;
  position: LowerThirdPosition;
  animation: LowerThirdAnimation;
  autoHideSec: number;
  inDurationMs: number;
  outDurationMs: number;
  logoShape: LogoShape;
  logoSizePx: number;
  logoGlow: boolean;
  logoEntrance: LogoEntrance;
  logoPosition: "left" | "right";
  textAlign: "left" | "center" | "right";
  showSpine: boolean;
  showBadge: boolean;
  nameFontSizePx: number;
  roleFontSizePx: number;
  badgeFontSizePx: number;
  nameFontFamily: string;
  roleFontFamily: string;
  nameFontWeight: number;
  roleFontWeight: number;
  nameLetterSpacingPx: number;
  roleLetterSpacingPx: number;
  nameUppercase: boolean;
  roleUppercase: boolean;
  nameItalic: boolean;
  textGapPx: number;
  accentBarWidthPx: number;
  badgeRadiusPx: number;
  shadowDepthPx: number;
  showSubLabel: boolean;
  showDividerLine: boolean;
  paddingX: number;
  paddingY: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  style: LayerStyleOverride;
  trigger: LowerThirdTrigger | null;
}

export interface LocalFontInfo {
  family: string;
  isUserFont: boolean;
  hasFile: boolean;
}

export interface ContactItem {
  id: string;
  label: string;
  numberText: string;
  subText: string;
  iconKind: ContactIconKind;
}

export interface ContactTrigger {
  triggerId: string;
  itemId: string;
  startedAtMs: number;
  inDurationMs: number;
  holdDurationMs: number;
  outDurationMs: number;
  action: "play" | "pause" | "force_out" | "pin";
  pausedElapsedMs?: number;
  forceOutAtMs?: number;
}

export interface ContactConfig {
  items: ContactItem[];
  activeItemId: string | null;
  position: ContactPosition;
  animation: ContactAnimation;
  inDurationMs: number;
  holdDurationMs: number;
  outDurationMs: number;
  loop: false;
  offsetX: number;
  offsetY: number;
  scale: number;
  style: ContactCustomStyle;
  trigger: ContactTrigger | null;
}

export interface LogoAsset {
  id: string;
  name: string;
  url: string;
  builtin: boolean;
}

export interface FontAsset {
  id: string;
  family: string;
  filename: string;
  format: "truetype" | "opentype" | "woff" | "woff2";
  url: string;
}

export interface OverlayPreset {
  id: string;
  name: string;
  description: string;
  isBuiltin: boolean;
  theme: OverlayThemeStyle;
  tickerPatch?: Partial<
    Pick<
      TickerConfig,
      | "heightPx"
      | "bottomOffsetPx"
      | "horizontalMarginPx"
      | "entranceAnim"
      | "separator"
      | "showBadge"
      | "showLogoInBadge"
    >
  >;
  lowerThirdPatch?: Partial<
    Pick<
      LowerThirdConfig,
      | "layoutVariant"
      | "animation"
      | "logoShape"
      | "logoGlow"
      | "logoEntrance"
      | "position"
    >
  >;
  contactPatch?: Partial<Pick<ContactConfig, "animation" | "position">>;
  contactStylePatch?: Partial<ContactCustomStyle>;
}

export type LayerPresetKind = "ticker" | "lowerThird" | "contact" | "banner";

export interface LayerPreset {
  id: string;
  layer: LayerPresetKind;
  name: string;
  description: string;
  isBuiltin: boolean;
  patch: Record<string, unknown>;
}

export interface StudioState {
  activePresetId: string;
  activeLayerPresets?: Partial<Record<LayerPresetKind, string>>;
  theme: OverlayThemeStyle;
  ticker: TickerConfig;
  lowerThird: LowerThirdConfig;
  contact: ContactConfig;
  banner?: BannerConfig;
  scene?: SceneLayoutConfig;
  logos: LogoAsset[];
  customFonts: FontAsset[];
  updatedAtMs: number;
}

export interface ServerSnapshotMessage {
  type: "snapshot";
  serverNowMs: number;
  state: StudioState;
  presets?: OverlayPreset[];
  layerPresets?: LayerPreset[];
  urls: {
    localBase: string;
    lanBase: string;
  };
}
