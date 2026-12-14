# GloryCast

**GloryCast** is a standalone Rust + React/TypeScript scripture, worship, and live broadcast presentation studio. It combines a native GTK/WebKit2 multi-monitor desktop host with a real-time WebSocket presentation server, SQLite FTS5 search, OBS overlay output, and mobile phone remote control.

## Key Features

- **Native Multi-Monitor Desktop Host**: Built-in GTK3 + WebKit2GTK window manager (`glorycast`) with automatic display detection, pure-black zero-flash startup, and multi-screen fullscreen placement (plus `--no-open` server mode).
- **Pro Dual-Dark Studio UI**: Instant switcher between **OLED** (`#000000` pure black) and **Midnight** (`#070b14` sanctuary slate) dark studio themes persisted in `config.json`.
- **Live Monitor View**: Real-time operator monitor panel with live preview, `ON AIR` status, slide transport controls, and keyboard shortcuts (`<-`/`->` slide, `B` blank, `T` theme-only, `Esc` close).
- **Theme Builder**: Visual preset editor for scripture & lyrics typography, fonts, alignment, backgrounds, and overlays saved to `themes.json`.
- **SQLite + FTS5 Library & Importer**: Parameterized SQLite FTS5 Bible and song search (`vv-db`) with non-destructive standalone library folder import (`--import-folder` / `vv-import`) and XML song/chord import-export.
- **OBS Live Stream Overlay (`/obs`)**: Alpha-transparent lower-third/fullscreen overlay with chroma fallback and `obs-websocket` v5 scene switching.
- **Phone Remote Control (`/remote`)**: Mobile-friendly remote over LAN with QR code pairing, PIN authentication, live mirror preview, FTS5 search, and legacy `?command=` endpoint support.
- **AUX Display (`/aux`) & Stage View (`/stageview`)**: Secondary presentation display and stage monitor with live chord transposition.
- **Voice / AI Verse Detection (`vv-voice`)**: Audio input capture via `cpal` with spoken reference and FTS5 scripture quote detection.

## Directory Layout

- `crates/vv-core` — Domain models, WebSocket protocol, scripture reference parser, chord transposition, and lyrics formatting
- `crates/vv-db` — SQLite + FTS5 library storage, config persistence, and schema migrations
- `crates/vv-import` — Standalone library folder, XML song, and chord JSON import/export
- `crates/vv-voice` — Audio input capture (`cpal`) and spoken verse / scripture quote detection
- `crates/vv-server` — Axum HTTP/WebSocket server, OBS WebSocket integration, and remote API
- `crates/vv-app` — Native GTK3 + WebKit2GTK multi-monitor desktop host (`glorycast` binary)
- `web/` — React + TypeScript + Vite studio UI, live outputs, and phone remote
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
| `/obs` | OBS Browser Source transparent/chroma overlay |
| `/remote` | LAN Phone Remote Control |

## Tests

```bash
# Frontend tests & production bundle
cd web && npm test && npm run build

# Rust workspace tests
cargo test --workspace
```
