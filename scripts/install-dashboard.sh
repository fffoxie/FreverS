#!/data/data/com.termux/files/usr/bin/bash
# Build (if needed), install, and launch the standalone FreverS Dashboard APK via adb.
#
# Usage:
#   bash scripts/install-dashboard.sh [apk-path]
#
# Defaults to output/FreverS-Dashboard.apk

set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

APK="${1:-output/FreverS-Dashboard.apk}"

if [ ! -f "$APK" ]; then
  echo "[dashboard-install] Building output/FreverS-Dashboard.apk..."
  node scripts/build-dashboard-apk.mjs || {
    echo "[dashboard-install] ERROR: Failed to build FreverS-Dashboard.apk." >&2
    exit 1
  }
fi

APK="$(realpath "$APK" 2>/dev/null || echo "$APK")"

if ! command -v adb >/dev/null 2>&1; then
  echo "[dashboard-install] Installing android-tools (adb)..."
  pkg install -y android-tools || {
    echo "[dashboard-install] ERROR: Failed to install android-tools." >&2
    exit 1
  }
fi

echo "[dashboard-install] Installing $APK..."
adb install -r "$APK" || {
  echo "[dashboard-install] ERROR: adb install failed. You can also install $APK from /storage/emulated/0/Download/ or Files." >&2
  exit 1
}

echo "[dashboard-install] Launching FreverS Dashboard..."
adb shell am start -n com.frevers.dashboard/.MainActivity 2>/dev/null || true

echo "[dashboard-install] Done! Open FreverS Dashboard on your phone and connect to http://127.0.0.1:${FREVERS_PORT:-3000}."
