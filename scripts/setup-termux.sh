#!/data/data/com.termux/files/usr/bin/bash
# One-shot Termux setup for FreverS. Safe to run more than once.
set -uo pipefail

echo "[setup] starting FreverS setup..."

# Environment check (optional warning)
if [ -n "${PREFIX:-}" ] && [ -d "$PREFIX" ]; then
  echo "[setup] Termux detected at $PREFIX"
else
  echo "[setup] WARNING: Termux prefix not detected. Continuing anyway on Linux/other OS."
fi

if command -v getprop >/dev/null 2>&1; then
  TERMUX_INSTALLER="$(getprop com.termux.installer 2>/dev/null || true)"
  if [ -n "$TERMUX_INSTALLER" ] && [ "$TERMUX_INSTALLER" != "org.fdroid.fdroid" ]; then
    echo "[setup] WARNING: Termux was installed by '$TERMUX_INSTALLER'."
    echo "[setup] Play Store Termux is deprecated. Use F-Droid: https://f-droid.org/packages/com.termux/"
  fi
fi

# Helper to verify a command both exists and executes cleanly (catches CANNOT LINK EXECUTABLE ABI mismatches)
verify_exec() {
  local cmd="$1"
  shift
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "[setup] ERROR: $cmd command not found." >&2
    return 1
  fi
  local err
  if ! err="$("$cmd" "$@" 2>&1 >/dev/null)"; then
    echo "[setup] ERROR: '$cmd' failed to execute:" >&2
    echo "  $err" >&2
    if echo "$err" | grep -qiE "CANNOT LINK EXECUTABLE|__ndk1|libc\+\+|libcurl|libssl|libcrypto|shared library"; then
      echo "[setup] DIAGNOSIS: Termux shared-library ABI mismatch (usually from installing packages without 'pkg upgrade')." >&2
      echo "[setup] FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y openssl libcurl ca-certificates libc++ git curl nodejs'" >&2
    fi
    return 1
  fi
  return 0
}

# Package installation
if command -v pkg >/dev/null 2>&1; then
  echo "[setup] updating & upgrading Termux packages (prevents curl/openssl/libc++ linker errors)..."
  pkg update -y || echo "[setup] WARNING: pkg update exited with error. Trying to continue..."
  pkg upgrade -y || echo "[setup] WARNING: pkg upgrade exited with error. Trying to continue..."

  echo "[setup] installing required base & runtime libraries (openssl, libcurl, ca-certificates, libc++, git, curl, nodejs)..."
  pkg install -y openssl libcurl ca-certificates libc++ git curl nodejs || {
    echo "[setup] ERROR: Failed to install base packages via pkg." >&2
    echo "[setup] FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y openssl libcurl ca-certificates libc++ git curl nodejs'" >&2
    exit 1
  }

  echo "[setup] attempting APK & Dashboard APK build packages (openjdk-21, apktool, apksigner, d8, android-tools)..."
  pkg install -y openjdk-21 apktool apksigner android-tools || {
    echo "[setup] WARNING: Optional APK tool installation failed. APK patching/building may be unavailable until tools are installed."
  }
  pkg install -y d8 2>/dev/null || pkg install -y dx 2>/dev/null || true
  pkg install -y aapt2 2>/dev/null || true
fi

# Required Step 1: curl & git linker/execution checks
if command -v curl >/dev/null 2>&1; then
  verify_exec curl --version || exit 1
fi
verify_exec git --version || {
  echo "[setup] FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y openssl libcurl ca-certificates git'" >&2
  exit 1
}

# Required Step 2: Node.js presence, shared-library execution, and version check
verify_exec node -v || {
  echo "[setup] FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y libc++ nodejs'" >&2
  exit 1
}

NODE_VERSION="$(node -p 'process.versions.node')"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
NODE_MINOR="$(node -p 'process.versions.node.split(".")[1]')"

if [ "$NODE_MAJOR" -lt 22 ] || { [ "$NODE_MAJOR" -eq 22 ] && [ "$NODE_MINOR" -lt 13 ]; }; then
  echo "[setup] ERROR: Node.js $NODE_VERSION is installed, but Node >= 22.13.0 is required for node:sqlite." >&2
  echo "[setup] FIX: Run 'pkg upgrade -y nodejs' or install Node.js >= 22.13.0." >&2
  exit 1
fi
echo "[setup] Node.js version: v$NODE_VERSION (>= 22.13.0 check passed)"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# Directories creation & permissions (apks/ and analysis/ are gitignored)
mkdir -p apks analysis data output logs
chmod 700 data 2>/dev/null || true

# Required Step 3: npm install
echo "[setup] verifying npm dependencies..."
npm install --no-audit --no-fund || {
  echo "[setup] ERROR: npm install failed." >&2
  echo "[setup] FIX: Run 'npm install' or 'pkg install -y build-essential python make'" >&2
  exit 1
}

# Required Step 4: Database creation & seeding
echo "[setup] creating and seeding database..."
node src/seed.js || {
  echo "[setup] ERROR: Database seeding failed." >&2
  echo "[setup] FIX: Run 'node src/seed.js' after verifying node and permissions on data/" >&2
  exit 1
}

# Required Step 5: Check APK & Dashboard APK build dependencies (including Android framework)
if command -v apktool >/dev/null 2>&1 && [ -r /system/framework/framework-res.apk ]; then
  if [ ! -f "$HOME/.local/share/apktool/framework/1.apk" ] && [ ! -f "$HOME/apktool/framework/1.apk" ]; then
    echo "[setup] Installing Android system framework into apktool cache (1.apk)..."
    apktool if /system/framework/framework-res.apk >/dev/null 2>&1 || true
  fi
fi

echo "[setup] checking Dashboard APK build dependencies..."
node -e '
  import("./scripts/build-dashboard-apk.mjs").then((m) => {
    const t = m.findDashboardBuildTools();
    const missing = [];
    if (!t.java) missing.push("java");
    if (!t.javac) missing.push("javac");
    if (!t.keytool) missing.push("keytool");
    if (!t.aapt2) missing.push("aapt2");
    if (!t.d8) missing.push("d8");
    if (!t.apksigner) missing.push("apksigner");
    if (missing.length) {
      console.log("[setup] WARNING: Missing Dashboard APK binary tool(s): " + missing.join(", "));
    } else {
      console.log("[setup] Dashboard APK build binaries OK (java, javac, keytool, aapt2, " + t.d8.kind + ", apksigner)");
    }
    if (t.frameworkError) {
      console.log("[setup] WARNING: " + t.frameworkError);
    } else if (!t.framework) {
      console.log("[setup] WARNING: Android framework (1.apk / framework-res.apk / android.jar) not found.");
      console.log("[setup]          On Termux: apktool if /system/framework/framework-res.apk");
      console.log("[setup]          Or set: export FREVERS_ANDROID_JAR=/path/to/android.jar");
    } else {
      console.log("[setup] Android framework OK: " + t.framework.path + " (" + t.framework.kind + ")");
    }
  }).catch((err) => {
    console.log("[setup] WARNING: Could not check Dashboard APK tools: " + err.message);
  });
'

# Run tests recording
echo "[setup] running test suite..."
npm run --silent test:record || {
  echo "[setup] WARNING: Test run failed during setup."
}

if [ ! -f apks/Frever_4.0.5_APKPure.apk ] && [ ! -f analysis/Frever_4.0.5_APKPure.apk ] && [ ! -f data/Frever_4.0.5_APKPure.apk ]; then
  echo "[setup] NOTE: Original APK (Frever_4.0.5_APKPure.apk) is not in gitignored apks/, analysis/, or data/ yet."
  echo "[setup]       Copy it from /storage/emulated/0/Download/ (or leave it there) before running Create PAPK."
fi

PORT="${FREVERS_PORT:-${PORT:-3000}}"
echo
echo "[setup] Setup complete successfully!"
echo "[setup] Next commands to run:"
echo "  bash scripts/start.sh"
echo
echo "[setup] Build & install the standalone Dashboard APK (connects to FreverS):"
echo "  node scripts/build-dashboard-apk.mjs"
echo "  bash scripts/install-dashboard.sh"
echo
echo "[setup] Or build & install the patched Frever APK (PAPK) using gitignored apks/:"
echo "  node scripts/papk.mjs --gitignore --url http://127.0.0.1:${PORT}/"
echo "  bash scripts/install-termux.sh"
