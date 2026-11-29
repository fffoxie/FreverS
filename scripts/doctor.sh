#!/data/data/com.termux/files/usr/bin/bash
# Doctor script for FreverS: verifies installation, environment, and server health.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

PORT="${FREVERS_PORT:-${PORT:-3000}}"
FAILED=0

echo "=== FreverS Doctor Diagnostics ==="
echo

# Check 1: Environment (Termux or Linux)
echo -n "[check] Operating System / Environment: "
if [ -n "${PREFIX:-}" ] && [ -d "$PREFIX" ]; then
  echo "OK (Termux detected at $PREFIX)"
else
  echo "OK (Linux / standard POSIX environment)"
fi

# Check 2: Git & curl executable / shared-library check
echo -n "[check] Git & curl runtime check: "
if command -v git >/dev/null 2>&1; then
  GIT_OUT="$(git --version 2>&1)"
  GIT_RC=$?
  if [ "$GIT_RC" -ne 0 ]; then
    echo "FAILED ($GIT_OUT)"
    echo "  FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y openssl libcurl ca-certificates git curl'"
    FAILED=1
  elif command -v curl >/dev/null 2>&1 && ! CURL_OUT="$(curl --version 2>&1 >/dev/null)"; then
    echo "FAILED (curl failed: $CURL_OUT)"
    echo "  FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y openssl libcurl ca-certificates curl'"
    FAILED=1
  else
    echo "OK ($GIT_OUT)"
  fi
else
  echo "FAILED (git not found)"
  echo "  FIX: Run 'pkg install -y git'"
  FAILED=1
fi

# Check 3: Node execution & version check against package.json requirement
echo -n "[check] Node.js version & shared-library check: "
if command -v node >/dev/null 2>&1; then
  NODE_ERR="$(node -v 2>&1 >/dev/null)"
  NODE_RC=$?
  if [ "$NODE_RC" -ne 0 ]; then
    echo "FAILED (node cannot execute: $NODE_ERR)"
    echo "  FIX: Run 'pkg update -y && pkg upgrade -y && pkg install -y libc++ nodejs'"
    FAILED=1
  else
    NODE_VERSION="$(node -p 'process.versions.node')"
    REQ_NODE="$(node -p 'try { JSON.parse(require("fs").readFileSync("package.json")).engines.node.replace(/[^0-9.]/g, "") } catch { "22.13.0" }')"
    REQ_MAJOR="$(echo "$REQ_NODE" | cut -d. -f1)"
    REQ_MINOR="$(echo "$REQ_NODE" | cut -d. -f2)"
    NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
    NODE_MINOR="$(node -p 'process.versions.node.split(".")[1]')"

    if [ "$NODE_MAJOR" -gt "$REQ_MAJOR" ] || { [ "$NODE_MAJOR" -eq "$REQ_MAJOR" ] && [ "$NODE_MINOR" -ge "$REQ_MINOR" ]; }; then
      echo "OK (v$NODE_VERSION satisfies package.json >=$REQ_NODE)"
    else
      echo "FAILED (v$NODE_VERSION is too old; >=$REQ_NODE required)"
      echo "  FIX: Run 'pkg upgrade -y nodejs' or install Node.js >=$REQ_NODE"
      FAILED=1
    fi
  fi
else
  echo "FAILED (node command not found)"
  echo "  FIX: Run 'pkg install -y nodejs'"
  FAILED=1
fi

# Check 4: npm dependencies / package.json
echo -n "[check] npm dependencies / package.json: "
if [ -f package.json ]; then
  echo "OK (package.json present)"
else
  echo "FAILED (package.json missing)"
  echo "  FIX: Run 'git checkout main' or re-clone repository"
  FAILED=1
fi

# Check 5: DB present
echo -n "[check] Database present (data/frever.db): "
if [ -f data/frever.db ]; then
  echo "OK"
else
  echo "FAILED (Database file missing)"
  echo "  FIX: Run 'node src/seed.js' or 'bash scripts/setup-termux.sh'"
  FAILED=1
fi

# Check 6: Port free / server status
echo -n "[check] Port $PORT status: "
PORT_BUSY=0
if command -v lsof >/dev/null 2>&1; then
  lsof -i :"$PORT" >/dev/null 2>&1 && PORT_BUSY=1
elif command -v nc >/dev/null 2>&1; then
  nc -z 127.0.0.1 "$PORT" >/dev/null 2>&1 && PORT_BUSY=1
elif command -v ss >/dev/null 2>&1; then
  ss -tuln 2>/dev/null | grep -q ":$PORT " && PORT_BUSY=1
elif command -v netstat >/dev/null 2>&1; then
  netstat -tuln 2>/dev/null | grep -q ":$PORT " && PORT_BUSY=1
fi

if [ "$PORT_BUSY" -eq 1 ]; then
  # Check if it's our server responding at dashboard URL
  if command -v curl >/dev/null 2>&1 && curl -s -f "http://127.0.0.1:${PORT}/dashboard" >/dev/null 2>&1; then
    echo "OK (FreverS server is actively listening on port $PORT)"
  else
    echo "FAILED (Port $PORT is occupied by another process)"
    echo "  FIX: Stop the existing process on port $PORT or restart Termux"
    FAILED=1
  fi
else
  echo "OK (Port $PORT is free)"
fi

# Check 7: Tests pass
echo -n "[check] Test suite status: "
if [ "$FAILED" -eq 0 ] && node --test test/*.test.js >/dev/null 2>&1; then
  echo "OK (All tests pass)"
elif [ "$FAILED" -ne 0 ]; then
  echo "SKIPPED (Fix node/runtime issue first)"
else
  echo "FAILED (One or more tests failed)"
  echo "  FIX: Run 'npm test' to inspect failures"
  FAILED=1
fi

# Check 8: Server answers at dashboard URL (if server running)
echo -n "[check] Dashboard URL accessible (http://127.0.0.1:$PORT/dashboard): "
if command -v curl >/dev/null 2>&1 && curl --version >/dev/null 2>&1; then
  HTTP_STATUS="$(curl -s -o /dev/null -w "%{http_code}" "http://127.0.0.1:${PORT}/dashboard" || true)"
  if [ "$HTTP_STATUS" = "200" ]; then
    echo "OK (HTTP 200)"
  else
    if [ "$PORT_BUSY" -eq 1 ]; then
      echo "FAILED (Returned HTTP $HTTP_STATUS)"
      echo "  FIX: Ensure FreverS server is running with 'bash scripts/start.sh'"
      FAILED=1
    else
      echo "SKIPPED (Server is not running yet)"
    fi
  fi
else
  echo "SKIPPED (curl not available)"
fi

# Check 9: Original APK status (PAPK tool prerequisite, non-failing)
echo -n "[check] Original APK status (gitignored apks/, analysis/, data/ or /storage/emulated/0/Download/): "
APKS_APK="apks/Frever_4.0.5_APKPure.apk"
TARGET_APK="analysis/Frever_4.0.5_APKPure.apk"
DATA_APK="data/Frever_4.0.5_APKPure.apk"
if [ -f "$APKS_APK" ]; then
  APK_SIZE="$(node -p 'require("fs").statSync("apks/Frever_4.0.5_APKPure.apk").size')"
  echo "PRESENT ($APKS_APK, $APK_SIZE bytes)"
elif [ -f "$TARGET_APK" ]; then
  APK_SIZE="$(node -p 'require("fs").statSync("analysis/Frever_4.0.5_APKPure.apk").size')"
  echo "PRESENT ($TARGET_APK, $APK_SIZE bytes)"
elif [ -f "$DATA_APK" ]; then
  APK_SIZE="$(node -p 'require("fs").statSync("data/Frever_4.0.5_APKPure.apk").size')"
  echo "PRESENT ($DATA_APK, $APK_SIZE bytes)"
else
  CANDIDATE="$(node -e 'import("./scripts/papk.mjs").then(m => { const c = m.findApkCandidates(); if (c[0]) console.log(c[0]); })' 2>/dev/null || true)"
  if [ -n "$CANDIDATE" ]; then
    echo "FOUND ($CANDIDATE)"
    echo "  Optional copy to gitignored apks/: cp \"$CANDIDATE\" \"$APKS_APK\""
  else
    echo "MISSING (Optional for server runtime, required for Create PAPK)"
    echo "  FIX: Copy your Frever APKPure APK to gitignored $APKS_APK (no install needed)"
    echo "       Example: cp /storage/emulated/0/Download/Frever_4.0.5_APKPure.apk $APKS_APK"
  fi
fi

# Check 10: Dashboard APK build tools & Android framework (non-failing)
echo -n "[check] Dashboard APK build dependencies (java, aapt2, d8, apksigner, android-framework): "
if node -v >/dev/null 2>&1; then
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
      if (t.frameworkError) missing.push("FREVERS_ANDROID_JAR (" + t.frameworkError + ")");
      else if (!t.framework) missing.push("android-framework (1.apk, framework-res.apk, or android.jar)");
      if (missing.length === 0) {
        console.log("OK (framework=" + t.framework.path + ")");
      } else {
        console.log("MISSING (" + missing.join("; ") + ")");
        if (!t.framework && !t.frameworkError) {
          console.log("  FIX (Termux): apktool if /system/framework/framework-res.apk  (or export FREVERS_ANDROID_JAR=/path/to/android.jar)");
        }
      }
    }).catch((err) => console.log("ERROR (" + err.message + ")"));
  '
else
  echo "SKIPPED (node unavailable)"
fi

echo
if [ "$FAILED" -eq 0 ]; then
  echo "All doctor checks PASSED!"
  exit 0
else
  echo "Doctor checks FAILED. Please follow the copy-paste fix commands above."
  exit 1
fi
