#!/usr/bin/env node
/**
 * Smoke test against a running local server:
 *   1. verify /health
 *   2. register or log in as a local Admin user (and verify fffoxie/friend do not exist)
 *   3. read the current profile (/me) and verify Admin permissions
 *   4. fetch avatar/group data for the account
 *
 * Usage:
 *   FREVERS_URL=http://127.0.0.1:3000 npm run smoke
 */
const defaultPort = process.env.FREVERS_PORT || process.env.PORT || '3000';
const baseUrl = (process.env.FREVERS_URL || process.env.FREVERS_PUBLIC_BASE_URL || `http://127.0.0.1:${defaultPort}`).replace(/\/+$/, '');

function fail(message, detail) {
  console.error(`SMOKE FAIL: ${message}`);
  if (detail !== undefined) console.error(detail);
  process.exit(1);
}

async function json(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Expected JSON from ${response.url}, got: ${text.slice(0, 200)}`);
  }
}

const health = await fetch(`${baseUrl}/health`).catch((error) => fail(`server not reachable at ${baseUrl}`, error.message));
if (!health || !health.ok) fail(`health check failed (${health && health.status})`);
const healthBody = await json(health);
if (healthBody.service !== 'frevers') fail(`port ${baseUrl} is answering but is not FreverS`, healthBody);
console.log(`health: ${health.status} (${healthBody.service})`);

// Verify legacy accounts do not exist
const listRes = await fetch(`${baseUrl}/Account/List`);
if (listRes.ok) {
  const listed = await json(listRes);
  const legacy = (listed.accounts || []).filter((a) => ['fffoxie', 'friend'].includes(a.username.toLowerCase()));
  if (legacy.length > 0) {
    fail('legacy accounts fffoxie/friend must not exist', legacy);
  }
}

let username = process.env.FREVERS_USER1 || '';
let password = process.env.FREVERS_USER1_PASSWORD || '';
let createdTempUser = false;

if (!username || !password) {
  username = `smoke_${Date.now()}`;
  password = 'SmokePassword123';
  const regRes = await fetch(`${baseUrl}/Account/Register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userName: username, password })
  });
  const regBody = await json(regRes);
  if (!regRes.ok || !regBody.access_token) {
    fail(`temporary smoke registration failed (${regRes.status})`, regBody);
  }
  createdTempUser = true;
}

const loginResponse = await fetch(`${baseUrl}/connect/token`, {
  method: 'POST',
  headers: {
    'content-type': 'application/x-www-form-urlencoded',
    authorization: `Basic ${Buffer.from('Server:smoke').toString('base64')}`
  },
  body: new URLSearchParams({
    grant_type: 'password',
    scope: 'friends_factory.creators_api offline_access',
    username,
    password
  })
});
const tokenBody = await json(loginResponse);
if (!loginResponse.ok || !tokenBody.access_token) {
  fail(`login failed (${loginResponse.status})`, tokenBody);
}
console.log(`login: ${username} ok (access token ${tokenBody.access_token.length} chars)`);

const auth = { authorization: `Bearer ${tokenBody.access_token}` };
const meResponse = await fetch(`${baseUrl}/me`, { headers: auth });
const me = await json(meResponse);
if (!meResponse.ok) fail(`GET /me failed (${meResponse.status})`, me);
if (!me.IsAdmin || !me.IsEmployee) fail('expected every account to have Admin privileges', me);
console.log(`profile: Id=${me.Id} GroupId=${me.GroupId} Nickname=${me.Nickname} IsAdmin=${me.IsAdmin}`);

const avatarUrl = `${baseUrl}/group/${me.GroupId}`;
const avatarResponse = await fetch(avatarUrl, { headers: auth });
const avatar = await json(avatarResponse);
if (!avatarResponse.ok) fail(`GET ${avatarUrl} failed (${avatarResponse.status})`, avatar);
if (avatar.MainGroupId !== me.GroupId) {
  fail('avatar/group response does not belong to the logged-in user', avatar);
}
console.log(
  `avatar data: group=${avatar.MainGroupId} nickname=${avatar.NickName} ` +
    `followers=${avatar.KPI && avatar.KPI.FollowersCount}`
);

if (createdTempUser) {
  await fetch(`${baseUrl}/dashboard/api/accounts/${me.Id}`, { method: 'DELETE' }).catch(() => {});
}

console.log('SMOKE OK');
