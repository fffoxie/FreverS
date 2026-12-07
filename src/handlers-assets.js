import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { authenticate } from './handlers-auth.js';
import { HttpError } from './http.js';
import { serveFileOnDisk } from './assets.js';
import {
  characterDto,
  characterInfoDto,
  outfitFullInfo,
  levelFullInfo,
  levelShortDto,
  requestBaseUrl,
  safeJsonParse
} from './models.js';
import {
  buildAssetBundleIndex,
  getWardrobes,
  getWardrobeCategories,
  getSetLocations,
  getBodyAnimations,
  getVfxes,
  getCameraFilters,
  getVoiceFilters,
  getSongs,
  paginate
} from './catalog.js';

// --- Characters ---

export function getMyCharacters(ctx) {
  const user = authenticate(ctx, true);
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE group_id = ? AND is_deleted = 0 ORDER BY id DESC')
    .all(user.group_id);
  return { body: rows.map(characterDto) };
}

export function getFriendsCharacters(ctx) {
  const user = authenticate(ctx, true);
  const rows = ctx.db
    .prepare(
      `SELECT c.* FROM characters c
       INNER JOIN followers f1 ON f1.following_group_id = c.group_id AND f1.follower_group_id = ?
       INNER JOIN followers f2 ON f2.follower_group_id = c.group_id AND f2.following_group_id = ?
       WHERE c.is_deleted = 0 ORDER BY c.id DESC`
    )
    .all(user.group_id, user.group_id);
  return { body: rows.map(characterDto) };
}

export function getPublicCharacters(ctx) {
  authenticate(ctx, false);
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE public_for_creation = 1 AND is_deleted = 0 ORDER BY id')
    .all();
  return { body: rows.map(characterDto) };
}

export function getStarCharacters(ctx) {
  authenticate(ctx, false);
  const rows = ctx.db
    .prepare('SELECT * FROM characters WHERE (is_frever_star = 1 OR group_id = 1001) AND is_deleted = 0 ORDER BY id')
    .all();
  return { body: rows.map(characterDto) };
}

export function getStyleCharacters(ctx) {
  return getPublicCharacters(ctx);
}

export function getCharacterById(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.id);
  const row = ctx.db.prepare('SELECT * FROM characters WHERE id = ? AND is_deleted = 0').get(id);
  if (!row) throw new HttpError(404, 'Character not found');
  return { body: characterInfoDto(row) };
}

export function getCharactersByIds(ctx) {
  authenticate(ctx, false);
  const ids = Array.isArray(ctx.body?.Ids || ctx.body?.ids || ctx.body)
    ? (ctx.body?.Ids || ctx.body?.ids || ctx.body).map(Number).filter(Number.isFinite)
    : [];
  if (ids.length === 0) return { body: [] };
  const rows = ctx.db
    .prepare(`SELECT * FROM characters WHERE id IN (${ids.map(() => '?').join(',')}) AND is_deleted = 0`)
    .all(...ids);
  return { body: rows.map(characterInfoDto) };
}

export function saveCharacter(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const id = Number(body.Id ?? body.id ?? 0);
  const name = String(body.Name ?? body.name ?? 'My Character').trim() || 'My Character';
  const genderId = Number(body.GenderId ?? body.genderId ?? 1);
  const styleId = Number(body.CharacterStyleId ?? body.characterStyleId ?? 1);
  const universeId = Number(body.UniverseId ?? body.universeId ?? 1);
  const umaRecipe = JSON.stringify(body.UmaRecipe ?? body.umaRecipe ?? { raceId: 1, dna: [] });
  const wardrobeIds = JSON.stringify(body.WardrobeIds ?? body.wardrobeIds ?? []);
  const files = JSON.stringify(body.Files ?? body.files ?? []);

  if (id > 0) {
    const existing = ctx.db
      .prepare('SELECT * FROM characters WHERE id = ? AND group_id = ? AND is_deleted = 0')
      .get(id, user.group_id);
    if (!existing) throw new HttpError(404, 'Character not found');
    ctx.db
      .prepare(
        `UPDATE characters SET name = ?, gender_id = ?, character_style_id = ?, universe_id = ?, uma_recipe = ?, wardrobe_ids = ?, files = ?
         WHERE id = ?`
      )
      .run(name, genderId, styleId, universeId, umaRecipe, wardrobeIds, files, id);
    return { body: characterInfoDto(ctx.db.prepare('SELECT * FROM characters WHERE id = ?').get(id)) };
  }

  const info = ctx.db
    .prepare(
      `INSERT INTO characters (group_id, name, gender_id, character_style_id, universe_id, uma_recipe, wardrobe_ids, files)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(user.group_id, name, genderId, styleId, universeId, umaRecipe, wardrobeIds, files);
  const newId = Number(info.lastInsertRowid);
  if (!user.main_character_id) {
    ctx.db.prepare('UPDATE users SET main_character_id = ? WHERE id = ?').run(newId, user.id);
  }
  return { body: characterInfoDto(ctx.db.prepare('SELECT * FROM characters WHERE id = ?').get(newId)) };
}

export function updateCharacterFiles(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const id = Number(body.Id ?? body.id ?? 0);
  const existing = ctx.db
    .prepare('SELECT * FROM characters WHERE id = ? AND group_id = ? AND is_deleted = 0')
    .get(id, user.group_id);
  if (!existing) throw new HttpError(404, 'Character not found');
  const files = JSON.stringify(body.Files ?? body.files ?? safeJsonParse(existing.files, []));
  ctx.db.prepare('UPDATE characters SET files = ? WHERE id = ?').run(files, id);
  return { status: 204 };
}

export function renameCharacter(ctx) {
  const user = authenticate(ctx, true);
  const id = Number(ctx.params.id);
  const existing = ctx.db
    .prepare('SELECT * FROM characters WHERE id = ? AND group_id = ? AND is_deleted = 0')
    .get(id, user.group_id);
  if (!existing) throw new HttpError(404, 'Character not found');
  const name = decodeURIComponent(ctx.params.name || '').trim() || existing.name;
  ctx.db.prepare('UPDATE characters SET name = ? WHERE id = ?').run(name, id);
  return { status: 204 };
}

export function deleteCharacter(ctx) {
  const user = authenticate(ctx, true);
  const id = Number(ctx.params.id);
  ctx.db.prepare('UPDATE characters SET is_deleted = 1 WHERE id = ? AND group_id = ?').run(id, user.group_id);
  return { status: 204 };
}

// --- Outfits ---

export function getOutfitList(ctx) {
  const user = authenticate(ctx, true);
  const rows = ctx.db
    .prepare('SELECT * FROM outfits WHERE group_id = ? AND is_deleted = 0 ORDER BY id DESC')
    .all(user.group_id);
  return { body: rows.map(outfitFullInfo) };
}

export function getOutfitById(ctx) {
  const user = authenticate(ctx, true);
  const row = ctx.db
    .prepare('SELECT * FROM outfits WHERE id = ? AND group_id = ? AND is_deleted = 0')
    .get(Number(ctx.params.id), user.group_id);
  if (!row) throw new HttpError(404, 'Outfit not found');
  return { body: outfitFullInfo(row) };
}

function saveSingleOutfit(db, user, input) {
  const id = Number(input.Id ?? input.id ?? 0);
  const name = String(input.Name ?? input.name ?? 'Outfit').trim() || 'Outfit';
  const saveMethod = Number(input.SaveMethod ?? input.saveMethod ?? 0);
  const genderWardrobes = JSON.stringify(input.GenderWardrobes ?? input.genderWardrobes ?? {});
  const wardrobeIds = JSON.stringify(input.WardrobeIds ?? input.wardrobeIds ?? []);
  const umaColors = JSON.stringify(input.UmaSharedColors ?? input.umaSharedColors ?? []);
  const files = JSON.stringify(input.Files ?? input.files ?? []);

  if (id > 0) {
    const existing = db
      .prepare('SELECT * FROM outfits WHERE id = ? AND group_id = ? AND is_deleted = 0')
      .get(id, user.group_id);
    if (existing) {
      db.prepare(
        `UPDATE outfits SET name = ?, save_method = ?, gender_wardrobes = ?, wardrobe_ids = ?, uma_shared_colors = ?, files = ?
         WHERE id = ?`
      ).run(name, saveMethod, genderWardrobes, wardrobeIds, umaColors, files, id);
      return outfitFullInfo(db.prepare('SELECT * FROM outfits WHERE id = ?').get(id));
    }
  }
  const info = db
    .prepare(
      `INSERT INTO outfits (group_id, name, save_method, gender_wardrobes, wardrobe_ids, uma_shared_colors, files)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(user.group_id, name, saveMethod, genderWardrobes, wardrobeIds, umaColors, files);
  return outfitFullInfo(db.prepare('SELECT * FROM outfits WHERE id = ?').get(Number(info.lastInsertRowid)));
}

export function saveOutfit(ctx) {
  const user = authenticate(ctx, true);
  return { body: saveSingleOutfit(ctx.db, user, ctx.body || {}) };
}

export function saveOutfits(ctx) {
  const user = authenticate(ctx, true);
  const list = Array.isArray(ctx.body) ? ctx.body : [];
  return { body: list.map((item) => saveSingleOutfit(ctx.db, user, item)) };
}

export function updateOutfitSaveMethod(ctx) {
  const user = authenticate(ctx, true);
  const id = Number(ctx.params.id);
  const method = Number(ctx.params.saveMethod || 0);
  ctx.db.prepare('UPDATE outfits SET save_method = ? WHERE id = ? AND group_id = ?').run(method, id, user.group_id);
  return { status: 204 };
}

export function deleteOutfit(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE outfits SET is_deleted = 1 WHERE id = ? AND group_id = ?').run(Number(ctx.params.id), user.group_id);
  return { status: 204 };
}

// --- Levels ---

export function getLevelDrafts(ctx) {
  const user = authenticate(ctx, true);
  const skip = ctx.url.searchParams.get('skip') || 0;
  const take = ctx.url.searchParams.get('take') || 30;
  const rows = ctx.db
    .prepare('SELECT * FROM levels WHERE group_id = ? AND is_deleted = 0 ORDER BY id DESC')
    .all(user.group_id);
  return { body: paginate(rows, skip, take).map(levelShortDto) };
}

export function getLevelShortInfo(ctx) {
  authenticate(ctx, false);
  const row = ctx.db.prepare('SELECT * FROM levels WHERE id = ? AND is_deleted = 0').get(Number(ctx.params.id));
  if (!row) throw new HttpError(404, 'Level not found');
  return { body: levelShortDto(row) };
}

export function getLevelFullInfo(ctx) {
  authenticate(ctx, false);
  const row = ctx.db.prepare('SELECT * FROM levels WHERE id = ? AND is_deleted = 0').get(Number(ctx.params.id));
  if (!row) {
    return {
      body: {
        Id: Number(ctx.params.id) || 1,
        RemixedFromLevelId: null,
        SchoolTaskId: null,
        Description: 'Starter Level',
        ContainsCopyrightedContent: false,
        Event: [],
        LevelTypeId: 1
      }
    };
  }
  return { body: levelFullInfo(row) };
}

export function saveLevel(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const id = Number(body.Id ?? body.id ?? 0);
  const remixedFrom = body.RemixedFromLevelId ?? body.remixedFromLevelId ?? (ctx.params?.originalLevelId ? Number(ctx.params.originalLevelId) : null);
  const schoolTaskId = body.SchoolTaskId ?? body.schoolTaskId ?? null;
  const levelTypeId = Number(body.LevelTypeId ?? body.levelTypeId ?? 1);
  const description = String(body.Description ?? body.description ?? '');
  const copyrighted = body.ContainsCopyrightedContent ? 1 : 0;
  const events = JSON.stringify(body.Event ?? body.event ?? []);

  if (id > 0) {
    const existing = ctx.db.prepare('SELECT * FROM levels WHERE id = ? AND group_id = ?').get(id, user.group_id);
    if (existing) {
      ctx.db
        .prepare(
          `UPDATE levels SET remixed_from_level_id = ?, school_task_id = ?, level_type_id = ?, description = ?, contains_copyrighted_content = ?, events = ?
           WHERE id = ?`
        )
        .run(remixedFrom, schoolTaskId, levelTypeId, description, copyrighted, events, id);
      return { body: levelFullInfo(ctx.db.prepare('SELECT * FROM levels WHERE id = ?').get(id)) };
    }
  }

  const info = ctx.db
    .prepare(
      `INSERT INTO levels (group_id, remixed_from_level_id, school_task_id, level_type_id, description, contains_copyrighted_content, events)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(user.group_id, remixedFrom, schoolTaskId, levelTypeId, description, copyrighted, events);
  return { body: levelFullInfo(ctx.db.prepare('SELECT * FROM levels WHERE id = ?').get(Number(info.lastInsertRowid))) };
}

export function updateLevelDescription(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const id = Number(body.Id ?? body.LevelId ?? body.id ?? 0);
  const desc = String(body.Description ?? body.description ?? '');
  ctx.db.prepare('UPDATE levels SET description = ? WHERE id = ? AND group_id = ?').run(desc, id, user.group_id);
  return { status: 204 };
}

export function updateLevelEvents(ctx) {
  authenticate(ctx, true);
  return { status: 204 };
}

export function markLevelDeleted(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE levels SET is_deleted = 1 WHERE id = ? AND group_id = ?').run(Number(ctx.params.id), user.group_id);
  return { status: 204 };
}

export function restoreLevelDeleted(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE levels SET is_deleted = 0 WHERE id = ? AND group_id = ?').run(Number(ctx.params.id), user.group_id);
  return { status: 204 };
}

// --- Assets ---

export function getWardrobeById(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.id);
  const item = getWardrobes().find((w) => w.Id === id);
  if (!item) throw new HttpError(404, 'Wardrobe not found');
  return { body: item };
}

export function getWardrobeList(ctx) {
  authenticate(ctx, false);
  const body = ctx.body || {};
  const skip = body.Skip ?? body.skip ?? 0;
  const take = body.Take ?? body.take ?? 50;
  const catId = body.WardrobeCategoryId ?? body.wardrobeCategoryId ?? null;
  const subCatId = body.WardrobeSubCategoryId ?? body.wardrobeSubCategoryId ?? null;
  const genderId = body.GenderId ?? body.genderId ?? null;
  const filter = String(body.Name ?? body.Filter ?? body.filter ?? '').trim().toLowerCase();

  let items = getWardrobes();
  if (catId) items = items.filter((w) => Number(w.WardrobeCategoryId) === Number(catId));
  if (subCatId) items = items.filter((w) => Array.isArray(w.WardrobeSubCategoryIds) && w.WardrobeSubCategoryIds.includes(Number(subCatId)));
  if (genderId) items = items.filter((w) => Number(w.GenderId) === Number(genderId) || (w.CompatibleGenderIds || []).includes(Number(genderId)));
  if (filter) items = items.filter((w) => w.Name.toLowerCase().includes(filter));
  return { body: paginate(items, skip, take) };
}

export function getWardrobesByNames(ctx) {
  authenticate(ctx, false);
  const names = Array.isArray(ctx.body?.WardrobeNames || ctx.body?.Names) ? ctx.body.WardrobeNames || ctx.body.Names : [];
  if (names.length === 0) return { body: paginate(getWardrobes(), 0, 50) };
  return { body: getWardrobes().filter((w) => names.includes(w.Name)) };
}

export function getWardrobesByIds(ctx) {
  authenticate(ctx, false);
  const raw = Array.isArray(ctx.body) ? ctx.body : ctx.body?.Ids || ctx.body?.ids || [];
  const ids = new Set(raw.map(Number).filter(Number.isFinite));
  if (ids.size === 0) return { body: [] };
  return { body: getWardrobes().filter((w) => ids.has(Number(w.Id))) };
}

export function getWardrobeCategoriesByGender(ctx) {
  authenticate(ctx, false);
  return { body: getWardrobeCategories() };
}

export function getSetLocationById(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.id);
  const item = getSetLocations(ctx.assetRoot).find((s) => s.Id === id);
  if (!item) throw new HttpError(404, 'SetLocation not found');
  return { body: item };
}

export function getSetLocationList(ctx) {
  authenticate(ctx, false);
  const skip = ctx.body?.Skip ?? ctx.url.searchParams.get('skip') ?? 0;
  const take = ctx.body?.Take ?? ctx.url.searchParams.get('take') ?? 50;
  return { body: paginate(getSetLocations(ctx.assetRoot), skip, take) };
}

export function getSetLocationBackgrounds(ctx) {
  authenticate(ctx, false);
  return { body: { Backgrounds: [], Settings: [] } };
}

export function getBodyAnimationList(ctx) {
  authenticate(ctx, false);
  const body = ctx.body || {};
  const skip = body.Skip ?? body.skip ?? 0;
  const take = body.Take ?? body.take ?? 50;
  const catId = body.BodyAnimationCategoryId ?? body.bodyAnimationCategoryId ?? null;
  const filter = String(body.Name ?? body.Filter ?? body.filter ?? '').trim().toLowerCase();
  let items = getBodyAnimations(ctx.assetRoot);
  if (catId) items = items.filter((a) => Number(a.BodyAnimationCategoryId) === Number(catId));
  if (filter) items = items.filter((a) => a.Name.toLowerCase().includes(filter));
  return { body: paginate(items, skip, take) };
}

export function getBodyAnimationByIds(ctx) {
  authenticate(ctx, false);
  const ids = Array.isArray(ctx.body) ? ctx.body.map(Number) : [];
  return { body: getBodyAnimations(ctx.assetRoot).filter((a) => ids.includes(a.Id)) };
}

export function getBodyAnimationById(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.id);
  const item = getBodyAnimations(ctx.assetRoot).find((a) => a.Id === id);
  if (!item) throw new HttpError(404, 'BodyAnimation not found');
  return { body: item };
}

export function getVfxList(ctx) {
  authenticate(ctx, false);
  return { body: getVfxes() };
}

export function getCameraFilterList(ctx) {
  authenticate(ctx, false);
  return { body: getCameraFilters() };
}

export function getVoiceFilterList(ctx) {
  authenticate(ctx, false);
  return { body: getVoiceFilters() };
}

export function getVoiceFilterById(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.id);
  return { body: getVoiceFilters().find((v) => v.Id === id) || getVoiceFilters()[0] };
}

export function getSongList(ctx) {
  authenticate(ctx, false);
  return { body: getSongs() };
}

export function getSongById(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.id);
  return { body: getSongs().find((s) => s.Id === id) || getSongs()[0] };
}

export function getUserSounds(ctx) {
  const user = authenticate(ctx, true);
  const rows = ctx.db.prepare('SELECT * FROM user_sounds WHERE group_id = ? ORDER BY id DESC').all(user.group_id);
  return {
    body: rows.map((r) => ({
      Id: Number(r.id),
      Name: r.name,
      Duration: Number(r.duration),
      Size: Number(r.size),
      GroupId: Number(r.group_id),
      Files: safeJsonParse(r.files, []),
      CreatedTime: r.created_at ? `${r.created_at.replace(' ', 'T')}Z` : new Date().toISOString()
    }))
  };
}

export function getUserSoundById(ctx) {
  authenticate(ctx, false);
  const row = ctx.db.prepare('SELECT * FROM user_sounds WHERE id = ?').get(Number(ctx.params.id));
  if (!row) throw new HttpError(404, 'UserSound not found');
  return {
    body: {
      Id: Number(row.id),
      Name: row.name,
      Duration: Number(row.duration),
      Size: Number(row.size),
      GroupId: Number(row.group_id),
      Files: safeJsonParse(row.files, [])
    }
  };
}

export function saveUserSound(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const name = String(body.Name ?? body.name ?? 'Local Sound');
  const duration = Number(body.Duration ?? body.duration ?? 5000);
  const size = Number(body.Size ?? body.size ?? 0);
  const files = JSON.stringify(body.Files ?? body.files ?? []);
  const info = ctx.db
    .prepare('INSERT INTO user_sounds (group_id, name, duration, size, files) VALUES (?, ?, ?, ?, ?)')
    .run(user.group_id, name, duration, size, files);
  return {
    body: {
      Id: Number(info.lastInsertRowid),
      Name: name,
      Duration: duration,
      Size: size,
      GroupId: Number(user.group_id),
      Files: safeJsonParse(files, [])
    }
  };
}

export function patchUserSound(ctx) {
  const user = authenticate(ctx, true);
  const id = Number(ctx.params.userSoundId);
  const name = ctx.body?.Name ?? ctx.body?.name;
  if (name) {
    ctx.db.prepare('UPDATE user_sounds SET name = ? WHERE id = ? AND group_id = ?').run(String(name), id, user.group_id);
  }
  return getUserSoundById({ ...ctx, params: { id } });
}

export function getSoundsCombo(ctx) {
  authenticate(ctx, false);
  return { body: { Songs: getSongs(), ExternalSongs: [], UserSounds: [] } };
}

export function getFavoriteSounds(ctx) {
  const user = authenticate(ctx, true);
  const rows = ctx.db.prepare('SELECT * FROM favorite_sounds WHERE group_id = ?').all(user.group_id);
  return {
    body: rows.map((r) => ({ Id: Number(r.sound_id), Type: Number(r.sound_type), SongName: `Sound ${r.sound_id}` }))
  };
}

export function addFavoriteSound(ctx) {
  const user = authenticate(ctx, true);
  ctx.db
    .prepare('INSERT OR IGNORE INTO favorite_sounds (group_id, sound_id, sound_type) VALUES (?, ?, ?)')
    .run(user.group_id, Number(ctx.params.id), Number(ctx.params.type || 0));
  return { status: 204 };
}

export function removeFavoriteSound(ctx) {
  const user = authenticate(ctx, true);
  ctx.db
    .prepare('DELETE FROM favorite_sounds WHERE group_id = ? AND sound_id = ? AND sound_type = ?')
    .run(user.group_id, Number(ctx.params.id), Number(ctx.params.type || 0));
  return { status: 204 };
}

export function getRandomScene(ctx) {
  authenticate(ctx, false);
  const setLocation = getSetLocations(ctx.assetRoot)[0];
  return {
    body: {
      SetLocation: setLocation,
      BodyAnimation: getBodyAnimations(ctx.assetRoot)[0],
      CharacterCount: Number(ctx.url.searchParams.get('characterNumber') || 1)
    }
  };
}

// --- Local File Storage (replaces AWS S3 Pre-Signed URLs) ---

export function getStorageFileByKey(ctx) {
  authenticate(ctx, false);
  const key = String(ctx.body?.Key || ctx.body?.key || 'local');
  const row = ctx.db.prepare('SELECT * FROM storage_files WHERE key = ?').get(key);
  const base = requestBaseUrl(ctx.req);
  return {
    body: {
      Key: key,
      Url: `${base}/storage/${encodeURIComponent(key)}`,
      Size: row ? Number(row.size) : 0
    }
  };
}

export function initFileUpload(ctx) {
  const user = authenticate(ctx, true);
  const uploadId = randomUUID();
  const base = requestBaseUrl(ctx.req);
  return {
    body: {
      UploadId: uploadId,
      UploadUrl: `${base}/storage/upload/${uploadId}`,
      Key: uploadId,
      FileUrl: `${base}/storage/${uploadId}`,
      GroupId: Number(user.group_id)
    }
  };
}

export function handleStorageUpload(ctx) {
  const user = authenticate(ctx, false);
  const rawKey = decodeURIComponent(ctx.params.key || randomUUID()).replace(/[^A-Za-z0-9._-]/g, '_');
  const storageRoot = ctx.storageRoot || path.join(path.dirname(ctx.assetRoot || '.'), 'storage');
  fs.mkdirSync(storageRoot, { recursive: true });
  const target = path.join(storageRoot, rawKey);
  const data = ctx.raw || Buffer.alloc(0);
  fs.writeFileSync(target, data);
  ctx.db
    .prepare(
      `INSERT OR REPLACE INTO storage_files (key, upload_id, group_id, size, content_type)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(rawKey, rawKey, user ? user.group_id : null, data.length, ctx.req.headers['content-type'] || 'application/octet-stream');
  return { status: 200, body: { ok: true, key: rawKey, size: data.length } };
}

export function handleStorageDownload(ctx) {
  const rawKey = decodeURIComponent(ctx.params.key || '').replace(/[^A-Za-z0-9._-]/g, '_');
  const storageRoot = ctx.storageRoot || path.join(path.dirname(ctx.assetRoot || '.'), 'storage');
  const target = path.join(storageRoot, rawKey);
  if (!rawKey || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    throw new HttpError(404, 'Stored file not found');
  }
  const row = ctx.db.prepare('SELECT content_type FROM storage_files WHERE key = ?').get(rawKey);
  const served = serveFileOnDisk(ctx.req, ctx.res, target, {
    contentType: row?.content_type || 'application/octet-stream',
    cacheControl: 'public, max-age=300'
  });
  if (!served) throw new HttpError(404, 'Stored file not found');
  return { streamed: true, ...served };
}

// --- AssetServer Compatibility Routes (FileController, CdnController, ConfigsController) ---

export function getAssetBundleIndex(ctx) {
  authenticate(ctx, false);
  const platform = String(ctx.params?.platform || ctx.url.searchParams.get('platform') || 'Android').trim() || 'Android';
  return {
    body: buildAssetBundleIndex(ctx.assetRoot, {
      db: ctx.db,
      platform,
      req: ctx.req
    })
  };
}

export function getPreUploadingUrl(ctx) {
  authenticate(ctx, true);
  const uploadId = randomUUID();
  const base = requestBaseUrl(ctx.req);
  return {
    body: {
      UploadId: uploadId,
      UploadUrl: `${base}/storage/upload/${uploadId}`,
      Key: uploadId
    }
  };
}

export function getPreConversionUrl(ctx) {
  authenticate(ctx, true);
  const uploadId = randomUUID();
  const ext = ctx.params?.fileExtension || 'mp4';
  const base = requestBaseUrl(ctx.req);
  return {
    body: {
      UploadId: uploadId,
      UploadUrl: `${base}/storage/upload/${uploadId}`,
      ConversionUrl: `${base}/transcoding/api/Convert?uploadId=${uploadId}&ext=${encodeURIComponent(ext)}`,
      FileExtension: ext
    }
  };
}

export function saveAssetUploadedFile(ctx) {
  const user = authenticate(ctx, true);
  const assetType = String(ctx.params?.assetType || 'Asset');
  const assetId = Number(ctx.params?.id || 0);
  const isThumb = /\/Thumbnail\//i.test(ctx.path);
  const fileKind = isThumb ? 'Thumbnail' : 'MainFile';
  const platform = isThumb ? '' : String(ctx.params?.platform || 'Android');
  const resolution = isThumb ? String(ctx.params?.resolution || '512x512') : '';
  const uploadId = decodeURIComponent(String(ctx.params?.uploadId || '')).replace(/[^A-Za-z0-9._-]/g, '_');

  const storageRoot = ctx.storageRoot || path.join(path.dirname(ctx.assetRoot || '.'), 'storage');
  let size = 0;
  let contentType = 'application/octet-stream';
  let sha256 = '';
  let md5 = '';
  if (uploadId) {
    const storedRow = ctx.db.prepare('SELECT * FROM storage_files WHERE key = ? OR upload_id = ?').get(uploadId, uploadId);
    const filePath = path.join(storageRoot, storedRow?.key || uploadId);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const buf = fs.readFileSync(filePath);
      size = buf.length;
      contentType = storedRow?.content_type || contentType;
      sha256 = createHash('sha256').update(buf).digest('hex');
      md5 = createHash('md5').update(buf).digest('hex');
    } else if (storedRow) {
      size = Number(storedRow.size || 0);
      contentType = storedRow.content_type || contentType;
    }
  }

  ctx.db
    .prepare(
      `INSERT INTO asset_files (asset_type, asset_id, file_kind, platform, resolution, version, upload_id, storage_key, size, content_type, sha256, md5)
       VALUES (?, ?, ?, ?, ?, '1', ?, ?, ?, ?, ?, ?)
       ON CONFLICT(asset_type, asset_id, file_kind, platform, resolution)
       DO UPDATE SET upload_id = excluded.upload_id, storage_key = excluded.storage_key, size = excluded.size, content_type = excluded.content_type, sha256 = excluded.sha256, md5 = excluded.md5`
    )
    .run(assetType, assetId, fileKind, platform, resolution, uploadId, uploadId, size, contentType, sha256, md5);

  const base = requestBaseUrl(ctx.req);
  const url = isThumb
    ? `${base}/api/File/${encodeURIComponent(assetType)}/${assetId}/Thumbnail/${encodeURIComponent(resolution)}/1`
    : `${base}/api/File/${encodeURIComponent(assetType)}/${assetId}/MainFile/${encodeURIComponent(platform)}/1`;

  return {
    body: {
      Ok: true,
      AssetType: assetType,
      AssetId: assetId,
      FileKind: fileKind,
      Platform: platform || null,
      Resolution: resolution || null,
      Version: '1',
      UploadId: uploadId,
      Url: url,
      Size: size,
      Hash: sha256,
      Md5: md5,
      GroupId: Number(user.group_id)
    }
  };
}

function safeResolveUnder(rootDir, relativePath) {
  if (!rootDir || !relativePath) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(String(relativePath));
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const resolvedRoot = path.resolve(rootDir);
  const target = path.resolve(resolvedRoot, `.${decoded.startsWith('/') ? decoded : `/${decoded}`}`);
  const rootPrefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  if (target !== resolvedRoot && !target.startsWith(rootPrefix)) return null;
  return fs.existsSync(target) && fs.statSync(target).isFile() ? target : null;
}

export function getAssetFile(ctx) {
  authenticate(ctx, false);
  const assetType = String(ctx.params?.assetType || 'Asset');
  const assetId = Number(ctx.params?.id || 0);
  const isThumb = /\/Thumbnail\//i.test(ctx.path);
  const fileKind = isThumb ? 'Thumbnail' : 'MainFile';
  const platform = isThumb ? '' : String(ctx.params?.platform || 'Android');
  const resolution = isThumb ? String(ctx.params?.resolution || '512x512') : '';
  const storageRoot = ctx.storageRoot || path.join(path.dirname(ctx.assetRoot || '.'), 'storage');

  const row = ctx.db
    .prepare(
      `SELECT * FROM asset_files
       WHERE LOWER(asset_type) = LOWER(?) AND asset_id = ? AND file_kind = ?
         AND (? = '' OR LOWER(platform) = LOWER(?))
         AND (? = '' OR resolution = ?)
       ORDER BY id DESC LIMIT 1`
    )
    .get(assetType, assetId, fileKind, platform, platform, resolution, resolution);

  if (row && row.storage_key) {
    const storedTarget = path.join(storageRoot, row.storage_key);
    const served = serveFileOnDisk(ctx.req, ctx.res, storedTarget, {
      contentType: row.content_type || 'application/octet-stream'
    });
    if (served) return { streamed: true, ...served };
  }

  // Fallback: check bundles/<platform>/<name_or_id> or thumbs/<name_or_id>
  if (ctx.assetRoot) {
    const candidates = isThumb
      ? [`thumbs/${assetType}_${assetId}.png`, `thumbs/${assetId}.png`, `thumbs/${assetType}_${assetId}.jpg`]
      : [`bundles/${platform}/${assetType}_${assetId}`, `bundles/${platform}/${assetId}`, `bundles/${assetId}`];
    for (const rel of candidates) {
      const target = safeResolveUnder(ctx.assetRoot, rel);
      if (target) {
        const served = serveFileOnDisk(ctx.req, ctx.res, target);
        if (served) return { streamed: true, ...served };
      }
    }
  }

  throw new HttpError(404, 'Asset file not found');
}

export function getCdnAsset(ctx) {
  authenticate(ctx, false);
  const rel = String(ctx.params?.wildcard || ctx.params?.key || '');
  if (!rel) throw new HttpError(404, 'CDN asset not found');
  const storageRoot = ctx.storageRoot || path.join(path.dirname(ctx.assetRoot || '.'), 'storage');
  const roots = [
    path.join(ctx.assetRoot || '.', 'bundles'),
    ctx.assetRoot,
    storageRoot,
    ctx.mediaRoot
  ];
  for (const r of roots) {
    const target = safeResolveUnder(r, rel);
    if (target) {
      const served = serveFileOnDisk(ctx.req, ctx.res, target);
      if (served) return { streamed: true, ...served };
    }
  }
  throw new HttpError(404, 'CDN asset not found');
}

export function getAssetServerConfigs(ctx) {
  authenticate(ctx, false);
  return {
    body: {
      Ok: true,
      SupportedPlatforms: ['Android', 'iOS'],
      MaxFileSizeBytes: 100 * 1024 * 1024
    }
  };
}

