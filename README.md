# FreverS (Frever RDT — Local Private Server & APK Patcher)

**FreverS** is a complete, 100% free, offline/local private server and Termux APK patching toolkit for **Frever 4.0.5** (`com.FriendFactory.Frever`, versionCode `409`), built from the open-source [FriendFactory](https://github.com/FriendFactory) backend, bridge SDK, and official open asset packs.

Once installed on Termux (or Linux/PC), you can log in, create & customize characters with thousands of wardrobes/accessories, film and upload videos, apply filters/effects, watch feeds, like, comment, share, chat, and use every formerly premium feature for free indefinitely.

> **Note:** Non-commercial, fan-maintained preservation tool. Not affiliated with Friend Factory AB.

---

## What Is Included Out of the Box

* **Full Official FriendFactory Asset Catalog (`src/data/frever-open-catalog.json`):**
  * **3,465 Wardrobe & Accessory Items** across all **13 categories**: Tops & Jackets, Pants & Bottoms, Shoes, Hair, Glasses, Skirts, Outfits, Headwear, Jewelry, Accessories, Socks, Makeup, and Body & Face.
  * **1,472 Body Animations & Poses** from `frever-open-animation-pack-1` through `4`.
  * **6 Set Locations / Scenes**: Slumber Party Room, Laboratory, Preppy Bedroom, Bohemian Bedroom, Maya Studio, and Main Stage.
  * **103 Global UMA Base Models & Recipes** from `frever-open-global-uma-assets`.
* **Everything Premium Is 100% Free:**
  * Season Pass (`IsPremium` / `HasPremiumPass`) is unlocked at **$0** cost.
  * Unlimited **Coins (`SoftCurrency`)** and **Gems (`HardCurrency`)** via `/api/me/balance/initial` (100,000 Coins + 100,000 Gems), free $0 IAP bundles, and free currency exchanges.
  * All wardrobes, accessories, animations, set locations, VFX, camera filters, voice filters, and store deals are unlocked and priced at **0 Coins / 0 Gems**.
* **End-to-End Video, Social & Studio Flows:**
  * OAuth login, account registration, character creation & outfit saving, level drafts, local file storage & transcoding, video upload/publish, web player & share links, likes, comments, notifications, followers/friends, crews, and direct/crew chat.

---

## 1. Quick Setup on Termux (Android)

Install Termux from **F-Droid** (the Google Play version is outdated and unsupported). Run these commands once in Termux:

```bash
# 1. Update packages & install runtime tools
pkg update -y && pkg install -y git nodejs openjdk-21 apktool apksigner python zip unzip curl

# 2. Grant shared storage access (tap Allow on the Android prompt)
termux-setup-storage

# 3. Clone FreverS
cd ~
git clone https://github.com/fffoxie/FreverS.git
cd FreverS

# 4. Run automated setup (verifies Node >= 22.13, installs npm deps, creates & seeds SQLite DB)
bash scripts/setup-termux.sh

# 5. Start the local server
bash scripts/start.sh
```

By default the server listens on port **`3000`** (override anytime with `FREVERS_PORT=8080 bash scripts/start.sh`):

* **Dashboard & PAPK Tool:** `http://127.0.0.1:3000/dashboard`

Keep Termux running in the background while using the app (`scripts/start.sh` automatically acquires `termux-wake-lock`).

---

## 2. Obtain & Patch the Frever APK (Create PAPK)

Because the original compiled APK binary is copyrighted/large, it is **not stored inside git** (`*.apk`, `analysis/`, `data/`, and `output/` are git-ignored). You can either patch the official Frever `4.0.5` APK directly on your phone/PC or compile the open-source Unity client from source.

### Option A: Patch the Official Frever 4.0.5 APK (Recommended)

1. Place a clean copy of **Frever 4.0.5** (`Frever_4.0.5_APKPure.apk`) into either `~/FreverS/analysis/` or `~/FreverS/data/` (or leave it in your Android `Download/` folder for auto-detection):
   ```bash
   cp ~/storage/downloads/Frever_4.0.5_APKPure.apk ~/FreverS/analysis/Frever_4.0.5_APKPure.apk
   # or:
   cp /storage/emulated/0/Download/Frever_4.0.5_APKPure.apk ~/FreverS/data/Frever_4.0.5_APKPure.apk
   ```
   *(If you have a custom/modified 4.0.5 APK whose MD5 differs from `c53f40eb25c8738538981ac923871917`, run with `FREVERS_SKIP_MD5=1`.)*

2. Generate the patched APK (**PAPK**):
   * **Via Browser Dashboard:** Open `http://127.0.0.1:3000/dashboard`, go to **PAPK Tool**, verify the target URL (e.g. `http://127.0.0.1:3000/` or your LAN IP, **must be ≤ 36 characters**), and click **Create PAPK**.
   * **Via CLI:**
     ```bash
     node scripts/papk.mjs --url http://127.0.0.1:3000/
     ```
     *(If using a custom build: `FREVERS_SKIP_MD5=1 node scripts/papk.mjs --url http://127.0.0.1:3000/`)*

3. Install the generated APK from `output/Frever_4.0.5_FreverS.apk`:
   ```bash
   cp output/Frever_4.0.5_FreverS.apk ~/storage/downloads/Frever_4.0.5_FreverS.apk
   ```
   **Samsung Galaxy S20 5G (Android 13 / One UI 5.1) Install Checklist:**
   * **Uninstall any existing Frever app first** (Play Store / APKPure builds use a different signing key, which causes *"App not installed"*).
   * **Use a standalone `.apk` (not a `.xapk` split bundle)** — PAPK automatically 4-byte/4KB zipaligns `resources.arsc` & `.so` libraries, fixes Android 13 manifest attributes (`usesCleartextTraffic`, `extractNativeLibs`, `exported`), and applies verified APK Signature Scheme v1+v2+v3.
   * Allow **Install unknown apps** for your file manager/browser (or install via `adb install output/Frever_4.0.5_FreverS.apk`). If Samsung Auto Blocker or Play Protect prompts, tap **More details -> Install anyway**.
   * Note: Galaxy S20 5G supports 32-bit `armeabi-v7a` natively; only 64-bit-only devices (e.g. Pixel 7+, Galaxy S24+) block 32-bit APKs.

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
  * Or open the Browser Dashboard (`http://127.0.0.1:3000/dashboard`) -> **Accounts** tab to create custom accounts or one-click `+ Quick Alt` accounts (`alt_1`, `alt_2`, ...).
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
| Port 3000 (or 8080) already in use | `pkill -f "node.*src/server.js" 2>/dev/null; bash scripts/start.sh` |
| Use port 8080 instead of 3000 | `FREVERS_PORT=8080 bash scripts/start.sh` |
| Server stops when screen turns off | Run `termux-wake-lock` and disable Android battery optimization for Termux |
| "Address already in use" / port clash | FreverS now falls back to a free port if the configured port is busy, so every start gets a unique dashboard URL and never crashes. The actual URL is logged at startup (`[frevers] dashboard: http://.../dashboard`) and written to `data/recent-dashboard.json`, which is replaced on each start so no stale URL is left behind. To force a specific port, set `FREVERS_PORT`. |
| "App not installed" on Android (incl. Samsung Galaxy S20 5G, Android 13 / One UI 5.1) | Uninstall the official Frever app first (Settings → Apps → Frever → Uninstall): the PAPK is re-signed with a different certificate, so installing it over the official app fails with a signature mismatch. Then enable Install unknown apps for your browser/My Files and install `output/Frever_4.0.5_FreverS.apk`. Note: Frever 4.0.5 targets 32-bit `armeabi-v7a`, but the Galaxy S20 still supports 32-bit apps on Android 13, so the S20 is NOT affected by 64-bit-only blocks (those apply to Pixel 7+/Galaxy S24+). |
| Original APK MD5 mismatch in PAPK | Run `FREVERS_SKIP_MD5=1 node scripts/papk.mjs --url http://127.0.0.1:3000/` |
