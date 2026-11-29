#!/data/data/com.termux/files/usr/bin/bash
# Install & launch the FreverS PAPK from Termux using adb.
# No dashboard needed: build the APK, then run this script from Termux.
#
# Usage:
#   bash scripts/install-termux.sh [apk-path]
#
# Defaults to output/Frever_4.0.5_FreverS.apk

set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

APK="${1:-output/Frever_4.0.5_FreverS.apk}"
APK="$(realpath "$APK" 2>/dev/null || echo "$APK")"

if [ ! -f "$APK" ]; then
  echo "[install] ERROR: APK not found: $APK" >&2
  echo "[install] Build it first: node scripts/papk.mjs --url http://127.0.0.1:3000/" >&2
  exit 1
fi

echo "[install] ADB path: $(command -v adb || echo 'NOT FOUND')"
if ! command -v adb >/dev/null 2>&1; then
  echo "[install] Installing android-tools (adb)..."
  pkg install -y android-tools || {
    echo "[install] ERROR: Failed to install android-tools." >&2
    echo "[install] FIX: Run 'pkg install -y android-tools' then rerun this script." >&2
    exit 1
  }
fi

echo "[install] Target APK: $APK"
echo "[install] Size: $(stat -c %s "$APK") bytes"

# Uninstall any existing Frever (different signing key = install conflict)
echo "[install] Removing existing Frever app (ignores 'not installed' errors)..."
adb uninstall com.FriendFactory.Frever 2>/dev/null || true

# Install the PAPK
echo "[install] Installing via adb..."
adb install -r -d "$APK" || {
  echo "[install] ERROR: adb install failed." >&2
  echo "[install] Try enabling USB debugging on the phone and granting computer access." >&2
  exit 1
}

# Launch the app
echo "[install] Launching Frever..."
adb shell am start -n com.FriendFactory.Frever/.MainActivity 2>/dev/null || true

echo "[install] Done. The app should now be open on your phone."
echo "[install] Keep the FreverS server running in Termux while you play."
echo "[install] Dashboard (Termux): http://127.0.0.1:${FREVERS_PORT:-3000}/dashboard"
