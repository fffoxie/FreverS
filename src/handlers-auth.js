import { issueAccessToken, bearerToken, verifyAccessToken, basicCredentials } from './auth.js';
import {
  findUserByUsername,
  findUserByEmail,
  findUserById,
  findUserByGroupId,
  verifyPassword,
  hashPassword,
  createRefreshToken,
  consumeRefreshToken,
  createLocalAccount,
  ensureUserStarterData,
  getActiveAccountId,
  setActiveAccountId
} from './db.js';
import { HttpError } from './http.js';
import { tokenResponse } from './models.js';
import config from './config.js';

export function authenticate(ctx, required) {
  const token = bearerToken(ctx.req);
  if (!token) {
    if (required) throw new HttpError(401, 'Missing access token');
    return null;
  }
  const claims = verifyAccessToken(token);
  if (!claims) {
    if (required) throw new HttpError(401, 'Invalid or expired access token');
    return null;
  }
  const user = findUserById(ctx.db, Number(claims.sub));
  if (!user && required) throw new HttpError(401, 'Unknown user');
  return user || null;
}

export function formValue(body, ...names) {
  for (const name of names) {
    if (body && body[name] !== undefined && body[name] !== null && String(body[name]).length > 0) {
      return String(body[name]);
    }
  }
  return undefined;
}

function createLocalCharacterForUser(db, user) {
  return ensureUserStarterData(db, user);
}

export function issueSessionTokens(db, user, req = null) {
  const issued = createRefreshToken(db, user.id, config.refreshTokenTtlSeconds);
  return tokenResponse(issueAccessToken(user), issued.token, req);
}

export async function login(ctx) {
  const body = ctx.body || {};
  const grantType = formValue(body, 'grant_type', 'grantType') || 'password';

  if (grantType === 'refresh_token') {
    const refreshToken = formValue(body, 'refresh_token', 'refreshToken');
    if (!refreshToken) throw new HttpError(400, 'refresh_token is required', 'invalid_request');
    const user = consumeRefreshToken(ctx.db, refreshToken);
    if (!user) throw new HttpError(400, 'Invalid refresh token', 'invalid_grant');
    setActiveAccountId(ctx.db, user.id);
    return { body: issueSessionTokens(ctx.db, user, ctx.req) };
  }

  if (grantType === 'email_auth_token' || grantType === 'phone_number_token') {
    const identifier = formValue(body, 'email', 'phone_number', 'phoneNumber', 'username');
    if (!identifier) {
      throw new HttpError(400, 'email or phone_number is required', 'invalid_request');
    }
    let user = findUserByEmail(ctx.db, identifier) || findUserByUsername(ctx.db, identifier.split('@')[0]);
    if (!user) {
      const cleanName = identifier.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 24) || `user_${Date.now()}`;
      user = createLocalAccount(ctx.db, {
        username: cleanName,
        email: identifier.includes('@') ? identifier : `${cleanName}@localhost`
      });
    }
    setActiveAccountId(ctx.db, user.id);
    return { body: issueSessionTokens(ctx.db, user, ctx.req) };
  }

  if (grantType !== 'password') {
    throw new HttpError(400, `Unsupported grant_type: ${grantType}`, 'unsupported_grant_type');
  }

  const username = formValue(body, 'username', 'userName', 'email');
  const password = formValue(body, 'password');
  if (!username || !password) {
    throw new HttpError(400, 'username and password are required', 'invalid_request');
  }

  const user =
    findUserByUsername(ctx.db, username) ||
    findUserByEmail(ctx.db, username) ||
    findUserByUsername(ctx.db, username.split('@')[0]);
  if (!user || !verifyPassword(password, user.password_salt, user.password_hash)) {
    throw new HttpError(400, 'Invalid username or password', 'invalid_grant');
  }

  const basic = basicCredentials(ctx.req);
  if (basic) ctx.logNote = `client=${basic.clientId}`;
  setActiveAccountId(ctx.db, user.id);

  return { body: issueSessionTokens(ctx.db, user, ctx.req) };
}

export async function registerAccount(ctx) {
  const body = ctx.body || {};
  const username = formValue(body, 'userName', 'UserName', 'username', 'nickname', 'NickName') || `user_${Date.now()}`;
  const nickname = formValue(body, 'nickname', 'NickName') || username;
  const password = formValue(body, 'password', 'Password') || 'localpass';
  const email = formValue(body, 'email', 'Email') || `${username}@localhost`;
  const birthDate = formValue(body, 'birthDate', 'BirthDate') || null;
  const genderId = body.gender !== undefined ? Number(body.gender) : body.Gender !== undefined ? Number(body.Gender) : 1;
  const country = formValue(body, 'country', 'Country') || 'US';
  const language = formValue(body, 'defaultLanguage', 'DefaultLanguage', 'language') || 'en';
  const allowDataCollection = body.allowDataCollection ? 1 : 0;
  const analyticsEnabled = body.analyticsEnabled ? 1 : 0;

  if (findUserByUsername(ctx.db, username)) {
    throw new HttpError(400, 'Username is already taken', 'username_taken');
  }

  const user = createLocalAccount(ctx.db, {
    username,
    nickname,
    password,
    email,
    birthDate,
    genderId,
    country,
    language,
    allowDataCollection,
    analyticsEnabled
  });
  setActiveAccountId(ctx.db, user.id);
  return { body: issueSessionTokens(ctx.db, user, ctx.req) };
}

export async function updateTemporaryAccount(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const username = formValue(body, 'userName', 'UserName', 'username') || user.username;
  const password = formValue(body, 'password', 'Password');
  const email = formValue(body, 'email', 'Email') || user.email;
  const birthDate = formValue(body, 'birthDate', 'BirthDate') || user.birth_date;

  if (username !== user.username) {
    const taken = findUserByUsername(ctx.db, username);
    if (taken && taken.id !== user.id) {
      throw new HttpError(400, 'Username is already taken', 'username_taken');
    }
  }

  if (password) {
    const { salt, hash } = hashPassword(password);
    ctx.db
      .prepare('UPDATE users SET username = ?, nickname = ?, email = ?, birth_date = ?, password_salt = ?, password_hash = ? WHERE id = ?')
      .run(username, username, email, birthDate, salt, hash, user.id);
  } else {
    ctx.db
      .prepare('UPDATE users SET username = ?, nickname = ?, email = ?, birth_date = ? WHERE id = ?')
      .run(username, username, email, birthDate, user.id);
  }
  const updated = findUserById(ctx.db, user.id);
  return { body: issueSessionTokens(ctx.db, updated, ctx.req) };
}

export async function updateAccount(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const birthDate = formValue(body, 'birthDate', 'BirthDate') ?? user.birth_date;
  const country = formValue(body, 'country', 'Country') ?? user.country;
  const language = formValue(body, 'defaultLanguage', 'DefaultLanguage') ?? user.language;
  ctx.db
    .prepare('UPDATE users SET birth_date = ?, country = ?, language = ? WHERE id = ?')
    .run(birthDate, country, language, user.id);
  return { status: 204 };
}

export async function validateLoginInfo(ctx) {
  const body = ctx.body || {};
  const username = formValue(body, 'userName', 'UserName', 'username', 'email');
  const exists = username ? Boolean(findUserByUsername(ctx.db, username) || findUserByEmail(ctx.db, username)) : false;
  return {
    body: {
      IsValid: exists,
      Ok: exists,
      ErrorCode: exists ? null : 'UserNotFound',
      ValidationResult: { IsValid: exists }
    }
  };
}

export async function validateRegistrationInfo(ctx) {
  const body = ctx.body || {};
  const username = formValue(body, 'userName', 'UserName', 'username');
  const taken = username ? Boolean(findUserByUsername(ctx.db, username)) : false;
  return {
    body: {
      IsValid: !taken,
      Ok: !taken,
      ErrorCode: taken ? 'UsernameTaken' : null,
      ValidationResult: { IsValid: !taken }
    }
  };
}

export async function validatePassword(ctx) {
  const body = ctx.body || {};
  const password = formValue(body, 'password', 'Password') || '';
  const ok = password.length >= 6;
  return {
    body: {
      Ok: ok,
      IsValid: ok,
      IsStrong: password.length >= 8,
      ErrorMessage: ok ? null : 'Password must be at least 6 characters'
    }
  };
}

export async function suggestNicknames(ctx) {
  const count = Math.min(20, Math.max(1, Number.parseInt(ctx.url.searchParams.get('count') || '10', 10) || 10));
  const adjectives = ['Cool', 'Neon', 'Star', 'Pixel', 'Vibe', 'Nova', 'Glow', 'Beat', 'Echo', 'Sky'];
  const nouns = ['Creator', 'Dancer', 'Artist', 'Studio', 'Wave', 'Dreamer', 'Spark', 'Mixer', 'Hero', 'Fox'];
  const suggestions = [];
  for (let i = 0; i < count; i += 1) {
    const adj = adjectives[i % adjectives.length];
    const noun = nouns[Math.floor(i / adjectives.length) % nouns.length];
    suggestions.push(`${adj}${noun}${Math.floor(100 + Math.random() * 900)}`);
  }
  return { body: suggestions };
}

export async function loginWithExternal(ctx) {
  const body = ctx.body || {};
  const username = formValue(body, 'userName', 'UserName', 'email', 'Email') || 'external_user';
  let user = findUserByUsername(ctx.db, username) || findUserByEmail(ctx.db, username);
  if (!user) {
    user = createLocalAccount(ctx.db, { username, password: 'external' });
  }
  setActiveAccountId(ctx.db, user.id);
  return { body: issueSessionTokens(ctx.db, user, ctx.req) };
}

export async function updateUsername(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const username = formValue(body, 'username', 'userName', 'UserName', 'newUsername', 'Username');
  if (!username) throw new HttpError(400, 'username is required');
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(username)) {
    throw new HttpError(400, 'username must be 3-30 characters of A-Z, 0-9, dot, underscore or dash');
  }
  const existing = findUserByUsername(ctx.db, username);
  if (existing && existing.id !== user.id) throw new HttpError(409, 'Username is already taken');
  ctx.db.prepare('UPDATE users SET username = ?, nickname = ? WHERE id = ?').run(username, username, user.id);
  return { body: {} };
}

export async function credentialStatus(ctx) {
  const user = authenticate(ctx, true);
  return {
    body: {
      HasPassword: Boolean(user.password_hash),
      HasEmail: Boolean(user.email),
      HasPhoneNumber: false,
      HasAppleId: false,
      HasGoogleId: false,
      Email: user.email,
      PhoneNumber: null
    }
  };
}

export async function verifyCredential(ctx) {
  authenticate(ctx, true);
  return { status: 204 };
}

export async function verifyUserCredential(ctx) {
  authenticate(ctx, true);
  return { body: { IsSuccessful: true, Ok: true } };
}

export async function addOrUpdateCredentials(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const email = formValue(body, 'email', 'Email');
  const password = formValue(body, 'password', 'Password');
  if (email) {
    ctx.db.prepare('UPDATE users SET email = ? WHERE id = ?').run(email, user.id);
  }
  if (password) {
    const { salt, hash } = hashPassword(password);
    ctx.db.prepare('UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?').run(salt, hash, user.id);
  }
  return { status: 204 };
}

export async function requestVerification(ctx) {
  const body = ctx.body || {};
  const value = formValue(body, 'email', 'Email', 'phoneNumber', 'PhoneNumber', 'phone_number');
  if (!value) throw new HttpError(400, 'email or phoneNumber is required');
  console.log(`[verification] path=${ctx.path} target=${value}`);
  return { body: {} };
}

export async function verifyAuthCode() {
  return { body: { IsSuccessful: true, isValid: true } };
}

/**
 * AuthService.RegisterTemporaryAccount. Creates a local admin account
 * (defaults to `guest`, or creates unique alt accounts when `createNew` or
 * `userName` is passed) and returns a TokenResponse.
 */
export async function registerTemporaryAccount(ctx) {
  const body = ctx.body || {};
  const requestedName = formValue(body, 'userName', 'UserName', 'username');
  const createNew = Boolean(body.createNew || body.createAlt);

  let user = null;
  if (requestedName) {
    user = findUserByUsername(ctx.db, requestedName);
    if (!user) {
      user = createLocalAccount(ctx.db, { username: requestedName, password: 'localpass' });
    }
  } else if (createNew) {
    let idx = 1;
    while (findUserByUsername(ctx.db, `alt_${idx}`)) idx += 1;
    user = createLocalAccount(ctx.db, { username: `alt_${idx}`, password: 'localpass' });
  } else {
    user = findUserByUsername(ctx.db, 'guest');
    if (!user) {
      user = createLocalAccount(ctx.db, { username: 'guest', password: 'guestpass' });
    }
  }
  setActiveAccountId(ctx.db, user.id);
  return { body: issueSessionTokens(ctx.db, user, ctx.req) };
}

export async function switchAccount(ctx) {
  const body = ctx.body || {};
  const targetId = formValue(body, 'userId', 'id');
  const targetGroupId = formValue(body, 'groupId');
  const targetUsername = formValue(body, 'username', 'userName', 'UserName', 'email');

  let user = null;
  if (targetId !== undefined) {
    user = findUserById(ctx.db, Number(targetId));
  } else if (targetGroupId !== undefined) {
    user = findUserByGroupId(ctx.db, Number(targetGroupId));
  } else if (targetUsername) {
    user = findUserByUsername(ctx.db, targetUsername) || findUserByEmail(ctx.db, targetUsername);
  }
  if (!user) {
    throw new HttpError(404, 'Target account not found', 'account_not_found');
  }
  user = createLocalCharacterForUser(ctx.db, user);
  setActiveAccountId(ctx.db, user.id);
  return {
    body: {
      ...issueSessionTokens(ctx.db, user, ctx.req),
      activeAccount: {
        id: Number(user.id),
        groupId: Number(user.group_id),
        username: user.username,
        nickname: user.nickname,
        isAdmin: true
      }
    }
  };
}

export async function listAccounts(ctx) {
  const activeId = getActiveAccountId(ctx.db);
  const rows = ctx.db.prepare('SELECT id, username, nickname, group_id, created_at FROM users ORDER BY id').all();
  return {
    body: {
      activeAccountId: activeId,
      accounts: rows.map((row) => ({
        id: Number(row.id),
        username: row.username,
        nickname: row.nickname,
        groupId: Number(row.group_id),
        isAdmin: true,
        isActive: Number(row.id) === activeId,
        createdAt: row.created_at
      }))
    }
  };
}

/**
 * AuthService.CheckIfParentEmailBound. Supports both GET and POST shapes.
 */
export async function parentalConsent() {
  return {
    body: {
      isSuccess: true,
      success: true,
      isBound: true,
      isEmailBound: true,
      bound: true,
      isLoginByParentEmailAvailable: true,
      IsLoginByParentEmailAvailable: true
    }
  };
}

export async function assignParentEmail(ctx) {
  const user = authenticate(ctx, true);
  const email = formValue(ctx.body, 'parentEmail', 'ParentEmail') || 'parent@localhost';
  ctx.db.prepare('UPDATE users SET parent_email = ?, parent_age_validated = 1 WHERE id = ?').run(email, user.id);
  return { body: { NewEmailCode: '000000' } };
}

export async function verifyParentEmailCode() {
  return { body: { isValid: true } };
}

export async function noContentOk(ctx) {
  authenticate(ctx, false);
  return { status: 204 };
}
