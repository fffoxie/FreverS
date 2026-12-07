import { randomUUID } from 'node:crypto';
import { authenticate } from './handlers-auth.js';
import { HttpError } from './http.js';
import { videoInfoDto, crewDto, groupShortInfo, requestBaseUrl, safeJsonParse } from './models.js';
import { getTemplates, getSongs, paginate } from './catalog.js';

// --- Videos & Feeds ---

function queryVideos(ctx, whereClause = 'is_deleted = 0 AND access = 0', params = []) {
  const viewer = authenticate(ctx, false);
  const viewerGroupId = viewer ? Number(viewer.group_id) : null;
  const skip = ctx.url.searchParams.get('skip') || 0;
  const take = ctx.url.searchParams.get('take') || ctx.url.searchParams.get('takeNext') || 20;
  const rows = ctx.db.prepare(`SELECT * FROM videos WHERE ${whereClause} ORDER BY id DESC`).all(...params);
  return { body: paginate(rows, skip, take).map((row) => videoInfoDto(row, { db: ctx.db, viewerGroupId, req: ctx.req })) };
}

export function getTrendingVideos(ctx) {
  return queryVideos(ctx, 'is_deleted = 0 AND access = 0');
}

export function getFypVideos(ctx) {
  return queryVideos(ctx, 'is_deleted = 0 AND access = 0');
}

export function getFeaturedVideos(ctx) {
  return queryVideos(ctx, 'is_deleted = 0 AND access = 0');
}

export function getMyVideos(ctx) {
  const user = authenticate(ctx, true);
  return queryVideos(ctx, 'is_deleted = 0 AND group_id = ?', [user.group_id]);
}

export function getMyFriendsVideos(ctx) {
  const user = authenticate(ctx, true);
  const viewerGroupId = Number(user.group_id);
  const rows = ctx.db
    .prepare(
      `SELECT v.* FROM videos v
       INNER JOIN followers f1 ON f1.following_group_id = v.group_id AND f1.follower_group_id = ?
       INNER JOIN followers f2 ON f2.follower_group_id = v.group_id AND f2.following_group_id = ?
       WHERE v.is_deleted = 0
       ORDER BY v.id DESC`
    )
    .all(user.group_id, user.group_id);
  return { body: rows.map((row) => videoInfoDto(row, { db: ctx.db, viewerGroupId, req: ctx.req })) };
}

export function getMyFollowingVideos(ctx) {
  const user = authenticate(ctx, true);
  const viewerGroupId = Number(user.group_id);
  const rows = ctx.db
    .prepare(
      `SELECT v.* FROM videos v
       INNER JOIN followers f ON f.following_group_id = v.group_id AND f.follower_group_id = ?
       WHERE v.is_deleted = 0 AND v.access = 0
       ORDER BY v.id DESC`
    )
    .all(user.group_id);
  return { body: rows.map((row) => videoInfoDto(row, { db: ctx.db, viewerGroupId, req: ctx.req })) };
}

export function getGroupVideos(ctx) {
  const groupId = Number(ctx.params.groupId);
  return queryVideos(ctx, 'is_deleted = 0 AND group_id = ?', [groupId]);
}

export function getGroupTaskVideos(ctx) {
  const groupId = Number(ctx.params.groupId);
  return queryVideos(ctx, 'is_deleted = 0 AND group_id = ? AND task_id > 0', [groupId]);
}

export function getTaskVideos(ctx) {
  const taskId = Number(ctx.params.taskId);
  return queryVideos(ctx, 'is_deleted = 0 AND task_id = ?', [taskId]);
}

export function getTemplateVideos(ctx) {
  return queryVideos(ctx, 'is_deleted = 0 AND access = 0');
}

export function getSoundVideos(ctx) {
  return queryVideos(ctx, 'is_deleted = 0 AND access = 0');
}

export function getHashtagVideos(ctx) {
  return queryVideos(ctx, 'is_deleted = 0 AND access = 0');
}

export function getTaggedVideos(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function getVideoRemixes(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function getVideoInfo(ctx) {
  const viewer = authenticate(ctx, false);
  const row = ctx.db.prepare('SELECT * FROM videos WHERE id = ? AND is_deleted = 0').get(Number(ctx.params.videoId));
  if (!row) throw new HttpError(404, 'Video not found');
  return { body: videoInfoDto(row, { db: ctx.db, viewerGroupId: viewer ? Number(viewer.group_id) : null, req: ctx.req }) };
}

export function getVideoPlayerUrl(ctx) {
  authenticate(ctx, false);
  const b = requestBaseUrl(ctx.req);
  const row = ctx.db.prepare('SELECT * FROM videos WHERE id = ? AND is_deleted = 0').get(Number(ctx.params.videoId));
  if (!row) throw new HttpError(404, 'Video not found');
  const fileUrl = row.file_url || `${b}/media/video_${row.id}.mp4`;
  return {
    status: 200,
    rawBody: Buffer.from(fileUrl, 'utf8'),
    contentType: 'text/plain; charset=utf-8'
  };
}

export function getVideoViewInfo(ctx) {
  authenticate(ctx, false);
  const b = requestBaseUrl(ctx.req);
  const row = ctx.db.prepare('SELECT * FROM videos WHERE id = ? AND is_deleted = 0').get(Number(ctx.params.videoId));
  if (!row) throw new HttpError(404, 'Video not found');
  const fileUrl = row.file_url || `${b}/media/video_${row.id}.mp4`;
  const thumbUrl = row.thumbnail_url || `${b}/media/thumb_${row.id}.jpg`;
  return {
    body: {
      Id: Number(row.id),
      GroupId: Number(row.group_id),
      LevelId: row.level_id ? Number(row.level_id) : null,
      RedirectUrl: `${b}/video/${row.id}/view`,
      SharingUrl: `${b}/video/watch/v-${row.id}`,
      PlayerUrl: fileUrl,
      ThumbnailUrl: thumbUrl,
      SingleFileVideoUrl: fileUrl,
      SignedCookies: {}
    }
  };
}

export function getVideoSharingInfo(ctx) {
  authenticate(ctx, false);
  const b = requestBaseUrl(ctx.req);
  const row = ctx.db.prepare('SELECT * FROM videos WHERE id = ? AND is_deleted = 0').get(Number(ctx.params.videoId));
  if (!row) throw new HttpError(404, 'Video not found');
  const fileUrl = row.file_url || `${b}/media/video_${row.id}.mp4`;
  const thumbUrl = row.thumbnail_url || `${b}/media/thumb_${row.id}.jpg`;
  return {
    body: {
      VideoId: Number(row.id),
      SharingUrl: `${b}/video/watch/v-${row.id}`,
      SharedPlayerUrl: `${b}/video/${row.id}/player-url`,
      PlayerUrl: fileUrl,
      ThumbnailUrl: thumbUrl,
      ViewsCount: Number(row.views_count || 0),
      SharesCount: Number(row.shares_count || 0)
    }
  };
}

export function addVideoShare(ctx) {
  authenticate(ctx, false);
  const rawGuid = String(ctx.params.videoShortGuid || '');
  const numericId = Number(rawGuid.replace(/^v-/i, ''));
  if (Number.isFinite(numericId) && numericId > 0) {
    ctx.db.prepare('UPDATE videos SET shares_count = shares_count + 1 WHERE id = ?').run(numericId);
  }
  return { status: 204 };
}

export function videoViewPage(ctx) {
  const rawGuid = String(ctx.params?.videoShortGuid || ctx.params?.videoId || '');
  const numericId = Number(rawGuid.replace(/^v-/i, ''));
  const row = Number.isFinite(numericId) && numericId > 0
    ? ctx.db.prepare('SELECT * FROM videos WHERE id = ? AND is_deleted = 0').get(numericId)
    : null;
  const videoSrc = row?.file_url || '';
  const desc = row?.description || 'FreverS Local Video Player';
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>FreverS Video</title></head><body style="font-family:sans-serif;background:#111;color:#fff;padding:24px"><h1>FreverS Local Video Player</h1><p>${desc.replace(/[<>&]/g, '')}</p>${videoSrc ? `<video controls autoplay style="max-width:480px;width:100%" src="${videoSrc}"></video>` : '<p>Video ready on local server.</p>'}</body></html>`;
  return { status: 200, rawBody: Buffer.from(html, 'utf8'), contentType: 'text/html; charset=utf-8' };
}

export function initVideoUpload(ctx) {
  const user = authenticate(ctx, true);
  const uploadId = randomUUID();
  const b = requestBaseUrl(ctx.req);
  return {
    body: {
      UploadId: uploadId,
      UploadUrl: `${b}/storage/upload/${uploadId}`,
      GroupId: Number(user.group_id)
    }
  };
}

export function completeVideoUpload(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const uploadId = ctx.params.uploadId || randomUUID();
  const levelId = body.LevelId ?? body.levelId ?? null;
  const duration = Number(body.DurationSec ?? body.Duration ?? body.duration ?? 5);
  const size = Number(body.Size ?? body.size ?? 0);
  const access = Number(body.Access ?? body.access ?? 0);
  const isRemixable = body.AllowRemix === false || body.IsRemixable === false ? 0 : 1;
  const description = String(body.Description ?? body.description ?? '');
  const hashtags = JSON.stringify(body.Hashtags ?? body.hashtags ?? []);
  const mentions = JSON.stringify(body.Mentions ?? body.mentions ?? []);
  const taggedGroups = JSON.stringify(body.TaggedGroups ?? body.taggedGroups ?? []);
  const fileUrl = `${requestBaseUrl(ctx.req)}/storage/${encodeURIComponent(uploadId)}`;

  const info = ctx.db
    .prepare(
      `INSERT INTO videos (group_id, level_id, upload_id, duration, size, access, is_remixable, description, hashtags, mentions, tagged_groups, file_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(user.group_id, levelId, uploadId, duration, size, access, isRemixable, description, hashtags, mentions, taggedGroups, fileUrl);

  // VideoUploadController.CompleteUploadingVideo returns Ok(video.Id) (long)
  return { body: Number(info.lastInsertRowid) };
}

// --- Transcoding Controller Compatibility ---

export function initTranscodingUpload(ctx) {
  const user = authenticate(ctx, true);
  const transcodingId = randomUUID();
  return {
    body: {
      TranscodingId: transcodingId,
      TranscodingFileUploadUrl: `${requestBaseUrl(ctx.req)}/storage/upload/${transcodingId}`,
      GroupId: Number(user.group_id)
    }
  };
}

export function completeTranscoding(ctx) {
  authenticate(ctx, true);
  const transcodingId = ctx.body?.TranscodingId ?? ctx.body?.transcodingId ?? ctx.url.searchParams.get('uploadId') ?? randomUUID();
  return {
    body: {
      Ok: true,
      TranscodingId: transcodingId,
      ConvertedFileUrl: `${requestBaseUrl(ctx.req)}/storage/${encodeURIComponent(transcodingId)}`
    }
  };
}

export function checkTemplateNameHandler(ctx) {
  authenticate(ctx, false);
  return { body: { IsValid: true, Name: String(ctx.body?.Name ?? ctx.body?.name ?? '') } };
}

export function recordVideoViews(ctx) {
  const user = authenticate(ctx, false);
  const groupId = user ? Number(user.group_id) : 0;
  const views = Array.isArray(ctx.body) ? ctx.body : [];
  for (const item of views) {
    const videoId = Number(item.VideoId ?? item.videoId ?? item.Id ?? 0);
    if (!videoId) continue;
    ctx.db.prepare('INSERT INTO video_views (video_id, group_id) VALUES (?, ?)').run(videoId, groupId);
    ctx.db.prepare('UPDATE videos SET views_count = views_count + 1 WHERE id = ?').run(videoId);
  }
  return { status: 204 };
}

export function likeVideo(ctx) {
  const user = authenticate(ctx, true);
  const videoId = Number(ctx.params.videoId);
  const video = ctx.db.prepare('SELECT * FROM videos WHERE id = ? AND is_deleted = 0').get(videoId);
  if (!video) throw new HttpError(404, 'Video not found');
  const res = ctx.db
    .prepare('INSERT OR IGNORE INTO video_likes (video_id, group_id) VALUES (?, ?)')
    .run(videoId, user.group_id);
  if (res.changes > 0) {
    ctx.db.prepare('UPDATE videos SET likes_count = likes_count + 1 WHERE id = ?').run(videoId);
    if (Number(video.group_id) !== Number(user.group_id)) {
      ctx.db
        .prepare('INSERT INTO notifications (group_id, type, data) VALUES (?, ?, ?)')
        .run(video.group_id, 'NewLike', JSON.stringify({ VideoId: videoId, GroupId: Number(user.group_id), Nickname: user.nickname }));
    }
  }
  return { body: videoInfoDto(ctx.db.prepare('SELECT * FROM videos WHERE id = ?').get(videoId), { db: ctx.db, viewerGroupId: Number(user.group_id), req: ctx.req }) };
}

export function unlikeVideo(ctx) {
  const user = authenticate(ctx, true);
  const videoId = Number(ctx.params.videoId);
  const res = ctx.db.prepare('DELETE FROM video_likes WHERE video_id = ? AND group_id = ?').run(videoId, user.group_id);
  if (res.changes > 0) {
    ctx.db.prepare('UPDATE videos SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(videoId);
  }
  const row = ctx.db.prepare('SELECT * FROM videos WHERE id = ?').get(videoId);
  if (!row) throw new HttpError(404, 'Video not found');
  return { body: videoInfoDto(row, { db: ctx.db, viewerGroupId: Number(user.group_id), req: ctx.req }) };
}

export function updateVideoAccess(ctx) {
  const user = authenticate(ctx, true);
  const videoId = Number(ctx.params.videoId);
  const access = Number(ctx.body?.Access ?? ctx.body?.access ?? 0);
  ctx.db.prepare('UPDATE videos SET access = ? WHERE id = ? AND group_id = ?').run(access, videoId, user.group_id);
  const row = ctx.db.prepare('SELECT * FROM videos WHERE id = ?').get(videoId);
  if (!row) throw new HttpError(404, 'Video not found');
  return { body: videoInfoDto(row, { db: ctx.db, viewerGroupId: Number(user.group_id), req: ctx.req }) };
}

export function patchVideo(ctx) {
  const user = authenticate(ctx, true);
  const videoId = Number(ctx.params.videoId);
  const row = ctx.db.prepare('SELECT * FROM videos WHERE id = ? AND group_id = ?').get(videoId, user.group_id);
  if (!row) throw new HttpError(404, 'Video not found');
  const desc = ctx.body?.Description ?? ctx.body?.description ?? row.description;
  const allowRemix = ctx.body?.AllowRemix !== undefined ? (ctx.body.AllowRemix ? 1 : 0) : row.is_remixable;
  ctx.db.prepare('UPDATE videos SET description = ?, is_remixable = ? WHERE id = ?').run(desc, allowRemix, videoId);
  return { body: videoInfoDto(ctx.db.prepare('SELECT * FROM videos WHERE id = ?').get(videoId), { db: ctx.db, viewerGroupId: Number(user.group_id), req: ctx.req }) };
}

export function pinVideo(ctx, pinned) {
  const user = authenticate(ctx, true);
  const videoId = Number(ctx.params.videoId);
  ctx.db.prepare('UPDATE videos SET is_pinned = ? WHERE id = ? AND group_id = ?').run(pinned ? 1 : 0, videoId, user.group_id);
  return { status: 204 };
}

export function deleteVideo(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE videos SET is_deleted = 1 WHERE id = ? AND group_id = ?').run(Number(ctx.params.videoId), user.group_id);
  return { status: 204 };
}

export function deleteVideoByLevel(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE videos SET is_deleted = 1 WHERE level_id = ? AND group_id = ?').run(Number(ctx.params.levelId), user.group_id);
  return { status: 204 };
}

// --- Comments ---

function commentDto(row, db, viewerGroupId = null) {
  const author = db.prepare('SELECT * FROM users WHERE group_id = ?').get(row.group_id);
  const isLiked = viewerGroupId
    ? Boolean(db.prepare('SELECT 1 FROM video_comment_likes WHERE comment_id = ? AND group_id = ?').get(row.id, viewerGroupId))
    : false;
  return {
    Id: Number(row.id),
    VideoId: Number(row.video_id),
    GroupId: Number(row.group_id),
    GroupNickname: author?.nickname || `user_${row.group_id}`,
    Text: row.text,
    Time: row.created_at ? `${row.created_at.replace(' ', 'T')}Z` : new Date().toISOString(),
    LikeCount: Number(row.likes_count || 0),
    IsLikedByCurrentUser: isLiked,
    IsPinned: Boolean(row.is_pinned),
    ReplyToComment: row.reply_to_comment_id ? { Id: Number(row.reply_to_comment_id) } : null,
    Key: row.root_comment_key || String(row.id),
    Mentions: []
  };
}

export function getComments(ctx) {
  const viewer = authenticate(ctx, false);
  const viewerGroupId = viewer ? Number(viewer.group_id) : null;
  const videoId = Number(ctx.params.videoId);
  const rows = ctx.db.prepare('SELECT * FROM video_comments WHERE video_id = ? ORDER BY is_pinned DESC, id DESC').all(videoId);
  return { body: rows.map((r) => commentDto(r, ctx.db, viewerGroupId)) };
}

export function getCommentById(ctx) {
  const viewer = authenticate(ctx, false);
  const row = ctx.db.prepare('SELECT * FROM video_comments WHERE id = ?').get(Number(ctx.params.commentId));
  if (!row) throw new HttpError(404, 'Comment not found');
  return { body: commentDto(row, ctx.db, viewer ? Number(viewer.group_id) : null) };
}

export function getPinnedComments(ctx) {
  const viewer = authenticate(ctx, false);
  const rows = ctx.db
    .prepare('SELECT * FROM video_comments WHERE video_id = ? AND is_pinned = 1 ORDER BY id DESC')
    .all(Number(ctx.params.videoId));
  return { body: rows.map((r) => commentDto(r, ctx.db, viewer ? Number(viewer.group_id) : null)) };
}

export function getWhoCommented(ctx) {
  authenticate(ctx, false);
  const rows = ctx.db
    .prepare(
      `SELECT DISTINCT u.* FROM video_comments c
       INNER JOIN users u ON u.group_id = c.group_id
       WHERE c.video_id = ?`
    )
    .all(Number(ctx.params.videoId));
  return { body: rows.map((u) => groupShortInfo(u)) };
}

export function addComment(ctx) {
  const user = authenticate(ctx, true);
  const videoId = Number(ctx.params.videoId);
  const video = ctx.db.prepare('SELECT * FROM videos WHERE id = ? AND is_deleted = 0').get(videoId);
  if (!video) throw new HttpError(404, 'Video not found');
  const text = String(ctx.body?.Text ?? ctx.body?.text ?? '').trim();
  if (!text) throw new HttpError(400, 'Comment text is required');
  const replyTo = ctx.body?.ReplyToCommentId ?? ctx.body?.replyToCommentId ?? null;
  const key = String(Date.now());
  const info = ctx.db
    .prepare('INSERT INTO video_comments (video_id, group_id, text, reply_to_comment_id, root_comment_key) VALUES (?, ?, ?, ?, ?)')
    .run(videoId, user.group_id, text, replyTo, key);
  ctx.db.prepare('UPDATE videos SET comments_count = comments_count + 1 WHERE id = ?').run(videoId);
  if (Number(video.group_id) !== Number(user.group_id)) {
    ctx.db
      .prepare('INSERT INTO notifications (group_id, type, data) VALUES (?, ?, ?)')
      .run(video.group_id, 'NewComment', JSON.stringify({ VideoId: videoId, CommentId: Number(info.lastInsertRowid), GroupId: Number(user.group_id), Nickname: user.nickname }));
  }
  const row = ctx.db.prepare('SELECT * FROM video_comments WHERE id = ?').get(Number(info.lastInsertRowid));
  return { body: commentDto(row, ctx.db, Number(user.group_id)) };
}

export function likeComment(ctx, like) {
  const user = authenticate(ctx, true);
  const commentId = Number(ctx.params.commentId);
  if (like) {
    const res = ctx.db.prepare('INSERT OR IGNORE INTO video_comment_likes (comment_id, group_id) VALUES (?, ?)').run(commentId, user.group_id);
    if (res.changes > 0) ctx.db.prepare('UPDATE video_comments SET likes_count = likes_count + 1 WHERE id = ?').run(commentId);
  } else {
    const res = ctx.db.prepare('DELETE FROM video_comment_likes WHERE comment_id = ? AND group_id = ?').run(commentId, user.group_id);
    if (res.changes > 0) ctx.db.prepare('UPDATE video_comments SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(commentId);
  }
  const row = ctx.db.prepare('SELECT * FROM video_comments WHERE id = ?').get(commentId);
  if (!row) throw new HttpError(404, 'Comment not found');
  return { body: commentDto(row, ctx.db, Number(user.group_id)) };
}

export function pinComment(ctx, pinned) {
  authenticate(ctx, true);
  ctx.db.prepare('UPDATE video_comments SET is_pinned = ? WHERE id = ?').run(pinned ? 1 : 0, Number(ctx.params.commentId));
  return { status: 204 };
}

export function reportVideo(ctx) {
  authenticate(ctx, true);
  return { status: 204 };
}

// --- Create Page, Hashtags, Rating, Battles ---

export function getCreatePageContent(ctx) {
  authenticate(ctx, false);
  return {
    body: {
      Rows: [
        { Id: 1, Title: 'Templates', ContentType: 'Template', Templates: getTemplates() },
        { Id: 2, Title: 'Songs', ContentType: 'Song', Songs: getSongs() },
        { Id: 3, Title: 'Hashtags', ContentType: 'Hashtag', Hashtags: [{ Id: 1, Name: 'frever', ViewsCount: 0, UsageCount: 0 }] }
      ]
    }
  };
}

export function getCreatePageRow(ctx) {
  authenticate(ctx, false);
  if (ctx.path.endsWith('/templates')) return { body: getTemplates() };
  if (ctx.path.endsWith('/songs')) return { body: getSongs() };
  if (ctx.path.endsWith('/hashtags')) return { body: [{ Id: 1, Name: 'frever', ViewsCount: 0, UsageCount: 0 }] };
  return getTrendingVideos(ctx);
}

export function getHashtags(ctx) {
  authenticate(ctx, false);
  return { body: [{ Id: 1, Name: 'frever', ViewsCount: 0, UsageCount: 0 }] };
}

export function getVideosForRating(ctx) {
  return getTrendingVideos(ctx);
}

export function rateVideo(ctx) {
  authenticate(ctx, true);
  return { status: 204 };
}

export function getBattles(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function getBattleResult(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function isBattleRewardClaimed(ctx) {
  authenticate(ctx, false);
  return { body: false };
}

export function voteBattle(ctx) {
  authenticate(ctx, true);
  return { status: 204 };
}

// --- Crews ---

export function crewsList(ctx) {
  authenticate(ctx, false);
  const filter = (ctx.url.searchParams.get('filter') || '').trim();
  const skip = ctx.url.searchParams.get('skip') || 0;
  const take = ctx.url.searchParams.get('take') || 20;
  const rows = filter
    ? ctx.db.prepare('SELECT * FROM crews WHERE name LIKE ? ORDER BY trophy_score DESC, id ASC').all(`%${filter}%`)
    : ctx.db.prepare('SELECT * FROM crews ORDER BY trophy_score DESC, id ASC').all();
  return { body: paginate(rows, skip, take).map((r) => crewDto(r, ctx.db)) };
}

export function getCrewById(ctx) {
  authenticate(ctx, false);
  const row = ctx.db.prepare('SELECT * FROM crews WHERE id = ?').get(Number(ctx.params.crewId));
  if (!row) throw new HttpError(404, 'Crew not found');
  return { body: crewDto(row, ctx.db) };
}

export function getCrewMembersTopList(ctx) {
  authenticate(ctx, false);
  const rows = ctx.db
    .prepare(
      `SELECT u.* FROM crew_members m
       INNER JOIN users u ON u.group_id = m.group_id
       WHERE m.crew_id = ? AND m.status = 'member'
       ORDER BY u.xp DESC, u.id ASC`
    )
    .all(Number(ctx.params.crewId));
  return { body: rows.map((u) => groupShortInfo(u)) };
}

export function getMyCrewChat(ctx) {
  const user = authenticate(ctx, true);
  const crewRow = ctx.db
    .prepare(
      `SELECT c.chat_id FROM crews c
       INNER JOIN crew_members m ON m.crew_id = c.id
       WHERE m.group_id = ? AND m.status = 'member' LIMIT 1`
    )
    .get(user.group_id);
  if (!crewRow || !crewRow.chat_id) return { body: null };
  return getChatById({ ...ctx, params: { chatId: crewRow.chat_id } });
}

export function createCrew(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const name = String(body.Name ?? body.name ?? '').trim();
  if (!name) throw new HttpError(400, 'Crew name is required');
  const description = String(body.Description ?? body.description ?? '');
  const isPublic = body.IsPublic === false ? 0 : 1;
  const languageId = Number(body.LanguageId ?? body.languageId ?? 1);
  const files = JSON.stringify(body.Files ?? body.files ?? []);

  const chatInfo = ctx.db.prepare('INSERT INTO chats (title, type) VALUES (?, 1)').run(name);
  const chatId = Number(chatInfo.lastInsertRowid);
  const crewInfo = ctx.db
    .prepare('INSERT INTO crews (name, description, is_public, language_id, files, chat_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(name, description, isPublic, languageId, files, chatId);
  const crewId = Number(crewInfo.lastInsertRowid);
  ctx.db.prepare("INSERT INTO crew_members (crew_id, group_id, role_id, status) VALUES (?, ?, 1, 'member')").run(crewId, user.group_id);
  ctx.db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, group_id) VALUES (?, ?)').run(chatId, user.group_id);

  return { body: crewDto(ctx.db.prepare('SELECT * FROM crews WHERE id = ?').get(crewId), ctx.db) };
}

export function updateCrew(ctx) {
  authenticate(ctx, true);
  const id = Number(ctx.params.id);
  const existing = ctx.db.prepare('SELECT * FROM crews WHERE id = ?').get(id);
  if (!existing) throw new HttpError(404, 'Crew not found');
  const body = ctx.body || {};
  ctx.db
    .prepare('UPDATE crews SET name = ?, description = ?, is_public = ?, language_id = ? WHERE id = ?')
    .run(
      body.Name ?? body.name ?? existing.name,
      body.Description ?? body.description ?? existing.description,
      body.IsPublic !== undefined ? (body.IsPublic ? 1 : 0) : existing.is_public,
      body.LanguageId ?? existing.language_id,
      id
    );
  return { body: crewDto(ctx.db.prepare('SELECT * FROM crews WHERE id = ?').get(id), ctx.db) };
}

export function joinCrew(ctx) {
  const user = authenticate(ctx, true);
  const crewId = Number(ctx.body?.CrewId ?? ctx.body?.crewId ?? 0);
  const crew = ctx.db.prepare('SELECT * FROM crews WHERE id = ?').get(crewId);
  if (!crew) throw new HttpError(404, 'Crew not found');
  ctx.db.prepare("INSERT OR REPLACE INTO crew_members (crew_id, group_id, role_id, status) VALUES (?, ?, 4, 'member')").run(crewId, user.group_id);
  if (crew.chat_id) {
    ctx.db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, group_id) VALUES (?, ?)').run(crew.chat_id, user.group_id);
  }
  return { status: 204 };
}

export function leaveCrew(ctx) {
  const user = authenticate(ctx, true);
  const crewId = Number(ctx.body?.CrewId ?? ctx.body?.crewId ?? 0);
  ctx.db.prepare('DELETE FROM crew_members WHERE crew_id = ? AND group_id = ?').run(crewId, user.group_id);
  return { status: 204 };
}

export function validateCrewName(ctx) {
  authenticate(ctx, false);
  const name = (ctx.url.searchParams.get('name') || '').trim();
  const exists = name ? Boolean(ctx.db.prepare('SELECT 1 FROM crews WHERE name = ? COLLATE NOCASE').get(name)) : false;
  return { body: { IsValid: !exists && name.length >= 2 } };
}

export function updateCrewMessageOfDay(ctx) {
  authenticate(ctx, true);
  const id = Number(ctx.params.id);
  const msg = typeof ctx.body === 'string' ? ctx.body : String(ctx.body?.value ?? ctx.body?.message ?? '');
  ctx.db.prepare('UPDATE crews SET message_of_day = ? WHERE id = ?').run(msg, id);
  return { status: 204 };
}

export function crewNoContent(ctx) {
  authenticate(ctx, true);
  return { status: 204 };
}

export function crewEmptyList(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

// --- Chat ---

function chatDto(chatRow, db, viewerGroupId) {
  const members = db
    .prepare(
      `SELECT u.* FROM chat_members cm
       INNER JOIN users u ON u.group_id = cm.group_id
       WHERE cm.chat_id = ?`
    )
    .all(chatRow.id);
  const lastMsg = db
    .prepare('SELECT * FROM chat_messages WHERE chat_id = ? AND is_deleted = 0 ORDER BY id DESC LIMIT 1')
    .get(chatRow.id);
  const memberRow = viewerGroupId
    ? db.prepare('SELECT * FROM chat_members WHERE chat_id = ? AND group_id = ?').get(chatRow.id, viewerGroupId)
    : null;
  const unreadCount = memberRow
    ? db
        .prepare('SELECT COUNT(*) AS n FROM chat_messages WHERE chat_id = ? AND is_deleted = 0 AND id > ? AND group_id != ?')
        .get(chatRow.id, memberRow.last_read_message_id || 0, viewerGroupId).n
    : 0;
  return {
    Id: Number(chatRow.id),
    Title: chatRow.title || members.map((m) => m.nickname).join(', '),
    Type: Number(chatRow.type || 0),
    Members: members.map((m) => groupShortInfo(m)),
    LastMessage: lastMsg ? chatMessageDto(lastMsg, db, viewerGroupId) : null,
    NewMessagesCount: unreadCount,
    MutedUntilTime: memberRow?.muted_until || null
  };
}

function chatMessageDto(row, db, viewerGroupId = null) {
  const sender = db.prepare('SELECT * FROM users WHERE group_id = ?').get(row.group_id);
  return {
    Id: Number(row.id),
    ChatId: Number(row.chat_id),
    Group: sender ? groupShortInfo(sender) : { Id: Number(row.group_id), Nickname: `user_${row.group_id}` },
    Text: row.text || '',
    Time: row.created_at ? `${row.created_at.replace(' ', 'T')}Z` : new Date().toISOString(),
    VideoId: row.video_id ? Number(row.video_id) : null,
    Files: safeJsonParse(row.files, []),
    LikeCount: Number(row.likes_count || 0),
    IsLikedByCurrentUser: viewerGroupId
      ? Boolean(db.prepare('SELECT 1 FROM chat_message_likes WHERE message_id = ? AND group_id = ?').get(row.id, viewerGroupId))
      : false,
    ReplyToMessageId: row.reply_to_message_id ? Number(row.reply_to_message_id) : null
  };
}

export function getMyChats(ctx) {
  const user = authenticate(ctx, true);
  const rows = ctx.db
    .prepare(
      `SELECT c.* FROM chats c
       INNER JOIN chat_members cm ON cm.chat_id = c.id
       WHERE cm.group_id = ?
       ORDER BY c.id DESC`
    )
    .all(user.group_id);
  return { body: rows.map((r) => chatDto(r, ctx.db, Number(user.group_id))) };
}

export function getChatById(ctx) {
  const user = authenticate(ctx, true);
  const chat = ctx.db.prepare('SELECT * FROM chats WHERE id = ?').get(Number(ctx.params.chatId));
  if (!chat) throw new HttpError(404, 'Chat not found');
  return { body: chatDto(chat, ctx.db, Number(user.group_id)) };
}

export function getPrivateChatByGroupId(ctx) {
  const user = authenticate(ctx, true);
  const otherGroupId = Number(ctx.params.groupId);
  let chat = ctx.db
    .prepare(
      `SELECT c.* FROM chats c
       INNER JOIN chat_members m1 ON m1.chat_id = c.id AND m1.group_id = ?
       INNER JOIN chat_members m2 ON m2.chat_id = c.id AND m2.group_id = ?
       WHERE c.type = 0 LIMIT 1`
    )
    .get(user.group_id, otherGroupId);
  if (!chat) {
    const info = ctx.db.prepare('INSERT INTO chats (title, type) VALUES (?, 0)').run('');
    const chatId = Number(info.lastInsertRowid);
    ctx.db.prepare('INSERT INTO chat_members (chat_id, group_id) VALUES (?, ?)').run(chatId, user.group_id);
    if (otherGroupId !== Number(user.group_id)) {
      ctx.db.prepare('INSERT INTO chat_members (chat_id, group_id) VALUES (?, ?)').run(chatId, otherGroupId);
    }
    chat = ctx.db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId);
  }
  return { body: chatDto(chat, ctx.db, Number(user.group_id)) };
}

export function getChatMessages(ctx) {
  const user = authenticate(ctx, true);
  const chatId = Number(ctx.params.chatId);
  const rows = ctx.db
    .prepare('SELECT * FROM chat_messages WHERE chat_id = ? AND is_deleted = 0 ORDER BY id DESC LIMIT 100')
    .all(chatId);
  if (rows.length > 0) {
    ctx.db
      .prepare('UPDATE chat_members SET last_read_message_id = ? WHERE chat_id = ? AND group_id = ?')
      .run(rows[0].id, chatId, user.group_id);
  }
  return { body: rows.map((r) => chatMessageDto(r, ctx.db, Number(user.group_id))) };
}

export function getUnreadMessagesCount(ctx) {
  const user = authenticate(ctx, true);
  const row = ctx.db
    .prepare(
      `SELECT COUNT(*) AS n FROM chat_messages msg
       INNER JOIN chat_members cm ON cm.chat_id = msg.chat_id AND cm.group_id = ?
       WHERE msg.is_deleted = 0 AND msg.id > cm.last_read_message_id AND msg.group_id != ?`
    )
    .get(user.group_id, user.group_id);
  return { body: Number(row?.n || 0) };
}

export function createChat(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const title = String(body.Title ?? body.title ?? '');
  const groupIds = Array.isArray(body.GroupIds ?? body.groupIds) ? body.GroupIds ?? body.groupIds : [];
  const info = ctx.db.prepare('INSERT INTO chats (title, type) VALUES (?, ?)').run(title, groupIds.length > 1 ? 1 : 0);
  const chatId = Number(info.lastInsertRowid);
  ctx.db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, group_id) VALUES (?, ?)').run(chatId, user.group_id);
  for (const gid of groupIds) {
    ctx.db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, group_id) VALUES (?, ?)').run(chatId, Number(gid));
  }
  return { body: chatDto(ctx.db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId), ctx.db, Number(user.group_id)) };
}

export function updateChat(ctx) {
  const user = authenticate(ctx, true);
  const chatId = Number(ctx.params.chatId);
  const title = ctx.body?.Title ?? ctx.body?.title;
  if (title !== undefined) {
    ctx.db.prepare('UPDATE chats SET title = ? WHERE id = ?').run(String(title), chatId);
  }
  return getChatById({ ...ctx, params: { chatId } });
}

export function inviteChatMembers(ctx) {
  authenticate(ctx, true);
  const chatId = Number(ctx.body?.ChatId ?? ctx.body?.chatId ?? 0);
  const groupIds = Array.isArray(ctx.body?.GroupIds ?? ctx.body?.groupIds) ? ctx.body.GroupIds ?? ctx.body.groupIds : [];
  for (const gid of groupIds) {
    ctx.db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, group_id) VALUES (?, ?)').run(chatId, Number(gid));
  }
  return { status: 204 };
}

export function sendMessage(ctx) {
  const user = authenticate(ctx, true);
  const chatId = Number(ctx.params.chatId);
  const body = ctx.body || {};
  const text = String(body.Text ?? body.text ?? '');
  const videoId = body.VideoId ?? body.videoId ?? null;
  const files = JSON.stringify(body.Files ?? body.files ?? []);
  const replyTo = body.ReplyToMessageId ?? body.replyToMessageId ?? null;
  const info = ctx.db
    .prepare('INSERT INTO chat_messages (chat_id, group_id, text, video_id, files, reply_to_message_id) VALUES (?, ?, ?, ?, ?, ?)')
    .run(chatId, user.group_id, text, videoId, files, replyTo);
  const row = ctx.db.prepare('SELECT * FROM chat_messages WHERE id = ?').get(Number(info.lastInsertRowid));
  return { body: chatMessageDto(row, ctx.db, Number(user.group_id)) };
}

export function sendMessageToGroups(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const groupIds = Array.isArray(body.GroupIds ?? body.groupIds) ? body.GroupIds ?? body.groupIds : [];
  const results = [];
  for (const gid of groupIds) {
    const chatRes = getPrivateChatByGroupId({ ...ctx, params: { groupId: gid } });
    const msgRes = sendMessage({ ...ctx, params: { chatId: chatRes.body.Id } });
    results.push(msgRes.body);
  }
  return { body: results };
}

export function likeChatMessage(ctx, like) {
  const user = authenticate(ctx, true);
  const msgId = Number(ctx.params.messageId);
  if (like) {
    const res = ctx.db.prepare('INSERT OR IGNORE INTO chat_message_likes (message_id, group_id) VALUES (?, ?)').run(msgId, user.group_id);
    if (res.changes > 0) ctx.db.prepare('UPDATE chat_messages SET likes_count = likes_count + 1 WHERE id = ?').run(msgId);
  } else {
    const res = ctx.db.prepare('DELETE FROM chat_message_likes WHERE message_id = ? AND group_id = ?').run(msgId, user.group_id);
    if (res.changes > 0) ctx.db.prepare('UPDATE chat_messages SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(msgId);
  }
  return { status: 204 };
}

export function muteChat(ctx) {
  const user = authenticate(ctx, true);
  const until = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
  ctx.db.prepare('UPDATE chat_members SET muted_until = ? WHERE chat_id = ? AND group_id = ?').run(until, Number(ctx.params.chatId), user.group_id);
  return { status: 204 };
}

export function deleteChatMessage(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE chat_messages SET is_deleted = 1 WHERE id = ? AND group_id = ?').run(Number(ctx.params.messageId), user.group_id);
  return { status: 204 };
}

export function leaveChat(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('DELETE FROM chat_members WHERE chat_id = ? AND group_id = ?').run(Number(ctx.params.chatId), user.group_id);
  return { status: 204 };
}

// --- Notifications ---

export function getMyNotifications(ctx) {
  const user = authenticate(ctx, true);
  const skip = ctx.url.searchParams.get('$skip') || ctx.url.searchParams.get('skip') || 0;
  const top = ctx.url.searchParams.get('$top') || ctx.url.searchParams.get('top') || 50;
  const rows = ctx.db.prepare('SELECT * FROM notifications WHERE group_id = ? ORDER BY id DESC').all(user.group_id);
  return {
    body: paginate(rows, skip, top).map((r) => ({
      Id: Number(r.id),
      Type: r.type,
      HasRead: Boolean(r.has_read),
      Timestamp: r.created_at ? `${r.created_at.replace(' ', 'T')}Z` : new Date().toISOString(),
      Data: safeJsonParse(r.data, {})
    }))
  };
}

export function markNotificationsAsRead(ctx) {
  const user = authenticate(ctx, true);
  const ids = Array.isArray(ctx.body) ? ctx.body.map(Number).filter(Number.isFinite) : [];
  if (ids.length > 0) {
    ctx.db
      .prepare(`UPDATE notifications SET has_read = 1 WHERE group_id = ? AND id IN (${ids.map(() => '?').join(',')})`)
      .run(user.group_id, ...ids);
  }
  return { status: 204 };
}
