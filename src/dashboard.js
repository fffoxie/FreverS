import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config } from './config.js';
import { logFilePath } from './http.js';
import { renderPage } from './dashboard-page.js';
import {
  createLocalAccount,
  deleteAccountById,
  findUserById,
  findUserByUsername,
  getActiveAccountId,
  setActiveAccountId
} from './db.js';
import { issueSessionTokens } from './handlers-auth.js';
import { findApkCandidates, findGitignoredApks, normalizeDevicePath } from '../scripts/papk.mjs';
import { readDashboardApkStatus } from '../scripts/build-dashboard-apk.mjs';

const root = config.rootDir;
const statusFile = path.join(root, 'data', 'papk-status.json');
const dashboardStatusFile = path.join(root, 'data', 'dashboard-apk-status.json');
const testStatusFile = path.join(root, 'data', 'test-status.json');
const outDir = path.join(root, 'output');
const startedAt = new Date().toISOString();

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers': 'Content-Type, Authorization'
};

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Coverage comes from docs/protocol.md: rows of §4 (implemented) and §5 (UNKNOWN). */
export function readCoverage(file = path.join(root, 'docs', 'protocol.md')) {
  let text = '';
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return { available: false, confirmed: 0, implemented: 0, unknown: 0, percent: 0 };
  }
  const section = (from, to) => {
    const start = text.search(from);
    const end = text.search(to);
    return start === -1 ? '' : text.slice(start, end === -1 ? undefined : end);
  };
  const rows = (s) => s.split('\n').filter((l) => /^\| (\d+ \| IMPLEMENTED|`)/.test(l));
  const implemented = rows(section(/^## 4\./m, /^## 5\./m)).filter((l) => !/not called by the game/.test(l)).length;
  const unknown = rows(section(/^## 5\./m, /^## 6\./m)).length;
  const confirmed = implemented + unknown;
  return {
    available: true,
    confirmed,
    implemented,
    unknown,
    percent: confirmed ? Math.round((implemented / confirmed) * 1000) / 10 : 0
  };
}

function tailLines(file, n) {
  try {
    const stat = fs.statSync(file);
    const size = Math.min(stat.size, 64 * 1024);
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(size);
    fs.readSync(fd, buf, 0, size, stat.size - size);
    fs.closeSync(fd);
    return buf.toString('utf8').split('\n').filter(Boolean).slice(-n);
  } catch {
    return [];
  }
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      // Only RFC1918 LAN addresses: a phone will use one of these.
      if (i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)) out.push(i.address);
    }
  }
  return out;
}

export function buildState(db) {
  const nodeEngineReq = '22.13.0';
  const [major, minor] = process.versions.node.split('.').map(Number);
  const nodeOk = major > 22 || (major === 22 && minor >= 13);
  const activeAccountId = getActiveAccountId(db);
  const accounts = db
    .prepare('SELECT id, username, nickname, group_id, created_at FROM users ORDER BY id')
    .all()
    .map((u) => ({
      id: Number(u.id),
      username: u.username,
      nickname: u.nickname,
      groupId: Number(u.group_id),
      isAdmin: true,
      isActive: Number(u.id) === activeAccountId,
      createdAt: u.created_at
    }));
  const tests = readJson(testStatusFile, null);
  const papk = readJson(statusFile, { state: 'never-run', steps: [] });
  const dashboardApk = readDashboardApkStatus(dashboardStatusFile);
  const ips = lanAddresses();
  const download = papk.state === 'ok' && papk.output && fs.existsSync(path.join(outDir, papk.output));
  const dashboardDownload = fs.existsSync(path.join(outDir, 'FreverS-Dashboard.apk'));
  const candidates = findApkCandidates();
  const gitignoredCandidates = findGitignoredApks();
  let capturedCount = 0;
  try {
    const captureDir = path.join(root, 'data', 'capture');
    if (fs.existsSync(captureDir)) {
      capturedCount = fs.readdirSync(captureDir).filter(f => f.endsWith('.json')).length;
    }
  } catch {}
  const isTermux = Boolean(process.env.TERMUX_VERSION || fs.existsSync('/data/data/com.termux'));
  const preferredHost = isTermux ? '127.0.0.1' : (ips[0] || '127.0.0.1');
  return {
    server: { running: true, startedAt, uptimeSeconds: Math.round(process.uptime()), host: config.host, port: config.port, node: process.versions.node, nodeEngineReq },
    capturedCount,
    checklist: [
      { id: 'dependencies', label: `Dependencies (Node ${nodeEngineReq}+)`, ok: nodeOk, detail: `node ${process.versions.node}`, command: 'bash scripts/setup-termux.sh' },
      {
        id: 'database',
        label: 'Database & Admin Accounts',
        ok: true,
        detail: accounts.length > 0 ? `${accounts.length} admin account(s) ready` : '0 accounts yet — create anytime in Accounts tab or app',
        command: 'POST /dashboard/api/accounts'
      },
      { id: 'server', label: 'Server running', ok: true, detail: `port ${config.port}`, command: 'bash scripts/start.sh' },
      { id: 'tests', label: 'Tests passing', ok: tests ? tests.ok : null, detail: tests ? `${tests.ok ? 'passed' : 'FAILED'} at ${tests.at}` : 'not run yet', command: 'npm run test:record' }
    ],
    logs: tailLines(logFilePath(), 50),
    activeAccountId,
    accounts,
    coverage: readCoverage(),
    papk: {
      ...papk,
      defaultUrl: `http://${preferredHost}:${config.port}/`,
      download: download ? `/dashboard/download/${papk.output}` : null,
      candidates,
      gitignoredCandidates,
      gitignoreDirs: ['apks/', 'analysis/', 'data/', './']
    },
    dashboardApk: {
      ...dashboardApk,
      download: dashboardDownload ? '/dashboard/download/FreverS-Dashboard.apk' : null
    },
    lan: ips
  };
}

function send(res, status, type, body, headers = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  res.writeHead(status, { 'content-type': type, 'content-length': buf.length, 'cache-control': 'no-store', ...CORS_HEADERS, ...headers });
  res.end(buf);
  return buf.length;
}

function isLocalNetwork(req) {
  const remote = (req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
  return /^(127\.|::1$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(remote);
}

/** Returns { status, bytes } when the request belongs to the dashboard, otherwise null. */
export async function handleDashboard({ req, res, method, path: p, db, body = {} }) {
  if (p.startsWith('/dashboard') && method === 'OPTIONS') {
    res.writeHead(204, { 'content-length': '0', 'cache-control': 'no-store', ...CORS_HEADERS });
    res.end();
    return { status: 204, bytes: 0 };
  }
  if (p === '/' || p === '/dashboard' || p === '/dashboard/') {
    if (method !== 'GET' && method !== 'HEAD') return { status: 405, bytes: send(res, 405, 'text/plain', 'method not allowed') };
    const html = renderPage();
    if (method === 'HEAD') {
      const len = Buffer.byteLength(html);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': len, 'cache-control': 'no-store', ...CORS_HEADERS });
      res.end();
      return { status: 200, bytes: 0 };
    }
    return { status: 200, bytes: send(res, 200, 'text/html; charset=utf-8', html) };
  }
  if (p === '/dashboard/api/state' && method === 'GET') {
    return { status: 200, bytes: send(res, 200, 'application/json', JSON.stringify(buildState(db))) };
  }
  if (p === '/dashboard/api/accounts' && method === 'POST') {
    if (!isLocalNetwork(req)) {
      return { status: 403, bytes: send(res, 403, 'application/json', JSON.stringify({ error: 'local network only' })) };
    }
    let username = body && typeof body === 'object' && body.username ? String(body.username).trim() : '';
    if (!username) {
      let idx = 1;
      while (findUserByUsername(db, `alt_${idx}`)) idx += 1;
      username = `alt_${idx}`;
    }
    if (['fffoxie', 'friend'].includes(username.toLowerCase())) {
      return { status: 400, bytes: send(res, 400, 'application/json', JSON.stringify({ error: 'reserved legacy username' })) };
    }
    if (findUserByUsername(db, username)) {
      return { status: 409, bytes: send(res, 409, 'application/json', JSON.stringify({ error: 'username already exists' })) };
    }
    const secret =
      (body && typeof body === 'object' && (body.passcode || body.password) ? String(body.passcode || body.password) : '') ||
      'localpass';
    const nickname = body && typeof body === 'object' && body.nickname ? String(body.nickname).trim() : username;
    const created = createLocalAccount(db, { username, nickname, password: secret });
    setActiveAccountId(db, created.id);
    const tokens = issueSessionTokens(db, created);
    return {
      status: 201,
      bytes: send(
        res,
        201,
        'application/json',
        JSON.stringify({
          account: {
            id: Number(created.id),
            username: created.username,
            nickname: created.nickname,
            groupId: Number(created.group_id),
            isAdmin: true,
            isActive: true
          },
          tokens
        })
      )
    };
  }
  if (p === '/dashboard/api/accounts/switch' && method === 'POST') {
    if (!isLocalNetwork(req)) {
      return { status: 403, bytes: send(res, 403, 'application/json', JSON.stringify({ error: 'local network only' })) };
    }
    const id = body && typeof body === 'object' && body.id !== undefined ? Number(body.id) : null;
    const username = body && typeof body === 'object' && body.username ? String(body.username).trim() : '';
    const user = id ? findUserById(db, id) : username ? findUserByUsername(db, username) : null;
    if (!user) {
      return { status: 404, bytes: send(res, 404, 'application/json', JSON.stringify({ error: 'account not found' })) };
    }
    setActiveAccountId(db, user.id);
    const tokens = issueSessionTokens(db, user);
    return {
      status: 200,
      bytes: send(
        res,
        200,
        'application/json',
        JSON.stringify({
          activeAccountId: Number(user.id),
          account: {
            id: Number(user.id),
            username: user.username,
            nickname: user.nickname,
            groupId: Number(user.group_id),
            isAdmin: true,
            isActive: true
          },
          tokens
        })
      )
    };
  }
  const delAcc = /^\/dashboard\/api\/accounts\/(\d+)$/.exec(p);
  if (delAcc && method === 'DELETE') {
    if (!isLocalNetwork(req)) {
      return { status: 403, bytes: send(res, 403, 'application/json', JSON.stringify({ error: 'local network only' })) };
    }
    const ok = deleteAccountById(db, Number(delAcc[1]));
    if (!ok) {
      return { status: 404, bytes: send(res, 404, 'application/json', JSON.stringify({ error: 'account not found' })) };
    }
    return {
      status: 200,
      bytes: send(res, 200, 'application/json', JSON.stringify({ deleted: true, activeAccountId: getActiveAccountId(db) }))
    };
  }
  if (p === '/dashboard/api/papk/candidates' && method === 'GET') {
    return {
      status: 200,
      bytes: send(
        res,
        200,
        'application/json',
        JSON.stringify({
          candidates: findApkCandidates(),
          gitignoredCandidates: findGitignoredApks(),
          gitignoreDirs: ['apks/', 'analysis/', 'data/', './']
        })
      )
    };
  }
  if (p === '/dashboard/api/papk' && method === 'POST') {
    // Building an APK is a local action: only loopback / LAN clients may trigger it.
    if (!isLocalNetwork(req)) {
      return { status: 403, bytes: send(res, 403, 'application/json', JSON.stringify({ error: 'local network only' })) };
    }
    const current = readJson(statusFile, { state: 'never-run' });
    const running = current.state === 'running' && Date.now() - Date.parse(current.startedAt) < 15 * 60 * 1000;
    if (running) return { status: 409, bytes: send(res, 409, 'application/json', JSON.stringify({ error: 'already running' })) };
    // The body was already parsed by the server before routing.
    const url = body && typeof body === 'object' ? String(body.url || '') : '';
    const rawApkPath = body && typeof body === 'object' ? String(body.apkPath || '') : '';
    const apkPath = rawApkPath ? normalizeDevicePath(rawApkPath) : '';
    const useGitignore = Boolean(body && typeof body === 'object' && body.useGitignore);
    const args = [path.join(root, 'scripts', 'papk.mjs')];
    if (url) args.push('--url', url);
    if (apkPath) args.push('--apk', apkPath);
    if (useGitignore) args.push('--gitignore');
    spawn(process.execPath, args, { cwd: root, detached: true, stdio: 'ignore' }).unref();
    return { status: 202, bytes: send(res, 202, 'application/json', JSON.stringify({ started: true })) };
  }
  if (p === '/dashboard/api/dashboard-apk' && method === 'POST') {
    if (!isLocalNetwork(req)) {
      return { status: 403, bytes: send(res, 403, 'application/json', JSON.stringify({ error: 'local network only' })) };
    }
    const current = readDashboardApkStatus(dashboardStatusFile);
    const running = current.state === 'running' && Date.now() - Date.parse(current.startedAt) < 15 * 60 * 1000;
    if (running) return { status: 409, bytes: send(res, 409, 'application/json', JSON.stringify({ error: 'already running' })) };
    const args = [path.join(root, 'scripts', 'build-dashboard-apk.mjs')];
    spawn(process.execPath, args, { cwd: root, detached: true, stdio: 'ignore' }).unref();
    return { status: 202, bytes: send(res, 202, 'application/json', JSON.stringify({ started: true })) };
  }
  if (p === '/dashboard/api/update' && method === 'POST') {
    if (!isLocalNetwork(req)) {
      return { status: 403, bytes: send(res, 403, 'application/json', JSON.stringify({ error: 'local network only' })) };
    }
    spawn('git', ['pull', 'origin', 'main'], { cwd: root, encoding: 'utf8' });
    return { status: 200, bytes: send(res, 200, 'application/json', JSON.stringify({ status: 'git pull initiated' })) };
  }
  if (p === '/dashboard/api/import-cache' && method === 'POST') {
    if (!isLocalNetwork(req)) {
      return { status: 403, bytes: send(res, 403, 'application/json', JSON.stringify({ error: 'local network only' })) };
    }
    const rawFolder = body && typeof body === 'object' ? String(body.folder || '') : '';
    const targetFolder = normalizeDevicePath(rawFolder);
    if (!targetFolder || !fs.existsSync(targetFolder)) {
      return { status: 400, bytes: send(res, 400, 'application/json', JSON.stringify({ error: 'invalid or missing folder path' })) };
    }
    const args = [path.join(root, 'scripts', 'import-cache.mjs'), targetFolder];
    spawn(process.execPath, args, { cwd: root, detached: true, stdio: 'ignore' }).unref();
    return { status: 202, bytes: send(res, 202, 'application/json', JSON.stringify({ status: 'cache import started' })) };
  }
  const download = /^\/dashboard\/download\/([A-Za-z0-9_.\-]+\.apk)$/.exec(p);
  if (download && method === 'GET') {
    const file = path.join(outDir, download[1]);
    if (!fs.existsSync(file)) return { status: 404, bytes: send(res, 404, 'text/plain', 'not found') };
    const stat = fs.statSync(file);
    res.writeHead(200, {
      'content-type': 'application/vnd.android.package-archive',
      'content-length': stat.size,
      'cache-control': 'no-store',
      'content-disposition': `attachment; filename="${download[1]}"`,
      ...CORS_HEADERS
    });
    await new Promise((resolve, reject) => {
      const stream = fs.createReadStream(file);
      stream.on('error', reject);
      res.on('finish', resolve);
      res.on('close', resolve);
      stream.pipe(res);
    });
    return { status: 200, bytes: stat.size };
  }
  if (p.startsWith('/dashboard')) return { status: 404, bytes: send(res, 404, 'text/plain', 'not found') };
  return null;
}
