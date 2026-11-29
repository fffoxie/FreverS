# FreverS (Frever RDT — Local Private Server & APK Patcher)

**FreverS** is a complete, 100% free, offline/local private server and Termux APK patching toolkit for **Frever 4.0.5** (`com.FriendFactory.Frever`, versionCode `409`), built from the open-source [FriendFactory](https://github.com/FriendFactory) backend, bridge SDK, and official open asset packs.

Once installed on Termux (or Linux/PC), you can log in, create & customize characters with thousands of wardrobes/accessories, film and upload videos, apply filters/effects, watch feeds, like, comment, share, chat, and use every formerly premium feature for free indefinitely.

> **Note:** Non-commercial, fan-maintained preservation tool. Not affiliated with Friend Factory AB.

---
## 1. Quick Setup on Termux (Android)

Install Termux from **F-Droid** (the Google Play version is outdated and unsupported). Run these once in Termux:

```bash
# 1. Update & upgrade Termux packages (upgrading prevents curl/openssl/libc++ shared-library errors)
pkg update -y && pkg upgrade -y && pkg install -y openssl libcurl ca-certificates libc++ git nodejs openjdk-21 apktool apksigner d8 python zip unzip curl android-tools

# 2. Grant shared storage access (tap Allow on the Android prompt)
termux-setup-storage

# 3. Clone FreverS
cd ~
git clone https://github.com/fffoxie/FreverS.git
cd FreverS

# 4. Run automated setup (verifies Node >= 22.13, checks Android framework, installs npm deps, seeds DB)
bash scripts/setup-termux.sh
```

`setup-termux.sh` installs `adb` (android-tools) and registers `/system/framework/framework-res.apk` with `apktool` when available so you can build and install both the **FreverS Dashboard APK** (`output/FreverS-Dashboard.apk`) and the patched **Frever PAPK** (`output/Frever_4.0.5_FreverS.apk`) straight from Termux.

## 2. Start the Server, Standalone Dashboard APK & Patched Frever APK

Keep Termux running in the background (`scripts/start.sh` automatically acquires `termux-wake-lock`).

```bash
# 1. Start the local server (listens on http://127.0.0.1:3000/)
bash scripts/start.sh
```

The server runs in the same Termux session. Leave it running while you play — the game and standalone Dashboard APK connect to `http://127.0.0.1:3000` (or your LAN IP).

```bash
# 2. Build & install the standalone FreverS Dashboard APK (replaces Termux browser dashboard)
#    On Termux, if no Android framework is cached yet:
#      apktool if /system/framework/framework-res.apk
#    Or supply an SDK android.jar:
#      export FREVERS_ANDROID_JAR=/path/to/android.jar
node scripts/build-dashboard-apk.mjs
bash scripts/install-dashboard.sh

# 3. Place Frever_4.0.5_APKPure.apk into gitignored apks/ or analysis/
#    (no need to install the APKPure APK! Or leave it in /storage/emulated/0/Download/ for auto-detection)
cp /storage/emulated/0/Download/Frever_4.0.5_APKPure.apk ~/FreverS/apks/Frever_4.0.5_APKPure.apk

# 4. Generate the patched Frever APK (PAPK) with the custom FreverS icon
node scripts/papk.mjs --gitignore --url http://127.0.0.1:3000/

# 5. Install & launch via adb — app appears on your home screen
bash scripts/install-termux.sh
```

`install-termux.sh` uninstalls any existing Frever app, installs `output/Frever_4.0.5_FreverS.apk` via `adb install -r -d`, and opens it automatically so it appears on your phone's home screen.

**Samsung Galaxy S20 5G (Android 13 / One UI 5.1) notes:**
* **Uninstall any existing Frever app first** (Play Store / APKPure builds use a different signing key, which causes "App not installed").
* Galaxy S20 5G supports 32-bit `armeabi-v7a` natively on Android 13 / One UI 5.1 — only 64-bit-only devices (e.g. Pixel 7+, Galaxy S24+) block 32-bit APKs.
* Enable **USB debugging** on the phone and grant computer access when `adb` prompts.
* If Samsung Auto Blocker or Play Protect blocks the install, go to **Settings → Security and privacy → Auto Blocker** → allow apps from sources other than Play Store, or tap **More details → Install anyway**.

### Option B: Build from Unity Source (`FriendFactory/frever-open-unity-client`)

If you want to compile a brand-new APK from C#/Unity source on a desktop PC:
1. Clone `https://github.com/FriendFactory/frever-open-unity-client` along with `frever-open-bridge` and `frever-open-shared-scripts`.
2. Open the project in **Unity 2022.3.28f1** with **Android Build Support (SDK/NDK/IL2CPP)** installed.
3. Point the Bridge environment host URL to your local server URL (`http://<your-ip>:3000/`) and build an Android APK.

---

## 3. Accounts, Admin Privileges & Easy Alt Switching

FreverS starts completely clean with **zero hardcoded accounts** (no `fffoxie` or `friend` accounts exist). Because this is **your own private server**, every account you create automatically receives full **Admin** privileges (`IsAdmin`, `IsEmployee`, `IsModerator`, `IsQA`, `IsArtist`, `IsStarCreator`, unlocked Season Pass, and free Coins/Gems/Catalog):

* **Create Unlimited Accounts & Alts:**
  * Sign up directly inside the Frever app (`POST /Account/Register` or `RegisterTemporaryAccount`).
  * Or open the standalone **FreverS Dashboard APK** (`FreverS-Dashboard.apk`, or fallback `http://127.0.0.1:3000/dashboard`) -> **Accounts** tab to create custom accounts or one-click `+ Quick Alt` accounts (`alt_1`, `alt_2`, ...).
* **Easy Account Switching:**
  * Click **Switch** next to any account in Dashboard -> **Accounts** to switch your active Admin account with one click.
  * Or via API: `POST /Account/Switch` with `{ "username": "alt_1" }` (or `{ "userId": 2 }`) to receive fresh OAuth tokens for any account immediately.

---

## 4. Fetching & Importing Unity Asset Repos Locally

The metadata catalog for all 3,465 wardrobes/accessories, 1,472 animations, 6 rooms, and 103 UMA models is **already built into FreverS**. If you also want the raw Unity source repositories (`FBX`, `.anim`, `.unity`, `_Recipe.asset`) or want to import custom `.unity3d` / AssetBundles:

```bash
# 1. Clone/sync all 34 FriendFactory repositories into vendor/
bash scripts/fetch-vendor.sh

# 2. Scan vendor/ repos or custom bundle folders into data/assets/
node scripts/import-assets.mjs

# Optional: import a specific custom AssetBundle directory
node scripts/import-assets.mjs /path/to/my/bundles
```

See [`docs/ASSET_CREATION.md`](docs/ASSET_CREATION.md) for creating custom VRChat avatars, clothing, and rooms.

---

## 5. Free Coins, Gems & Season Pass Endpoints

Inside the app, store purchases and currency exchanges work automatically at zero cost:
* Initial balance initialization grants **100,000 Coins** & **100,000 Gems**.
* Opening the **Coins / Gems Shop** offers **$0** packs (`100,000 Coins`, `100,000 Gems`, and `Free Season Pass`). Completing any IAP offer or currency exchange adds Coins/Gems immediately without real billing.
* **Season Pass** (`PUT /api/gamification/premium`) is unlocked for free (`HasPremiumPass: true`, `PremiumPrice: 0`).
* **Asset Store Deals** (`/api/deals`) and all wardrobe/accessory `AssetOffer` entries cost **0 Coins / 0 Gems**.

---

## 6. Running on Linux / Desktop PC

```bash
git clone https://github.com/fffoxie/FreverS.git
cd FreverS
npm install
node src/seed.js
npm start
```

Open `http://127.0.0.1:3000/dashboard` in your browser. If connecting from a phone over Wi-Fi, pass your PC's LAN IP to PAPK (e.g. `--url http://192.168.1.50:3000/`).

---

## 7. Maintenance & Troubleshooting

| Problem | Fix |
| --- | --- |
| Run full health check | `bash scripts/doctor.sh` |
| Run automated tests | `npm test` |
| Pull latest updates & restart | `bash scripts/update.sh` |
| Verify no secrets/APKs in git | `bash scripts/check-no-secrets.sh` |
| `CANNOT LINK EXECUTABLE "curl"` (OpenSSL / `libcurl` error in Termux) | Partial Termux upgrade broke TLS libs. Run `pkg update -y && pkg upgrade -y && pkg install -y openssl libcurl ca-certificates curl git` (if `pkg` itself fails with curl, use `apt update && apt full-upgrade -y && apt install -y openssl libcurl ca-certificates curl git`). |
| `CANNOT LINK EXECUTABLE "node": cannot locate symbol "_ZNSt6__ndk113__hash_memoryEPKvm"` | Termux `libc++` runtime is older than the installed `nodejs` package. Run `pkg update -y && pkg upgrade -y && pkg install -y libc++ nodejs`. |
| `missing Android framework (1.apk, framework-res.apk, or android.jar)` building Dashboard APK | Termux's `apktool` 3.x does not auto-install a framework. Run `apktool if /system/framework/framework-res.apk` (caches `~/.local/share/apktool/framework/1.apk`), or set `export FREVERS_ANDROID_JAR=/system/framework/framework-res.apk` (or path to an Android SDK `android.jar`). |
| Port 3000 (or 8080) already in use | `pkill -f "node.*src/server.js" 2>/dev/null; bash scripts/start.sh` |
| Use port 8080 instead of 3000 | `FREVERS_PORT=8080 bash scripts/start.sh` |
| Server stops when screen turns off | Run `termux-wake-lock` and disable Android battery optimization for Termux |
| "Address already in use" / port clash | FreverS now falls back to a free port if the configured port is busy, so every start gets a unique dashboard URL and never crashes. The actual URL is logged at startup (`[frevers] dashboard: http://.../dashboard`) and written to `data/recent-dashboard.json`, which is replaced on each start so no stale URL is left behind. To force a specific port, set `FREVERS_PORT`. |
| "App not installed" on Android (incl. Samsung Galaxy S20 5G, Android 13 / One UI 5.1) | Uninstall the official Frever app first (Settings → Apps → Frever → Uninstall): the PAPK is re-signed with a different certificate, so installing it over the official app fails with a signature mismatch. Then enable Install unknown apps for your browser/My Files and install `output/Frever_4.0.5_FreverS.apk`. Note: Frever 4.0.5 targets 32-bit `armeabi-v7a`, but the Galaxy S20 still supports 32-bit apps on Android 13, so the S20 is NOT affected by 64-bit-only blocks (those apply to Pixel 7+/Galaxy S24+). |
| Original APK MD5 mismatch in PAPK | Run `FREVERS_SKIP_MD5=1 node scripts/papk.mjs --url http://127.0.0.1:3000/` |
