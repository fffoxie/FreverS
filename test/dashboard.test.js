import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { startTestServer } from './helpers.js';
import { readCoverage } from '../src/dashboard.js';
import {
  syncDashboardAppAssets,
  validateFrameworkArchive,
  findApktoolJars,
  findAndroidFramework,
  buildDashboardApk
} from '../scripts/build-dashboard-apk.mjs';

test('GET /dashboard serves the mobile page', async () => {
  const s = await startTestServer();
  try {
    const r = await fetch(`${s.baseUrl}/dashboard`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
    const html = await r.text();
    assert.match(html, /viewport/);
    assert.match(html, /Create PAPK/);
    assert.match(html, /\/dashboard\/api\/state/);
  } finally { await s.close(); }
});

test('GET /dashboard/api/state reports checklist, accounts, coverage, logs', async () => {
  const s = await startTestServer();
  try {
    await fetch(`${s.baseUrl}/health`);
    const r = await fetch(`${s.baseUrl}/dashboard/api/state`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    const state = await r.json();
    assert.deepEqual(state.accounts.map((a) => a.username), ['creator1', 'creator2']);
    assert.ok(state.accounts.every((a) => a.isAdmin === true));
    assert.ok(!JSON.stringify(state).includes('password'));
    assert.equal(state.checklist.length, 4);
    assert.equal(state.server.running, true);
    assert.ok(state.coverage.confirmed > 0);
    assert.ok(state.coverage.percent > 0 && state.coverage.percent <= 100);
    assert.ok(Array.isArray(state.logs));
    assert.ok(Array.isArray(state.papk.candidates));
    assert.ok(Array.isArray(state.papk.gitignoreDirs));
    assert.ok(state.dashboardApk);
  } finally { await s.close(); }
});

test('OPTIONS /dashboard/api/state and GET /dashboard/api/papk/candidates support standalone Dashboard APK', async () => {
  const s = await startTestServer();
  try {
    const preflight = await fetch(`${s.baseUrl}/dashboard/api/state`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');

    const candRes = await fetch(`${s.baseUrl}/dashboard/api/papk/candidates`);
    assert.equal(candRes.status, 200);
    const candData = await candRes.json();
    assert.ok(Array.isArray(candData.candidates));
    assert.ok(Array.isArray(candData.gitignoredCandidates));
    assert.ok(candData.gitignoreDirs.includes('apks/'));
  } finally { await s.close(); }
});

test('syncDashboardAppAssets syncs dashboard HTML and all 5 launcher mipmap icons', () => {
  const res = syncDashboardAppAssets();
  assert.equal(res.htmlSynced, true);
  assert.equal(res.iconsSynced, 5);
});

test('dashboard accounts API creates unlimited Admin alts, switches active account, and deletes accounts', async () => {
  const s = await startTestServer({ seed: { user1: '', user2: '' } });
  try {
    const initialState = await (await fetch(`${s.baseUrl}/dashboard/api/state`)).json();
    assert.deepEqual(initialState.accounts, []);
    assert.equal(initialState.checklist.find((c) => c.id === 'database').ok, true);

    // Create named account + two quick alts
    const create1 = await fetch(`${s.baseUrl}/dashboard/api/accounts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'main_owner' })
    });
    assert.equal(create1.status, 201);
    const c1 = await create1.json();
    assert.equal(c1.account.username, 'main_owner');
    assert.equal(c1.account.isAdmin, true);

    const alt1 = await (await fetch(`${s.baseUrl}/dashboard/api/accounts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({})
    })).json();
    assert.equal(alt1.account.username, 'alt_1');
    assert.equal(alt1.account.isAdmin, true);

    // Switch back to main_owner
    const sw = await (await fetch(`${s.baseUrl}/dashboard/api/accounts/switch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: c1.account.id })
    })).json();
    assert.equal(sw.activeAccountId, c1.account.id);
    assert.ok(sw.tokens.access_token);

    const stateAfter = await (await fetch(`${s.baseUrl}/dashboard/api/state`)).json();
    assert.equal(stateAfter.accounts.length, 2);
    assert.equal(stateAfter.activeAccountId, c1.account.id);
    assert.ok(!JSON.stringify(stateAfter).includes('password'));

    // Delete alt_1
    const del = await fetch(`${s.baseUrl}/dashboard/api/accounts/${alt1.account.id}`, { method: 'DELETE' });
    assert.equal(del.status, 200);
    const stateFinal = await (await fetch(`${s.baseUrl}/dashboard/api/state`)).json();
    assert.equal(stateFinal.accounts.length, 1);
  } finally { await s.close(); }
});

test('dashboard download rejects traversal and missing files', async () => {
  const s = await startTestServer();
  try {
    const a = await fetch(`${s.baseUrl}/dashboard/download/..%2F..%2Fdata%2Ffrever.db`);
    assert.equal(a.status, 404);
    const b = await fetch(`${s.baseUrl}/dashboard/download/nope.apk`);
    assert.equal(b.status, 404);
  } finally { await s.close(); }
});

test('readCoverage parses docs/protocol.md', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frevers-cov-'));
  const file = path.join(dir, 'protocol.md');
  fs.writeFileSync(file, '## 4. Implemented\n| 1 | IMPLEMENTED | `GET /a` | none |\n| 2 | IMPLEMENTED | `GET /health` | not called by the game |\n## 5. Unknown\n| `/b` | x |\n| `/c` | y |\n## 6. Next\n');
  const c = readCoverage(file);
  assert.deepEqual(c, { available: true, confirmed: 3, implemented: 1, unknown: 2, percent: 33.3 });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('requests are appended to the log file', async () => {
  const s = await startTestServer();
  try {
    await fetch(`${s.baseUrl}/health`);
    const text = fs.readFileSync(process.env.FREVERS_LOG_FILE, 'utf8');
    assert.match(text, /\[http\] GET \/health 200/);
  } finally { await s.close(); }
});

function createZip(dest, files) {
  execFileSync('python3', [
    '-c',
    `
import zipfile, sys, json
spec = json.loads(sys.argv[2])
with zipfile.ZipFile(sys.argv[1], 'w') as z:
    for name, content in spec.items():
        z.writestr(name, content.encode('latin1'))
`,
    dest,
    JSON.stringify(files)
  ]);
}

function createNestedZip(dest, entryName, innerFiles) {
  execFileSync('python3', [
    '-c',
    `
import zipfile, io, sys, json
buf = io.BytesIO()
spec = json.loads(sys.argv[3])
with zipfile.ZipFile(buf, 'w') as inner:
    for name, content in spec.items():
        inner.writestr(name, content.encode('latin1'))
with zipfile.ZipFile(sys.argv[1], 'w') as outer:
    outer.writestr(sys.argv[2], buf.getvalue())
`,
    dest,
    entryName,
    JSON.stringify(innerFiles)
  ]);
}

test('validateFrameworkArchive distinguishes android.jar vs framework APK and rejects bad files', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'frevers-fw-val-'));
  try {
    const fwApk = path.join(tmp, '1.apk');
    createZip(fwApk, { 'resources.arsc': 'ARSC' + '0'.repeat(1200) });
    const resFw = validateFrameworkArchive(fwApk, 'cache');
    assert.equal(resFw.isRealJar, false);
    assert.equal(resFw.kind, 'framework-apk');

    const sdkJar = path.join(tmp, 'android.jar');
    createZip(sdkJar, {
      'resources.arsc': 'ARSC' + '0'.repeat(1200),
      'android/app/Activity.class': 'CAFEBABE'
    });
    const resSdk = validateFrameworkArchive(sdkJar, 'sdk');
    assert.equal(resSdk.isRealJar, true);
    assert.equal(resSdk.kind, 'android.jar');

    const noArsc = path.join(tmp, 'bad.jar');
    createZip(noArsc, { 'META-INF/MANIFEST.MF': 'Manifest-Version: 1.0\n' });
    assert.throws(() => validateFrameworkArchive(noArsc, 'FREVERS_ANDROID_JAR'), /missing resources\.arsc/);

    const junk = path.join(tmp, 'junk.jar');
    fs.writeFileSync(junk, 'not a zip archive at all!!!!!!!!');
    assert.throws(() => validateFrameworkArchive(junk, 'FREVERS_ANDROID_JAR'), /not a valid ZIP/);

    assert.throws(() => validateFrameworkArchive(path.join(tmp, 'missing.jar'), 'FREVERS_ANDROID_JAR'), /does not exist/);
    assert.throws(() => validateFrameworkArchive(tmp, 'FREVERS_ANDROID_JAR'), /not a regular file/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('findAndroidFramework detects FREVERS_ANDROID_JAR, SDK platforms, Apktool cache, and Apktool 2.x/3.x JAR layouts', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'frevers-fw-find-'));
  try {
    const workTmp = path.join(tmp, 'work');
    fs.mkdirSync(workTmp, { recursive: true });

    // 1. Invalid FREVERS_ANDROID_JAR surfaces explicit error rather than silent fallback
    const badExplicit = findAndroidFramework(workTmp, {
      env: { FREVERS_ANDROID_JAR: path.join(tmp, 'nope.jar'), PATH: '' },
      homedir: tmp,
      systemFrameworkPaths: [],
      extraApktoolJars: []
    });
    assert.equal(badExplicit.framework, null);
    assert.match(badExplicit.error, /FREVERS_ANDROID_JAR file does not exist/);

    // 2. Valid FREVERS_ANDROID_JAR succeeds
    const validJar = path.join(tmp, 'custom-android.jar');
    createZip(validJar, {
      'resources.arsc': 'ARSC' + '0'.repeat(1200),
      'android/app/Activity.class': 'CAFEBABE'
    });
    const goodExplicit = findAndroidFramework(workTmp, {
      env: { FREVERS_ANDROID_JAR: validJar, PATH: '' },
      homedir: tmp,
      systemFrameworkPaths: [],
      extraApktoolJars: []
    });
    assert.equal(goodExplicit.error, null);
    assert.equal(goodExplicit.framework.path, validJar);
    assert.equal(goodExplicit.framework.isRealJar, true);

    // 3. SDK numerical platform sorting (android-35 > android-9)
    const sdkRoot = path.join(tmp, 'sdk');
    fs.mkdirSync(path.join(sdkRoot, 'platforms', 'android-9'), { recursive: true });
    fs.mkdirSync(path.join(sdkRoot, 'platforms', 'android-35'), { recursive: true });
    createZip(path.join(sdkRoot, 'platforms', 'android-9', 'android.jar'), {
      'resources.arsc': 'ARSC' + '0'.repeat(1200),
      'android/app/Activity.class': 'CAFEBABE'
    });
    createZip(path.join(sdkRoot, 'platforms', 'android-35', 'android.jar'), {
      'resources.arsc': 'ARSC' + '0'.repeat(1200),
      'android/app/Activity.class': 'CAFEBABE'
    });
    const sdkFound = findAndroidFramework(workTmp, {
      env: { ANDROID_HOME: sdkRoot, PATH: '' },
      homedir: tmp,
      systemFrameworkPaths: [],
      extraApktoolJars: []
    });
    assert.match(sdkFound.framework.path, /android-35\/android\.jar$/);

    // 4. Apktool cache (1.apk)
    const fwCache = path.join(tmp, '.local', 'share', 'apktool', 'framework');
    fs.mkdirSync(fwCache, { recursive: true });
    const cached1 = path.join(fwCache, '1.apk');
    createZip(cached1, { 'resources.arsc': 'ARSC' + '0'.repeat(1200) });
    const cacheFound = findAndroidFramework(workTmp, {
      env: { PATH: '' },
      homedir: tmp,
      systemFrameworkPaths: [],
      extraApktoolJars: []
    });
    assert.equal(cacheFound.framework.path, cached1);
    assert.equal(cacheFound.framework.isRealJar, false);

    // 5. Embedded Apktool 3.x layout (prebuilt/android-framework.jar) via launcher script discovery
    const fakeHome = path.join(tmp, 'home2');
    const prefix = path.join(tmp, 'termux-usr');
    fs.mkdirSync(path.join(prefix, 'bin'), { recursive: true });
    fs.mkdirSync(path.join(prefix, 'share', 'java'), { recursive: true });
    const jar3 = path.join(prefix, 'share', 'java', 'apktool.jar');
    createNestedZip(jar3, 'prebuilt/android-framework.jar', {
      'resources.arsc': 'ARSC' + '0'.repeat(1200)
    });
    fs.writeFileSync(
      path.join(prefix, 'bin', 'apktool'),
      '#!/bin/sh\nexec java -jar "$PREFIX/share/java/apktool.jar" "$@"\n',
      { mode: 0o755 }
    );
    const discoveredJars = findApktoolJars({
      pathEnv: path.join(prefix, 'bin'),
      prefix,
      home: fakeHome
    });
    assert.ok(discoveredJars.includes(jar3));

    const jarFound = findAndroidFramework(workTmp, {
      env: { PATH: path.join(prefix, 'bin'), PREFIX: prefix },
      homedir: fakeHome,
      systemFrameworkPaths: []
    });
    assert.equal(jarFound.error, null);
    assert.equal(jarFound.framework.isRealJar, false);
    assert.match(jarFound.framework.source, /prebuilt\/android-framework\.jar/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('buildDashboardApk reports actionable framework error instead of blaming installed Termux packages', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'frevers-dash-err-'));
  const origPath = process.env.PATH;
  const origFw = process.env.FREVERS_ANDROID_JAR;
  const origSdk = process.env.ANDROID_HOME;
  try {
    const fakeBin = path.join(tmp, 'bin');
    fs.mkdirSync(fakeBin, { recursive: true });
    for (const tool of ['java', 'javac', 'keytool', 'aapt2', 'd8', 'apksigner']) {
      fs.writeFileSync(path.join(fakeBin, tool), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    }
    process.env.PATH = fakeBin;
    process.env.FREVERS_ANDROID_JAR = path.join(tmp, 'missing-framework.jar');
    delete process.env.ANDROID_HOME;

    const statusPath = path.join(tmp, 'status.json');
    const logPath = path.join(tmp, 'build.log');
    const out = path.join(tmp, 'out');
    const workTmpDir = path.join(tmp, 'work');
    const res = buildDashboardApk({ statusPath, logPath, out, workTmpDir });
    assert.equal(res.state, 'failed');
    assert.equal(res.failedStep, 'check-tools');
    const detail = res.steps.find((s) => s.name === 'check-tools').detail;
    assert.match(detail, /invalid FREVERS_ANDROID_JAR/);
    assert.doesNotMatch(detail, /pkg install.*openjdk-21/);
  } finally {
    process.env.PATH = origPath;
    if (origFw !== undefined) process.env.FREVERS_ANDROID_JAR = origFw;
    else delete process.env.FREVERS_ANDROID_JAR;
    if (origSdk !== undefined) process.env.ANDROID_HOME = origSdk;
    else delete process.env.ANDROID_HOME;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
