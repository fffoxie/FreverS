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

check_node_exec() {
  if ! command -v node >/dev/null 2>&1; then
    echo "[dashboard-install] ERROR: node command not found." >&2
    echo "[dashboard-install] FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y nodejs'" >&2
    exit 1
  fi
  local err
  if ! err="$(node -v 2>&1 >/dev/null)"; then
    echo "[dashboard-install] ERROR: node is installed but failed to execute:" >&2
    echo "  $err" >&2
    if echo "$err" | grep -qiE "CANNOT LINK EXECUTABLE|__ndk1|libc\+\+|shared library"; then
      echo "[dashboard-install] DIAGNOSIS: Termux shared-library / libc++ ABI mismatch (partial pkg upgrade)." >&2
      echo "[dashboard-install] FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y libc++ nodejs'" >&2
    fi
    exit 1
  fi
}

APK="${1:-output/FreverS-Dashboard.apk}"

if [ ! -f "$APK" ]; then
  check_node_exec
  echo "[dashboard-install] Building output/FreverS-Dashboard.apk..."
  if ! node scripts/build-dashboard-apk.mjs; then
    DETAIL="$(node -e '
      const fs = require("fs");
      try {
        const s = JSON.parse(fs.readFileSync("data/dashboard-apk-status.json", "utf8"));
        const failed = (s.steps || []).find((x) => x.state === "failed");
        if (failed && failed.detail) console.error("[dashboard-install] Root cause (" + failed.name + "): " + failed.detail);
      } catch {}
    ' 2>&1 || true)"
    if [ -n "$DETAIL" ]; then
      echo "$DETAIL" >&2
    else
      echo "[dashboard-install] ERROR: Failed to build FreverS-Dashboard.apk. Check data/logs/dashboard-apk.log for details." >&2
    fi
    exit 1
  fi
fi

APK="$(realpath "$APK" 2>/dev/null || echo "$APK")"

if ! command -v adb >/dev/null 2>&1; then
  if command -v pkg >/dev/null 2>&1; then
    echo "[dashboard-install] Installing android-tools (adb)..."
    pkg install -y android-tools || {
      echo "[dashboard-install] ERROR: Failed to install android-tools." >&2
      echo "[dashboard-install] Built APK is ready at: $APK" >&2
      echo "[dashboard-install] Copy it to /storage/emulated/0/Download/ and tap to install manually." >&2
      exit 1
    }
  else
    echo "[dashboard-install] ERROR: adb not found. Install $APK manually or install android-tools." >&2
    exit 1
  fi
fi

echo "[dashboard-install] Installing $APK..."
adb install -r "$APK" || {
  echo "[dashboard-install] ERROR: adb install failed. You can also copy $APK to /storage/emulated/0/Download/ and install it from Files." >&2
  exit 1
}

echo "[dashboard-install] Launching FreverS Dashboard..."
adb shell am start -n com.frevers.dashboard/.MainActivity 2>/dev/null || true

echo "[dashboard-install] Done! Open FreverS Dashboard on your phone and connect to http://127.0.0.1:${FREVERS_PORT:-3000}."
