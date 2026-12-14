# GloryCast

**GloryCast** is a standalone Rust + React/TypeScript scripture, worship, and live broadcast presentation studio. It combines a native GTK/WebKit2 multi-monitor desktop host with a real-time WebSocket presentation server, SQLite FTS5 search, OBS lower-third overlay studio, AI/Voice verse & song detection, and mobile phone remote control.

Prebuilt binaries for Linux, Windows, and macOS are published on [GitHub Releases](https://github.com/roshzxn/glorycast/releases).

## Key Features

- **Native Multi-Monitor Desktop Host**: Built-in GTK3 + WebKit2GTK window manager (`glorycast`) with automatic display detection, pure-black zero-flash startup, and multi-screen fullscreen placement (plus `--no-open` server mode).
- **Pro Dual-Dark Studio UI**: Instant switcher between **OLED** (`#000000` pure black) and **Midnight** (`#070b14` sanctuary slate) dark studio themes persisted in `config.json`.
- **Built-in Bible Database Catalog & Importer**: Starts clean without bundling third-party `.db` binaries. Use **Bible → Manage Version → Download / Import Bibles** (or the first-run onboarding prompt) to extract translations dynamically from [`verseview.com/bible-database`](https://verseview.com/bible-database), install Open Zefania/Beblia XML Bibles, or import local `.db`, `.zip`, and `.xml` files directly into your SQLite library.
- **Auto Stanza Song Splitting & Lyrics Presenter Customizer**: Automatically splits worship lyrics by stanza markers (`Verse 1`, `Chorus`, `Bridge`, blank lines, or `//`), repeats Chorus/Bridge sequences via Slide Order tags, chunks long stanzas to configurable line limits (`1–8` lines), and optionally inserts a Title Intro slide and copyright strip.
- **OBS Live Stream Overlay Studio (`/obs`)**: Alpha-transparent lower-third & fullscreen overlays with 10 studio presets + user custom presets, animation/badge/typography controls, Same-PC (`http://127.0.0.1:<port>/obs`) & LAN URLs, a **Test on OBS** preview toggle, and authenticated `obs-websocket` v5 scene switching.
- **Live Monitor View & Theme Builder**: Real-time operator monitor panel with live preview, `ON AIR` status, slide transport controls, keyboard shortcuts (`<-`/`->` slide, `B` blank, `T` theme-only, `Esc` close), and custom scripture/lyrics theme presets saved to `themes.json`.
- **Phone Remote Control (`/remote`)**: Mobile-friendly remote over LAN with QR code pairing, PIN authentication, live mirror preview, FTS5 search, and legacy `?command=` endpoint support.
- **AUX Display (`/aux`) & Stage View (`/stageview`)**: Secondary presentation display and stage monitor with live chord transposition.
- **Voice / AI Verse & Song Recognition (`vv-voice`)**: Audio input capture via `cpal` with spoken scripture reference detection, FTS5 phrase matching, and fuzzy spoken song title / lyric cue recognition.

## OBS Browser Source Setup & Troubleshooting

1. In GloryCast, open **OBS Overlay Studio** (or **Screens → OBS Overlay**) and copy the **Same-PC URL** (`http://127.0.0.1:50010/obs`). Using `127.0.0.1` avoids breakage when Wi-Fi/LAN DHCP IP addresses change.
2. In OBS Studio, add or edit a **Browser** source on your scene:
   - **URL**: `http://127.0.0.1:50010/obs`
   - **Width / Height**: `1920` × `1080`
   - Ensure the Browser source is above your camera/video capture layer and uncheck **Shutdown source when not visible** (or check **Refresh browser when scene becomes active**).
3. Click **Test on OBS** inside GloryCast to verify rendering on OBS immediately even when Projector is on Standby (or test `http://127.0.0.1:50010/obs?test=1` directly).
4. *(Optional)* For automatic OBS scene switching on verse/lyrics changes, enable **Tools → WebSocket Server Settings** in OBS Studio (`obs-websocket` v5) and enter matching port/password in GloryCast.

## Directory Layout

- `crates/vv-core` — Domain models, WebSocket protocol, scripture reference parser, chord transposition, and stanza lyrics chunker
- `crates/vv-db` — SQLite + FTS5 library storage, config persistence, and schema migrations
- `crates/vv-import` — Runtime `verseview.com/bible-database` catalog extractor, `.db`/`.zip`/Zefania/Beblia XML importer, folder importer (`--import-folder`), and XML song/chord import-export
- `crates/vv-voice` — Audio input capture (`cpal`) and spoken scripture & song title recognition
- `crates/vv-server` — Axum HTTP/WebSocket server, OBS WebSocket v5 auth client, and remote/catalog APIs
- `crates/vv-app` — Native GTK3 + WebKit2GTK multi-monitor desktop host (`glorycast` binary)
- `web/` — React + TypeScript + Vite studio UI, live outputs, OBS renderer, and phone remote
- User data (`library.db`, `backgrounds/`, `chords/`, `fonts/`): `~/.local/share/glorycast`
- User config (`config.json`, `themes.json`, `schedule.json`): `~/.config/glorycast`

## Build & Run

```bash
# 1. Build frontend assets
cd web && npm install && npm run build && cd ..

# 2. Build release binary
cargo build --release --bin glorycast

# 3. Launch GloryCast desktop app
./target/release/glorycast
```

### Launch Options

```bash
# Launch with an isolated data/config directory without opening a native window
./target/release/glorycast --data-root /tmp/glorycast-test --no-open --port 50122

# Launch native window and immediately open the Projector display
./target/release/glorycast --open-displays

# Import an existing library folder into GloryCast
./target/release/glorycast --import-folder /path/to/library
```

## Routes

| Route | Purpose |
| --- | --- |
| `/operator` | Main studio Operator Console & Live Monitor View |
| `/projector` | Main fullscreen projector presentation output |
| `/stageview` | Stage monitor view with lyrics & transposed chords |
| `/aux` | Secondary AUX display output |
| `/obs` | OBS Browser Source transparent/chroma overlay (`?test=1` for preview) |
| `/remote` | LAN Phone Remote Control |

## Tests

```bash
# Frontend TypeScript check, tests & production bundle
cd web && npx tsc --noEmit && npm test && npm run build

# Rust workspace tests
cargo test --workspace
```

## License

Licensed under the [MIT License](LICENSE). Note that third-party Bible translation databases downloaded at runtime remain subject to their respective copyright holders' terms.
