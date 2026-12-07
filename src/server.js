import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { config as globalConfig } from './config.js';
import { openDatabase, seedAccounts } from './db.js';
import { matchEndpoint, normalizePath } from './endpoints.js';
import { setPublicBaseUrl, getPublicBaseUrl } from './models.js';
import { handleDashboard } from './dashboard.js';
import { serveAsset } from './assets.js';
import { HttpError, parseRequestBody, sendJson, logRequest, logUnknown, logCapturedRequest } from './http.js';

function errorPayload(error) {
  if (error instanceof HttpError) {
    const payload = {
      error: error.code || 'request_error',
      error_description: error.message,
      message: error.message,
      isError: true,
      errorMessage: error.message
    };
    return { status: error.status, payload };
  }
  return {
    status: 500,
    payload: { error: 'server_error', error_description: 'Internal server error', isError: true }
  };
}

function sendEndpointResult(res, result, method = 'GET') {
  const status = result.status || 200;
  const isHead = method === 'HEAD';
  if (result.rawBody !== undefined) {
    const body = Buffer.isBuffer(result.rawBody) ? result.rawBody : Buffer.from(String(result.rawBody));
    res.writeHead(status, {
      'content-type': result.contentType || 'application/octet-stream',
      'content-length': body.length,
      'cache-control': 'no-store',
      ...(result.headers || {})
    });
    res.end(isHead ? undefined : body);
    return { status, bytes: isHead ? 0 : body.length };
  }
  if (status === 204) {
    res.writeHead(204, {
      'content-length': '0',
      'cache-control': 'no-store',
      ...(result.headers || {})
    });
    res.end();
    return { status: 204, bytes: 0 };
  }
  const payload = result.body;
  const body = Buffer.from(payload === undefined || payload === null ? '' : JSON.stringify(payload));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': body.length,
    'cache-control': 'no-store',
    ...(result.headers || {})
  });
  res.end(isHead ? undefined : body);
  return { status, bytes: isHead ? 0 : body.length };
}

export function createApp({ dbPath = globalConfig.dbPath, seed = globalConfig.seed } = {}) {
  const db = openDatabase(dbPath);
  const seedResult = seedAccounts(db, seed);
  // Files live next to the database so tests and operators can point
  // FREVERS_DB_PATH at an isolated directory (docs/ASSET_CREATION.md §3).
  const dataDir = path.dirname(path.resolve(dbPath));
  const assetRoot = path.join(dataDir, 'assets');
  const mediaRoot = path.join(dataDir, 'videos');
  const storageRoot = path.join(dataDir, 'storage');

  const server = http.createServer(async (req, res) => {
    const started = process.hrtime.bigint();
    let url;
    try {
      url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    } catch {
      sendJson(res, 400, { error: 'bad_request', error_description: 'Malformed URL' });
      return;
    }
    const method = (req.method || 'GET').toUpperCase();
    const reqPath = normalizePath(url.pathname);

    let parsed;
    try {
      parsed = await parseRequestBody(req);
    } catch (error) {
      const { status, payload } = errorPayload(error);
      sendJson(res, status, payload);
      logRequest({ method, path: reqPath, status, bytes: 0, ms: Number(process.hrtime.bigint() - started) / 1e6 });
      return;
    }

    let status = 200;
    let bytes = 0;
    let note = '';
    try {
      if (reqPath.startsWith('/assets/') || reqPath.startsWith('/media/')) {
        const match = matchEndpoint(method, reqPath);
        if (match) {
          const ctx = {
            req,
            res,
            url,
            method,
            path: reqPath,
            body: parsed.body,
            text: parsed.text,
            raw: parsed.raw,
            db,
            assetRoot,
            mediaRoot,
            storageRoot,
            params: match.params,
            logNote: ''
          };
          const result = await match.endpoint.handler(ctx);
          if (!result) throw new Error(`Handler for ${match.endpoint.id} returned no result`);
          if (result.streamed) {
            status = result.status || 200;
            bytes = result.bytes || 0;
            note = ctx.logNote || 'asset';
          } else {
            const sent = sendEndpointResult(res, result, method);
            status = sent.status;
            bytes = sent.bytes;
            note = ctx.logNote || '';
          }
        } else {
          const asset = serveAsset(req, res, { requestPath: reqPath, assetRoot, mediaRoot });
          if (asset) {
            status = asset.status;
            bytes = asset.bytes;
            note = 'asset';
          }
        }
      } else {
        const dashboard = await handleDashboard({ req, res, method, path: reqPath, db, body: parsed.body });
        if (dashboard) {
          status = dashboard.status;
          bytes = dashboard.bytes;
          note = 'dashboard';
        } else {
          const match = matchEndpoint(method, reqPath);
          if (!match) {
            const preview =
              globalConfig.logUnknownBodyPreview > 0 && parsed.text
                ? parsed.text.slice(0, globalConfig.logUnknownBodyPreview)
                : '';
            logUnknown({
              method,
              path: reqPath,
              bodySize: parsed.raw.length,
              contentType: req.headers['content-type'],
              preview,
              raw: parsed.raw,
              headers: req.headers
            });

            if (globalConfig.captureMode) {
              logCapturedRequest({
                method,
                path: reqPath,
                headers: req.headers,
                body: parsed.body
              });
              const body = Buffer.from(JSON.stringify({}));
              status = 200;
              res.writeHead(200, {
                'content-type': 'application/json; charset=utf-8',
                'content-length': body.length,
                'cache-control': 'no-store'
              });
              res.end(body);
              bytes = body.length;
              note = 'captured';
            } else {
              status = 404;
              const body = Buffer.from(
                JSON.stringify({ error: 'not_found', error_description: `No route for ${method} ${reqPath}` })
              );
              res.writeHead(404, {
                'content-type': 'application/json; charset=utf-8',
                'content-length': body.length
              });
              res.end(body);
              bytes = body.length;
            }
          } else {
            const ctx = {
              req,
              res,
              url,
              method,
              path: reqPath,
              body: parsed.body,
              text: parsed.text,
              raw: parsed.raw,
              db,
              assetRoot,
              mediaRoot,
              storageRoot,
              params: match.params,
              logNote: ''
            };
            const result = await match.endpoint.handler(ctx);
            if (!result) throw new Error(`Handler for ${match.endpoint.id} returned no result`);
            if (result.streamed) {
              status = result.status || 200;
              bytes = result.bytes || 0;
              note = ctx.logNote || 'asset';
            } else {
              const sent = sendEndpointResult(res, result, method);
              status = sent.status;
              bytes = sent.bytes;
              note = ctx.logNote || '';
            }
          }
        }
      }
    } catch (error) {
      const { status: errorStatus, payload } = errorPayload(error);
      status = errorStatus;
      if (errorStatus === 500) console.error('[error]', error);
      const body = Buffer.from(JSON.stringify(payload));
      res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': body.length
      });
      res.end(body);
      bytes = body.length;
    }

    logRequest({
      method,
      path: reqPath,
      status,
      bytes,
      ms: Math.round(Number(process.hrtime.bigint() - started) / 1e6),
      note
    });
  });

  return { server, db, seedResult };
}

const recentDashboardFile = path.join(globalConfig.rootDir, 'data', 'recent-dashboard.json');

// FreverS tracks the dashboard URL of the currently running instance. On every
// start the previous file is deleted first so a restarted/new instance never
// leaves a stale "recent dashboard" URL behind (nothing is left to remove).
function writeRecentDashboard(url, port, host) {
  try {
    fs.rmSync(recentDashboardFile, { force: true });
    fs.mkdirSync(path.dirname(recentDashboardFile), { recursive: true });
    fs.writeFileSync(
      recentDashboardFile,
      JSON.stringify(
        {
          url,
          port,
          host,
          pid: process.pid,
          startedAt: new Date().toISOString()
        },
        null,
        2
      ),
      'utf8'
    );
  } catch {
    // The state file must never prevent the server from starting.
  }
}

export async function start({ port = globalConfig.port, host = globalConfig.host, ...options } = {}) {
  const app = createApp(options);
  const server = app.server;
  let address;
  let lastError;
  // Try the configured port first. On a clash (EADDRINUSE) fall back to an
  // OS-assigned free port so every start gets a unique URL and never crashes
  // with "address already in use".
  const portsToTry = port === 0 ? [0] : [port, 0];
  for (const tryPort of portsToTry) {
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(tryPort, host, resolve);
      });
      address = server.address();
      break;
    } catch (error) {
      lastError = error;
      try {
        server.close();
      } catch {
        // ignore; ensures a clean state before the next listen attempt
      }
      if (error.code === 'EADDRINUSE' && tryPort !== 0) {
        console.log(`[frevers] port ${tryPort} is already in use; switching to a free port for a unique URL...`);
        continue;
      }
      throw error;
    }
  }
  if (!address) throw lastError || new Error('could not start server');

  if (!process.env.FREVERS_PUBLIC_BASE_URL) {
    const advertisedHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
    setPublicBaseUrl(`http://${advertisedHost}:${address.port}`);
  }
  const publicUrl = getPublicBaseUrl();
  console.log(`[frevers] listening on ${publicUrl}`);
  console.log(`[frevers] dashboard: ${publicUrl}/dashboard`);
  writeRecentDashboard(publicUrl, address.port, host);
  if (app.seedResult.created.length > 0) {
    console.log(`[frevers] seeded accounts: ${app.seedResult.created.join(', ')}`);
  }
  if (app.seedResult.credentialsPath) {
    console.log(`[frevers] generated passwords written to ${app.seedResult.credentialsPath}`);
  }
  console.log('[frevers] log every request; unknown routes are logged as [unknown-route]');
  return app;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain || process.env.FREVERS_AUTOSTART === '1') {
  start().catch((error) => {
    console.error('[frevers] failed to start:', error);
    process.exitCode = 1;
  });
}
