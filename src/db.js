import fs from 'node:fs';
import path from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import config from './config.js';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password, salt, expectedHash) {
  const actual = scryptSync(password, salt, SCRYPT_KEYLEN);
  const expected = Buffer.from(expectedHash, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function generatedPassword() {
  return randomBytes(15).toString('base64url');
}

function ensureDataDir(dbPath) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function openDatabase(dbPath = config.dbPath) {
  ensureDataDir(dbPath);
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      nickname TEXT NOT NULL,
      email TEXT NOT NULL,
      group_id INTEGER NOT NULL UNIQUE,
      password_salt TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 1,
      is_employee INTEGER NOT NULL DEFAULT 1,
      is_qa INTEGER NOT NULL DEFAULT 1,
      is_moderator INTEGER NOT NULL DEFAULT 1,
      is_artist INTEGER NOT NULL DEFAULT 1,
      main_character_id INTEGER,
      onboarding_completed INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS server_settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS refresh_tokens_user_id ON refresh_tokens(user_id);

    CREATE TABLE IF NOT EXISTS age_quiz_answers (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      quiz_state TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS characters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      gender_id INTEGER NOT NULL DEFAULT 1,
      race_id INTEGER NOT NULL DEFAULT 1,
      character_style_id INTEGER NOT NULL DEFAULT 1,
      universe_id INTEGER NOT NULL DEFAULT 1,
      access INTEGER NOT NULL DEFAULT 0,
      is_frever_star INTEGER NOT NULL DEFAULT 0,
      public_for_creation INTEGER NOT NULL DEFAULT 1,
      public_for_background_dancing INTEGER NOT NULL DEFAULT 1,
      uma_recipe TEXT NOT NULL DEFAULT '{}',
      wardrobe_ids TEXT NOT NULL DEFAULT '[]',
      files TEXT NOT NULL DEFAULT '[]',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS characters_group_id ON characters(group_id);

    CREATE TABLE IF NOT EXISTS outfits (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      save_method INTEGER NOT NULL DEFAULT 0,
      gender_wardrobes TEXT NOT NULL DEFAULT '{}',
      wardrobe_ids TEXT NOT NULL DEFAULT '[]',
      uma_shared_colors TEXT NOT NULL DEFAULT '[]',
      files TEXT NOT NULL DEFAULT '[]',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS outfits_group_id ON outfits(group_id);

    CREATE TABLE IF NOT EXISTS levels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      remixed_from_level_id INTEGER,
      school_task_id INTEGER,
      level_type_id INTEGER NOT NULL DEFAULT 1,
      description TEXT NOT NULL DEFAULT '',
      contains_copyrighted_content INTEGER NOT NULL DEFAULT 0,
      events TEXT NOT NULL DEFAULT '[]',
      first_event_files TEXT NOT NULL DEFAULT '[]',
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS levels_group_id ON levels(group_id);

    CREATE TABLE IF NOT EXISTS videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      level_id INTEGER,
      upload_id TEXT,
      duration INTEGER NOT NULL DEFAULT 5,
      size INTEGER NOT NULL DEFAULT 0,
      access INTEGER NOT NULL DEFAULT 0,
      is_remixable INTEGER NOT NULL DEFAULT 1,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      description TEXT NOT NULL DEFAULT '',
      hashtags TEXT NOT NULL DEFAULT '[]',
      mentions TEXT NOT NULL DEFAULT '[]',
      tagged_groups TEXT NOT NULL DEFAULT '[]',
      likes_count INTEGER NOT NULL DEFAULT 0,
      views_count INTEGER NOT NULL DEFAULT 0,
      comments_count INTEGER NOT NULL DEFAULT 0,
      shares_count INTEGER NOT NULL DEFAULT 0,
      remixes_count INTEGER NOT NULL DEFAULT 0,
      file_url TEXT NOT NULL DEFAULT '',
      thumbnail_url TEXT NOT NULL DEFAULT '',
      task_id INTEGER NOT NULL DEFAULT 0,
      template_ids TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS videos_group_id ON videos(group_id);

    CREATE TABLE IF NOT EXISTS video_likes (
      video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (video_id, group_id)
    );

    CREATE TABLE IF NOT EXISTS video_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL,
      viewed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS video_comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL,
      text TEXT NOT NULL,
      reply_to_comment_id INTEGER,
      root_comment_key TEXT NOT NULL DEFAULT '',
      is_pinned INTEGER NOT NULL DEFAULT 0,
      likes_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS video_comments_video_id ON video_comments(video_id);

    CREATE TABLE IF NOT EXISTS video_comment_likes (
      comment_id INTEGER NOT NULL REFERENCES video_comments(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL,
      PRIMARY KEY (comment_id, group_id)
    );

    CREATE TABLE IF NOT EXISTS followers (
      follower_group_id INTEGER NOT NULL,
      following_group_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (follower_group_id, following_group_id)
    );

    CREATE TABLE IF NOT EXISTS blocked_users (
      group_id INTEGER NOT NULL,
      blocked_group_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (group_id, blocked_group_id)
    );

    CREATE TABLE IF NOT EXISTS crews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      description TEXT NOT NULL DEFAULT '',
      message_of_day TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 1,
      language_id INTEGER NOT NULL DEFAULT 1,
      trophy_score INTEGER NOT NULL DEFAULT 100,
      files TEXT NOT NULL DEFAULT '[]',
      chat_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS crew_members (
      crew_id INTEGER NOT NULL REFERENCES crews(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL,
      role_id INTEGER NOT NULL DEFAULT 4,
      status TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (crew_id, group_id)
    );

    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL DEFAULT '',
      type INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_members (
      chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL,
      muted_until TEXT,
      last_read_message_id INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (chat_id, group_id)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL,
      text TEXT NOT NULL DEFAULT '',
      video_id INTEGER,
      files TEXT NOT NULL DEFAULT '[]',
      reply_to_message_id INTEGER,
      likes_count INTEGER NOT NULL DEFAULT 0,
      is_deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS chat_messages_chat_id ON chat_messages(chat_id);

    CREATE TABLE IF NOT EXISTS chat_message_likes (
      message_id INTEGER NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
      group_id INTEGER NOT NULL,
      PRIMARY KEY (message_id, group_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      data TEXT NOT NULL DEFAULT '{}',
      has_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS notifications_group_id ON notifications(group_id);

    CREATE TABLE IF NOT EXISTS user_sounds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL,
      name TEXT NOT NULL DEFAULT 'Local Sound',
      duration INTEGER NOT NULL DEFAULT 5000,
      size INTEGER NOT NULL DEFAULT 0,
      files TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS favorite_sounds (
      group_id INTEGER NOT NULL,
      sound_id INTEGER NOT NULL,
      sound_type INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (group_id, sound_id, sound_type)
    );

    CREATE TABLE IF NOT EXISTS purchased_assets (
      group_id INTEGER NOT NULL,
      asset_type TEXT NOT NULL,
      asset_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (group_id, asset_type, asset_id)
    );

    CREATE TABLE IF NOT EXISTS claimed_rewards (
      group_id INTEGER NOT NULL,
      reward_key TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (group_id, reward_key)
    );

    CREATE TABLE IF NOT EXISTS storage_files (
      key TEXT PRIMARY KEY,
      upload_id TEXT,
      group_id INTEGER,
      size INTEGER NOT NULL DEFAULT 0,
      content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS asset_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_type TEXT NOT NULL,
      asset_id INTEGER NOT NULL,
      file_kind TEXT NOT NULL DEFAULT 'MainFile',
      platform TEXT NOT NULL DEFAULT 'Android',
      resolution TEXT NOT NULL DEFAULT '',
      version TEXT NOT NULL DEFAULT '1',
      upload_id TEXT,
      storage_key TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0,
      content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      sha256 TEXT NOT NULL DEFAULT '',
      md5 TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(asset_type, asset_id, file_kind, platform, resolution)
    );
    CREATE INDEX IF NOT EXISTS asset_files_lookup ON asset_files(asset_type, asset_id);
  `);

  // Safe migrations for existing databases
  ensureColumn(db, 'users', 'is_admin', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'bio', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'users', 'bio_links', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn(db, 'users', 'birth_date', 'TEXT');
  ensureColumn(db, 'users', 'gender_id', 'INTEGER');
  ensureColumn(db, 'users', 'country', "TEXT NOT NULL DEFAULT 'US'");
  ensureColumn(db, 'users', 'language', "TEXT NOT NULL DEFAULT 'en'");
  ensureColumn(db, 'users', 'soft_currency', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'hard_currency', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'xp', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'level', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'is_star_creator', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'onboarding_tasks_completed', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'parent_email', 'TEXT');
  ensureColumn(db, 'users', 'parent_age_validated', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'data_collection_enabled', 'INTEGER');
  ensureColumn(db, 'users', 'analytics_enabled', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn(db, 'users', 'advertising_id', 'TEXT');
  ensureColumn(db, 'users', 'supported_star_creator_code', 'TEXT');
  ensureColumn(db, 'users', 'invitation_code', 'TEXT');
  ensureColumn(db, 'users', 'status_online_at', 'TEXT');
  ensureColumn(db, 'users', 'is_premium', 'INTEGER NOT NULL DEFAULT 1');

  // Remove legacy hardcoded seed accounts ('fffoxie', 'friend') if present
  const legacy = db.prepare("SELECT id, group_id FROM users WHERE LOWER(username) IN ('fffoxie', 'friend')").all();
  if (legacy.length > 0) {
    for (const row of legacy) {
      db.prepare('DELETE FROM characters WHERE group_id = ?').run(row.group_id);
      db.prepare('DELETE FROM crew_members WHERE group_id = ?').run(row.group_id);
      db.prepare('DELETE FROM chat_members WHERE group_id = ?').run(row.group_id);
      db.prepare('DELETE FROM users WHERE id = ?').run(row.id);
    }
  }

  // Every account on this private local server has full Admin permissions
  db.exec(`
    UPDATE users
    SET is_admin = 1,
        is_employee = 1,
        is_qa = 1,
        is_moderator = 1,
        is_artist = 1,
        is_star_creator = 1,
        is_premium = 1
    WHERE is_admin = 0
       OR is_employee = 0
       OR is_qa = 0
       OR is_moderator = 0
       OR is_artist = 0
       OR is_star_creator = 0
       OR is_premium = 0;
  `);

  return db;
}

export function nextAvailableGroupId(db) {
  const row = db.prepare('SELECT COALESCE(MAX(group_id), 0) AS maxGroup FROM users').get();
  let next = Number(row?.maxGroup || 0) + 1;
  while (next === 1000 || next === 1001) {
    next += 1;
  }
  return next;
}

export function getActiveAccountId(db) {
  const row = db.prepare("SELECT value FROM server_settings WHERE key = 'active_account_id'").get();
  if (row && row.value) {
    const id = Number(row.value);
    const exists = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
    if (exists) return id;
  }
  const first = db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get();
  return first ? Number(first.id) : null;
}

export function setActiveAccountId(db, userId) {
  if (userId === null || userId === undefined) {
    db.prepare("DELETE FROM server_settings WHERE key = 'active_account_id'").run();
    return null;
  }
  db.prepare(
    `INSERT INTO server_settings (key, value) VALUES ('active_account_id', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(String(userId));
  return Number(userId);
}

export function ensureUserStarterData(db, user) {
  if (!user) return null;
  let current = user;
  if (!current.main_character_id) {
    const info = db
      .prepare(
        `INSERT INTO characters (group_id, name, gender_id, race_id, character_style_id, universe_id, access, is_frever_star, uma_recipe, wardrobe_ids, files)
         VALUES (?, ?, ?, 1, 1, 1, 0, 0, ?, ?, '[]')`
      )
      .run(
        current.group_id,
        current.nickname || current.username,
        current.gender_id || 1,
        JSON.stringify({ raceId: 1, dna: [] }),
        JSON.stringify([1001, 1296, 2200])
      );
    db.prepare('UPDATE users SET main_character_id = ? WHERE id = ?').run(Number(info.lastInsertRowid), current.id);
    current = findUserById(db, current.id);
  }
  const crew = db.prepare("SELECT id, chat_id FROM crews WHERE name = 'Frever Local' LIMIT 1").get();
  if (crew) {
    const memberCount = db.prepare('SELECT COUNT(*) AS n FROM crew_members WHERE crew_id = ?').get(crew.id).n;
    db.prepare('INSERT OR IGNORE INTO crew_members (crew_id, group_id, role_id, status) VALUES (?, ?, ?, ?)').run(
      crew.id,
      current.group_id,
      memberCount === 0 ? 1 : 4,
      'member'
    );
    if (crew.chat_id) {
      db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, group_id) VALUES (?, ?)').run(crew.chat_id, current.group_id);
    }
  }
  return current;
}

export function createLocalAccount(
  db,
  {
    username,
    password = 'localpass',
    nickname = null,
    email = null,
    birthDate = null,
    genderId = 1,
    country = 'US',
    language = 'en',
    allowDataCollection = 0,
    analyticsEnabled = 0
  } = {}
) {
  const cleanName = String(username || '').trim() || `alt_${Date.now()}`;
  const cleanNick = String(nickname || cleanName).trim() || cleanName;
  const cleanEmail = email || `${cleanName}@localhost`;
  const groupId = nextAvailableGroupId(db);
  const { salt, hash } = hashPassword(password || 'localpass');

  const info = db
    .prepare(
      `INSERT INTO users (
         username, nickname, email, group_id, password_salt, password_hash,
         is_admin, is_employee, is_qa, is_moderator, is_artist, is_star_creator, is_premium,
         birth_date, gender_id, country, language, data_collection_enabled, analytics_enabled, invitation_code
       )
       VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, 1, 1, 1, 1, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      cleanName,
      cleanNick,
      cleanEmail,
      groupId,
      salt,
      hash,
      birthDate,
      Number.isFinite(Number(genderId)) ? Number(genderId) : 1,
      country || 'US',
      language || 'en',
      allowDataCollection ? 1 : 0,
      analyticsEnabled ? 1 : 0,
      `${cleanName}-invite`
    );

  const created = ensureUserStarterData(db, findUserById(db, Number(info.lastInsertRowid)));
  if (!db.prepare("SELECT value FROM server_settings WHERE key = 'active_account_id'").get()) {
    setActiveAccountId(db, created.id);
  }
  return created;
}

export function deleteAccountById(db, userId) {
  const user = findUserById(db, Number(userId));
  if (!user) return false;
  db.prepare('DELETE FROM characters WHERE group_id = ?').run(user.group_id);
  db.prepare('DELETE FROM crew_members WHERE group_id = ?').run(user.group_id);
  db.prepare('DELETE FROM chat_members WHERE group_id = ?').run(user.group_id);
  db.prepare('DELETE FROM followers WHERE follower_group_id = ? OR following_group_id = ?').run(user.group_id, user.group_id);
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  const currentActive = db.prepare("SELECT value FROM server_settings WHERE key = 'active_account_id'").get();
  if (currentActive && Number(currentActive.value) === Number(user.id)) {
    const fallback = db.prepare('SELECT id FROM users ORDER BY id LIMIT 1').get();
    setActiveAccountId(db, fallback ? Number(fallback.id) : null);
  }
  return true;
}

export function seedLocalContent(db) {
  const presetCharsExist = db.prepare('SELECT COUNT(*) AS n FROM characters WHERE group_id IN (1000, 1001)').get().n;
  const insertChar = db.prepare(`
    INSERT INTO characters (group_id, name, gender_id, race_id, character_style_id, universe_id, access, is_frever_star, uma_recipe, wardrobe_ids, files)
    VALUES (?, ?, ?, 1, 1, 1, 0, ?, ?, ?, ?)
  `);

  if (presetCharsExist === 0) {
    // Seed Star Creator & Public Style Preset characters with real FriendFactory wardrobe IDs
    const presetChars = [
      { groupId: 1001, name: 'Star Creator', genderId: 2, isStar: 1, wardrobes: [1001, 1296, 2200, 2900] },
      { groupId: 1000, name: 'Maya Studio Host', genderId: 1, isStar: 1, wardrobes: [1002, 1737, 2201, 2671, 2950] },
      { groupId: 1000, name: 'Frever Dancer', genderId: 1, isStar: 0, wardrobes: [1003, 1882, 2202, 2836, 3060] },
      { groupId: 1001, name: 'Street Style', genderId: 2, isStar: 1, wardrobes: [1004, 1297, 2203, 3565] }
    ];
    for (const preset of presetChars) {
      insertChar.run(
        preset.groupId,
        preset.name,
        preset.genderId,
        preset.isStar,
        JSON.stringify({ raceId: 1, dna: [] }),
        JSON.stringify(preset.wardrobes),
        JSON.stringify([])
      );
    }
  }

  const crewCount = db.prepare('SELECT COUNT(*) AS n FROM crews').get().n;
  if (crewCount === 0) {
    const chatInfo = db.prepare('INSERT INTO chats (title, type) VALUES (?, 1)').run('Frever Local Crew');
    db.prepare(
      'INSERT INTO crews (name, description, message_of_day, is_public, language_id, trophy_score, chat_id) VALUES (?, ?, ?, 1, 1, 500, ?)'
    ).run('Frever Local', 'Local private server community crew', 'Welcome to FreverS local server!', Number(chatInfo.lastInsertRowid));
  }

  const users = db.prepare('SELECT * FROM users ORDER BY id').all();
  for (const u of users) {
    ensureUserStarterData(db, u);
  }
}

/**
 * Seed optional configured accounts (FREVERS_USER1 / FREVERS_USER2).
 * By default zero accounts are seeded — users create unlimited admin accounts
 * and alts directly from the app or Dashboard.
 */
export function seedAccounts(db, { user1 = '', user2 = '', password1 = '', password2 = '' } = config.seed) {
  const existing = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const requested = [
    { username: String(user1 || '').trim(), password: password1 },
    { username: String(user2 || '').trim(), password: password2 }
  ].filter((entry) => entry.username.length > 0 && !['fffoxie', 'friend'].includes(entry.username.toLowerCase()));

  if (existing > 0 || requested.length === 0) {
    seedLocalContent(db);
    return { created: [], credentialsPath: null };
  }

  const generated = [];
  const accounts = requested.map((entry, idx) => {
    const pass = entry.password || generatedPassword();
    if (!entry.password) generated.push({ username: entry.username, password: pass });
    return {
      username: entry.username,
      nickname: entry.username,
      email: `${entry.username}@localhost`,
      groupId: idx + 1,
      password: pass,
      code: `${entry.username}-invite`
    };
  });

  const insert = db.prepare(`
    INSERT INTO users (
      username, nickname, email, group_id, password_salt, password_hash,
      is_admin, is_employee, is_qa, is_moderator, is_artist, is_star_creator, is_premium,
      invitation_code
    )
    VALUES (?, ?, ?, ?, ?, ?, 1, 1, 1, 1, 1, 1, 1, ?)
  `);
  db.exec('BEGIN');
  try {
    for (const account of accounts) {
      const { salt, hash } = hashPassword(account.password);
      insert.run(account.username, account.nickname, account.email, account.groupId, salt, hash, account.code);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  seedLocalContent(db);

  let credentialsPath = null;
  if (generated.length > 0) {
    credentialsPath = path.join(path.dirname(config.dbPath), 'generated-credentials.txt');
    fs.mkdirSync(path.dirname(credentialsPath), { recursive: true });
    fs.writeFileSync(
      credentialsPath,
      '# Generated once when the database was first created. Keep this file private.\n' +
        generated.map((entry) => `${entry.username}: ${entry.password}`).join('\n') +
        '\n',
      { mode: 0o600 }
    );
  }
  return { created: accounts.map((account) => account.username), credentialsPath };
}

export function findUserByUsername(db, username) {
  return db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username);
}

export function findUserByEmail(db, email) {
  return db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(email);
}

export function findUserById(db, id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

export function findUserByGroupId(db, groupId) {
  return db.prepare('SELECT * FROM users WHERE group_id = ?').get(groupId);
}

export function createRefreshToken(db, userId, ttlSeconds) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = Math.floor(Date.now() / 1000) + ttlSeconds;
  db.prepare('INSERT INTO refresh_tokens (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );
  return { token, expiresAt };
}

export function consumeRefreshToken(db, token) {
  const row = db.prepare('SELECT * FROM refresh_tokens WHERE token = ?').get(token);
  if (!row) return null;
  db.prepare('DELETE FROM refresh_tokens WHERE token = ?').run(token);
  if (row.expires_at < Math.floor(Date.now() / 1000)) return null;
  return findUserById(db, row.user_id);
}

export default {
  openDatabase,
  seedAccounts,
  seedLocalContent,
  ensureUserStarterData,
  createLocalAccount,
  deleteAccountById,
  getActiveAccountId,
  setActiveAccountId,
  nextAvailableGroupId,
  hashPassword,
  verifyPassword,
  findUserByUsername,
  findUserByEmail,
  findUserById,
  findUserByGroupId,
  createRefreshToken,
  consumeRefreshToken
};
