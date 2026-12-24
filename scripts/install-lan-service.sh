#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
mkdir -p "$UNIT_DIR"
cp "$SCRIPT_DIR/glorycast-lan.service" "$UNIT_DIR/glorycast-lan.service"

systemctl --user daemon-reload
systemctl --user enable --now glorycast-lan.service
systemctl --user --no-pager status glorycast-lan.service
