#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UUID="nexus-battery-guard@sameiflovi"
DEST="$HOME/.local/share/cinnamon/extensions/$UUID"

mkdir -p "$DEST"
install -m 644 "$ROOT/extension.js" "$DEST/extension.js"
install -m 644 "$ROOT/metadata.json" "$DEST/metadata.json"

SOUND_DEST="$HOME/.local/share/nexus-battery-guard/sounds"
mkdir -p "$SOUND_DEST"
install -m 644 "$ROOT/sounds/nexus-battery-low.wav" "$SOUND_DEST/"
install -m 644 "$ROOT/sounds/nexus-battery-critical.wav" "$SOUND_DEST/"


echo "Archivos de desarrollo instalados en:"
echo "$DEST"
