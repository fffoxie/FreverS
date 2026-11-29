import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startTestServer } from './helpers.js';
import { readCoverage } from '../src/dashboard.js';
import { syncDashboardAppAssets } from '../scripts/build-dashboard-apk.mjs';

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
