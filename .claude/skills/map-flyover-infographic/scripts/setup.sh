#!/usr/bin/env bash
# One-time setup: vendors three.js into engine/vendor so the page runs offline,
# and checks for ffmpeg + Playwright. Safe to run again.
set -euo pipefail
SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VENDOR="$SKILL_DIR/engine/vendor"
THREE_VERSION="${THREE_VERSION:-0.187.0}"

if [ ! -f "$VENDOR/three/build/three.module.js" ]; then
  echo "• vendoring three@$THREE_VERSION"
  TMP="$(mktemp -d)"
  (cd "$TMP" && npm pack "three@$THREE_VERSION" --silent >/dev/null && tar xzf three-*.tgz)
  mkdir -p "$VENDOR/three"
  cp -r "$TMP/package/build" "$VENDOR/three/"
  mkdir -p "$VENDOR/three/examples/jsm"
  cp -r "$TMP/package/examples/jsm/loaders" "$TMP/package/examples/jsm/utils" "$VENDOR/three/examples/jsm/"
  rm -rf "$TMP"
else
  echo "• three.js already vendored"
fi

command -v ffmpeg >/dev/null || { echo "✗ ffmpeg not found (apt-get install -y ffmpeg)"; exit 1; }
echo "• ffmpeg ok"

if node -e "require('playwright')" 2>/dev/null; then
  echo "• playwright ok"
else
  echo "✗ playwright not resolvable from node. Install it next to the scripts:"
  echo "    (cd \"$SKILL_DIR/scripts\" && npm i playwright) && npx playwright install chromium"
  exit 1
fi
echo "ready."
