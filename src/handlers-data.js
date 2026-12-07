import { authenticate } from './handlers-auth.js';
import { HttpError } from './http.js';
import {
  supportedVersions,
  servicesUrls,
  myProfile,
  profile,
  groupShortInfo,
  userBalance,
  ageQuizResponse,
  claimPastRewards,
  safeJsonParse
} from './models.js';
import { findUserByUsername, findUserByGroupId, findUserById } from './db.js';
import {
  readAssetListFile,
  buildMetadataPack,
  buildPreFetchPack,
  buildDefaultUserAssets,
  getTemplates,
  getTasks,
  getEmotions,
  getCountries,
  getCrewLanguages,
  getLocalizationCsv,
  getEditorSettings,
  getCurrentSeason,
  getAvailableOffers,
  getStoreDeals,
  getSongs,
  paginate
} from './catalog.js';
import { negotiateStartPackResponse } from './protobuf.js';

export const OFFICIAL_GROUP_ID = 1000;

function quizState(ctx) {
  const user = authenticate(ctx, false);
  if (!user) return { confirmed: true, questions: [] };
  const row = ctx.db.prepare('SELECT quiz_state FROM age_quiz_answers WHERE user_id = ?').get(user.id);
  if (!row) return { confirmed: true, questions: [] };
  try {
    return { confirmed: true, questions: JSON.parse(row.quiz_state).questions || [] };
  } catch {
    return { confirmed: true, questions: [] };
  }
}

export async function ageQuiz(ctx) {
  const { confirmed, questions } = quizState(ctx);
  return {
    body: ageQuizResponse({ confirmed, runOutOfQuestions: questions.length === 0, questions })
  };
}

export async function confirmAge(ctx) {
  const user = authenticate(ctx, false);
  if (user) {
    ctx.db
      .prepare(
        "INSERT INTO age_quiz_answers (user_id, quiz_state) VALUES (?, ?) " +
          "ON CONFLICT(user_id) DO UPDATE SET quiz_state = excluded.quiz_state, updated_at = datetime('now')"
      )
      .run(user.id, JSON.stringify({ questions: [] }));
  }
  return { body: ageQuizResponse({ confirmed: true, runOutOfQuestions: true }) };
}

export async function getGroup(ctx) {
  const viewer = authenticate(ctx, false);
  const viewerGroupId = viewer ? Number(viewer.group_id) : null;
  const byName = findUserByUsername(ctx.db, ctx.params.id);
  if (byName) return { body: profile(byName, { db: ctx.db, viewerGroupId }) };
  const numericId = Number(ctx.params.id);
  if (!Number.isFinite(numericId)) throw new HttpError(404, 'Profile not found');
  const byGroup = ctx.db.prepare('SELECT * FROM users WHERE group_id = ?').get(numericId);
  if (!byGroup) throw new HttpError(404, 'Profile not found');
  return { body: profile(byGroup, { db: ctx.db, viewerGroupId }) };
}

export function getGroupsShortInfo(ctx) {
  authenticate(ctx, false);
  const ids = Array.isArray(ctx.body) ? ctx.body.map(Number).filter(Number.isFinite) : [];
  if (ids.length === 0) return { body: [] };
  const rows = ctx.db
    .prepare(`SELECT * FROM users WHERE group_id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids);
  return {
    body: rows.map((u) => {
      const char = u.main_character_id
        ? ctx.db.prepare('SELECT * FROM characters WHERE id = ?').get(u.main_character_id)
        : null;
      return groupShortInfo(u, char);
    })
  };
}

export function getTopProfiles(ctx) {
  const viewer = authenticate(ctx, false);
  const viewerGroupId = viewer ? Number(viewer.group_id) : null;
  const filter = (ctx.url.searchParams.get('nickname') || ctx.url.searchParams.get('filter') || '').trim();
  const skip = ctx.url.searchParams.get('skip') || 0;
  const take = ctx.url.searchParams.get('take') || 20;
  let rows;
  if (filter) {
    rows = ctx.db
      .prepare('SELECT * FROM users WHERE nickname LIKE ? OR username LIKE ? ORDER BY id')
      .all(`%${filter}%`, `%${filter}%`);
  } else {
    rows = ctx.db.prepare('SELECT * FROM users ORDER BY id').all();
  }
  return { body: paginate(rows, skip, take).map((u) => profile(u, { db: ctx.db, viewerGroupId })) };
}

export function lookupContacts(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function getPublicProfile(ctx) {
  const viewer = authenticate(ctx, false);
  const user = findUserByUsername(ctx.db, ctx.params.nickname);
  if (!user) throw new HttpError(404, 'Profile not found');
  return { body: profile(user, { db: ctx.db, viewerGroupId: viewer ? Number(viewer.group_id) : null }) };
}

export function getGroupInvitationCode(ctx) {
  const user = findUserByUsername(ctx.db, ctx.params.nickname);
  if (!user) throw new HttpError(404, 'Profile not found');
  return { body: { Code: user.invitation_code || `${user.username}-invite` } };
}

export function followUser(ctx) {
  const user = authenticate(ctx, true);
  const targetGroupId = Number(ctx.params.groupId);
  if (!Number.isFinite(targetGroupId) || targetGroupId === Number(user.group_id)) {
    throw new HttpError(400, 'Invalid target groupId');
  }
  const target = findUserByGroupId(ctx.db, targetGroupId);
  if (!target) throw new HttpError(404, 'Target profile not found');
  ctx.db
    .prepare('INSERT OR IGNORE INTO followers (follower_group_id, following_group_id) VALUES (?, ?)')
    .run(user.group_id, targetGroupId);
  ctx.db
    .prepare('INSERT INTO notifications (group_id, type, data) VALUES (?, ?, ?)')
    .run(targetGroupId, 'NewFollower', JSON.stringify({ GroupId: Number(user.group_id), Nickname: user.nickname }));
  return { body: profile(target, { db: ctx.db, viewerGroupId: Number(user.group_id) }) };
}

export function unfollowUser(ctx) {
  const user = authenticate(ctx, true);
  const targetGroupId = Number(ctx.params.groupId);
  ctx.db
    .prepare('DELETE FROM followers WHERE follower_group_id = ? AND following_group_id = ?')
    .run(user.group_id, targetGroupId);
  return { status: 204 };
}

export function getFollowing(ctx) {
  const viewer = authenticate(ctx, false);
  const groupId = Number(ctx.params.groupId);
  const rows = ctx.db
    .prepare(
      `SELECT u.* FROM followers f
       INNER JOIN users u ON u.group_id = f.following_group_id
       WHERE f.follower_group_id = ?`
    )
    .all(groupId);
  return { body: rows.map((u) => profile(u, { db: ctx.db, viewerGroupId: viewer ? Number(viewer.group_id) : null })) };
}

export function getFollowers(ctx) {
  const viewer = authenticate(ctx, false);
  const groupId = Number(ctx.params.groupId);
  const rows = ctx.db
    .prepare(
      `SELECT u.* FROM followers f
       INNER JOIN users u ON u.group_id = f.follower_group_id
       WHERE f.following_group_id = ?`
    )
    .all(groupId);
  return { body: rows.map((u) => profile(u, { db: ctx.db, viewerGroupId: viewer ? Number(viewer.group_id) : null })) };
}

export function getFriends(ctx) {
  const viewer = authenticate(ctx, false);
  const groupId = Number(ctx.params.groupId);
  const rows = ctx.db
    .prepare(
      `SELECT u.* FROM followers f1
       INNER JOIN followers f2 ON f1.follower_group_id = f2.following_group_id AND f1.following_group_id = f2.follower_group_id
       INNER JOIN users u ON u.group_id = f1.following_group_id
       WHERE f1.follower_group_id = ?`
    )
    .all(groupId);
  return { body: rows.map((u) => profile(u, { db: ctx.db, viewerGroupId: viewer ? Number(viewer.group_id) : null })) };
}

export function getBlockedUsers(ctx) {
  const user = authenticate(ctx, true);
  const rows = ctx.db
    .prepare(
      `SELECT u.* FROM blocked_users b
       INNER JOIN users u ON u.group_id = b.blocked_group_id
       WHERE b.group_id = ?`
    )
    .all(user.group_id);
  return { body: rows.map((u) => profile(u, { db: ctx.db, viewerGroupId: Number(user.group_id) })) };
}

export function blockUser(ctx) {
  const user = authenticate(ctx, true);
  const targetGroupId = Number(ctx.params.groupId);
  if (!Number.isFinite(targetGroupId) || targetGroupId === Number(user.group_id)) {
    throw new HttpError(400, 'Invalid target groupId');
  }
  ctx.db
    .prepare('INSERT OR IGNORE INTO blocked_users (group_id, blocked_group_id) VALUES (?, ?)')
    .run(user.group_id, targetGroupId);
  return { status: 204 };
}

export function unblockUser(ctx) {
  const user = authenticate(ctx, true);
  const targetGroupId = Number(ctx.params.groupId);
  ctx.db
    .prepare('DELETE FROM blocked_users WHERE group_id = ? AND blocked_group_id = ?')
    .run(user.group_id, targetGroupId);
  return { status: 204 };
}

export function currentUser(ctx) {
  const user = authenticate(ctx, true);
  return { body: myProfile(user, ctx.db) };
}

export function updateMe(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const mainCharacterId =
    body.MainCharacterId !== undefined
      ? body.MainCharacterId
      : body.mainCharacterId !== undefined
        ? body.mainCharacterId
        : user.main_character_id;
  const bio = body.Bio !== undefined ? body.Bio : body.bio !== undefined ? body.bio : user.bio;
  const bioLinks =
    body.BioLinks !== undefined
      ? JSON.stringify(body.BioLinks || {})
      : body.bioLinks !== undefined
        ? JSON.stringify(body.bioLinks || {})
        : user.bio_links;
  const onboardingCompleted =
    body.IsOnboardingCompleted !== undefined
      ? body.IsOnboardingCompleted ? 1 : 0
      : body.isOnboardingCompleted !== undefined
        ? body.isOnboardingCompleted ? 1 : 0
        : user.onboarding_completed;
  const birthDate = body.BirthDate ?? body.birthDate ?? user.birth_date;
  const genderId = body.GenderId ?? body.genderId ?? user.gender_id;

  ctx.db
    .prepare(
      `UPDATE users SET main_character_id = ?, bio = ?, bio_links = ?, onboarding_completed = ?, birth_date = ?, gender_id = ? WHERE id = ?`
    )
    .run(mainCharacterId ?? null, String(bio || ''), bioLinks, onboardingCompleted, birthDate, genderId, user.id);

  return { body: myProfile(findUserById(ctx.db, user.id), ctx.db) };
}

export function deleteMe(ctx) {
  authenticate(ctx, true);
  return { status: 204 };
}

export function profileStatus(ctx) {
  authenticate(ctx, true);
  return { body: { IsBlocked: false } };
}

export function setOnlineStatus(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare("UPDATE users SET status_online_at = datetime('now') WHERE id = ?").run(user.id);
  return { status: 204 };
}

export function addInitialBalance(ctx) {
  const user = authenticate(ctx, true);
  if (Number(user.soft_currency || 0) === 0 && Number(user.hard_currency || 0) === 0) {
    ctx.db.prepare('UPDATE users SET soft_currency = 100000, hard_currency = 100000 WHERE id = ?').run(user.id);
  }
  return { status: 204 };
}

export function purchasedAssetsInfo(ctx) {
  const user = authenticate(ctx, true);
  return { body: buildDefaultUserAssets(ctx.db, user, ctx.assetRoot).PurchasedAssetsData };
}

export function advertisingTracking(ctx) {
  const user = authenticate(ctx, true);
  const appsFlyerId = ctx.params?.appsFlyerId || null;
  ctx.db.prepare('UPDATE users SET advertising_id = ? WHERE id = ?').run(appsFlyerId, user.id);
  return { status: 204 };
}

export function currentBalance(ctx) {
  const user = authenticate(ctx, true);
  return { body: userBalance(user) };
}

export function officialProfile(ctx) {
  const user = ctx.db.prepare('SELECT * FROM users WHERE group_id = ?').get(OFFICIAL_GROUP_ID);
  if (user) return { body: profile(user, { db: ctx.db }) };
  return {
    body: profile({ group_id: OFFICIAL_GROUP_ID, nickname: 'Frever Official' })
  };
}

export function versions() {
  return { body: supportedVersions() };
}

export function urls(ctx) {
  authenticate(ctx, false);
  return { body: servicesUrls(ctx.req) };
}

export function starCreators(ctx) {
  authenticate(ctx, false);
  return {
    body: [
      {
        MainGroupId: 1001,
        NickName: 'Star Creator',
        CreatorScoreBadge: 1,
        KPI: {
          FollowersCount: 10000,
          FollowingCount: 10,
          VideoLikesCount: 50000,
          PublishedVideoCount: 100,
          TotalVideoCount: 100,
          TaggedInVideoCount: 0,
          TotalDraftsCount: 0,
          TotalLevelsCount: 0,
          TaskVideoCount: 0,
          FriendsCount: 50
        },
        YouFollowUser: false,
        UserFollowsYou: false,
        CharacterAccess: 0,
        Bio: 'Official Frever Star Creator',
        BioLinks: {},
        IsMinor: false,
        AllowChat: true
      }
    ]
  };
}

export function emptyArray(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function startPackMetadata(ctx) {
  authenticate(ctx, false);
  return negotiateStartPackResponse(ctx.req, buildMetadataPack(), 'frever.startpack.metadata.MetadataPack');
}

export function startPackPreFetch(ctx) {
  authenticate(ctx, false);
  return negotiateStartPackResponse(ctx.req, buildPreFetchPack(ctx.assetRoot, ctx.req), 'frever.startpack.prefetch.PreFetchPack');
}

export function startPackDefaultUserAssets(ctx) {
  const user = authenticate(ctx, false);
  return negotiateStartPackResponse(
    ctx.req,
    buildDefaultUserAssets(ctx.db, user, ctx.assetRoot),
    'frever.startpack.userassets.DefaultUserAssets'
  );
}

export function assetMaps(ctx) {
  authenticate(ctx, false);
  return { body: { maps: readAssetListFile(ctx.assetRoot, 'maps.txt') } };
}

export function assetAnimations(ctx) {
  authenticate(ctx, false);
  return { body: { animations: readAssetListFile(ctx.assetRoot, 'animations.txt') } };
}

export function pastRewards(ctx) {
  authenticate(ctx, false);
  return { body: claimPastRewards() };
}

export function currentSeason(ctx) {
  const user = authenticate(ctx, false);
  return { body: getCurrentSeason(user ? Boolean(user.is_premium ?? 1) : true) };
}

export function claimReward(ctx) {
  const user = authenticate(ctx, true);
  const rewardKey = `${ctx.path}`;
  const already = ctx.db
    .prepare('SELECT 1 FROM claimed_rewards WHERE group_id = ? AND reward_key = ?')
    .get(user.group_id, rewardKey);
  if (already) {
    return { body: claimPastRewards() };
  }
  ctx.db.prepare('INSERT INTO claimed_rewards (group_id, reward_key) VALUES (?, ?)').run(user.group_id, rewardKey);
  ctx.db
    .prepare('UPDATE users SET soft_currency = soft_currency + 1000, hard_currency = hard_currency + 250, xp = xp + 50 WHERE id = ?')
    .run(user.id);
  return { body: claimPastRewards({ rewardCount: 1, softCurrency: 1000, hardCurrency: 250, assets: [] }) };
}

export function buyPremium(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE users SET is_premium = 1 WHERE id = ?').run(user.id);
  return { body: { Ok: true, IsPremium: true, HasPremiumPass: true } };
}

export function bakingCharacters(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function moderationWardrobeAvailability(ctx) {
  authenticate(ctx, false);
  return { body: { IsAvailable: true } };
}

export function moderateText(ctx) {
  authenticate(ctx, false);
  return { body: { PassedModeration: true, Text: ctx.body?.text || '' } };
}

export function moderateVisual(ctx) {
  authenticate(ctx, false);
  return { body: { PassedModeration: true } };
}

export function moderationReasons(ctx) {
  authenticate(ctx, false);
  return { body: ['Inappropriate Content', 'Spam', 'Harassment', 'Other'] };
}

export function questsList(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function legacyPurchaseOffers(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function inAppPurchaseOffers(ctx) {
  authenticate(ctx, false);
  return { body: getAvailableOffers() };
}

export function exchangeHardCurrency(ctx) {
  const user = authenticate(ctx, true);
  const exchangeOfferId = Number(ctx.body?.ExchangeOfferId ?? ctx.body?.exchangeOfferId ?? 0);
  const softGrant =
    exchangeOfferId === 2
      ? 100000
      : Math.max(10000, (Number.parseInt(ctx.body?.HardCurrencyAmount || ctx.body?.hardCurrencyAmount || 100, 10) || 100) * 100);
  ctx.db.prepare('UPDATE users SET soft_currency = soft_currency + ? WHERE id = ?').run(softGrant, user.id);
  return { body: userBalance(findUserById(ctx.db, user.id)) };
}

export function completeInAppPurchase(ctx) {
  const user = authenticate(ctx, true);
  const body = ctx.body || {};
  const productKey = String(body.InAppProductOfferKey ?? body.ProductRef ?? body.inAppProductOfferKey ?? '');
  const orderId = body.PendingOrderId || body.OrderId || `frevers-order-${Date.now()}`;
  const offers = getAvailableOffers().InAppProducts;
  const matched = offers.find(
    (o) =>
      o.AppStoreProductRef === productKey ||
      o.PlayMarketProductRef === productKey ||
      String(o.Id) === String(body.InAppProductId ?? body.ProductId ?? '')
  );

  let softGrant = Number(matched?.SoftCurrency ?? body.SoftCurrency ?? 100000);
  let hardGrant = Number(matched?.HardCurrency ?? body.HardCurrency ?? 100000);
  if (matched?.IsSeasonPass || /season|pass/i.test(productKey)) {
    ctx.db.prepare('UPDATE users SET is_premium = 1 WHERE id = ?').run(user.id);
  }
  ctx.db
    .prepare('UPDATE users SET soft_currency = soft_currency + ?, hard_currency = hard_currency + ? WHERE id = ?')
    .run(Math.max(0, softGrant), Math.max(0, hardGrant), user.id);

  return {
    body: {
      Ok: true,
      IsPending: false,
      PendingOrderId: orderId,
      OrderId: orderId,
      UserBalance: userBalance(findUserById(ctx.db, user.id))
    }
  };
}

export function getDeals(ctx) {
  authenticate(ctx, false);
  return { body: getStoreDeals() };
}

export function purchaseDeal(ctx) {
  const user = authenticate(ctx, true);
  const dealId = Number(ctx.params?.assetOfferId || 0);
  if (dealId > 0) {
    ctx.db
      .prepare('INSERT OR IGNORE INTO purchased_assets (group_id, asset_type, asset_id) VALUES (?, ?, ?)')
      .run(user.group_id, 'wardrobe', dealId);
  }
  return { body: { Ok: true, ErrorCode: null, UserBalance: userBalance(findUserById(ctx.db, user.id)) } };
}

export function getTaskList(ctx) {
  authenticate(ctx, false);
  const skip = ctx.url.searchParams.get('skip') || 0;
  const take = ctx.url.searchParams.get('take') || 20;
  return { body: paginate(getTasks(), skip, take) };
}

export function getTaskById(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.id);
  const task = getTasks().find((t) => t.Id === id);
  if (!task) throw new HttpError(404, 'Task not found');
  return { body: task };
}

export function getTaskNextAvailableTime(ctx) {
  authenticate(ctx, false);
  return { body: { AvailableTime: new Date().toISOString() } };
}

export function getTaskVotingCount(ctx) {
  authenticate(ctx, false);
  return { body: 0 };
}

export function getTemplateList(ctx) {
  authenticate(ctx, false);
  const skip = ctx.url.searchParams.get('skip') || 0;
  const top = ctx.url.searchParams.get('top') || 20;
  return { body: paginate(getTemplates(), skip, top) };
}

export function getTemplateById(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.id);
  const tpl = getTemplates().find((t) => t.Id === id) || getTemplates()[0];
  return { body: tpl };
}

export function renameTemplate(ctx) {
  authenticate(ctx, true);
  const id = Number(ctx.params.templateId);
  const tpl = getTemplates().find((t) => t.Id === id) || getTemplates()[0];
  return { body: { ...tpl, Title: ctx.body?.Name || ctx.body?.name || tpl.Title } };
}

export function getEditorSettingsHandler(ctx) {
  authenticate(ctx, false);
  return { body: getEditorSettings() };
}

export function getEmotionsHandler(ctx) {
  authenticate(ctx, false);
  return { body: getEmotions() };
}

export function getEmotionAssetsHandler(ctx) {
  authenticate(ctx, false);
  return { body: { BodyAnimations: [], Songs: getSongs(), Vfxs: [], CameraFilters: [] } };
}

export function getCountryListHandler() {
  return { body: getCountries() };
}

export function getCountryByIsoHandler(ctx) {
  const iso = (ctx.params.iso || '').trim().toLowerCase();
  const match = getCountries().find((c) => c.Iso2Code.toLowerCase() === iso || c.Iso3Code.toLowerCase() === iso);
  if (!match) throw new HttpError(404, 'Country not found');
  return { body: match };
}

export function getCrewLanguagesHandler() {
  return { body: getCrewLanguages() };
}

export function getLocalizationHandler(ctx) {
  const csv = getLocalizationCsv();
  return {
    status: 200,
    rawBody: Buffer.from(csv, 'utf8'),
    contentType: 'text/csv; charset=utf-8',
    headers: { 'x-localization-version': '1' }
  };
}

export function getTopChartHandler(ctx) {
  authenticate(ctx, false);
  return { body: getSongs() };
}

export function getTopChartSongHandler(ctx) {
  authenticate(ctx, false);
  const id = Number(ctx.params.externalTrackId);
  return { body: getSongs().find((s) => s.Id === id) || getSongs()[0] };
}

export function signMusicUrlHandler(ctx) {
  authenticate(ctx, false);
  return { body: { Url: '', SignedUrl: '' } };
}

export function getSocialActionsHandler(ctx) {
  authenticate(ctx, false);
  return { body: [] };
}

export function getMyCreatorCodeHandler(ctx) {
  const user = authenticate(ctx, true);
  return { body: { Code: user.username, SupportersCount: 0 } };
}

export function getMyCreatorSupportersCount(ctx) {
  authenticate(ctx, true);
  return { body: 0 };
}

export function useCreatorCodeHandler(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE users SET supported_star_creator_code = ? WHERE id = ?').run(ctx.params.code || '', user.id);
  return { status: 204 };
}

export function deleteCreatorCodeHandler(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE users SET supported_star_creator_code = NULL WHERE id = ?').run(user.id);
  return { status: 204 };
}

export function getMyInvitationCodeHandler(ctx) {
  const user = authenticate(ctx, true);
  return { body: { Code: user.invitation_code || `${user.username}-invite`, InvitationGuid: `00000000-0000-0000-0000-${String(user.id).padStart(12, '0')}` } };
}

export function getInviteeRewardHandler(ctx) {
  authenticate(ctx, true);
  return { body: { SoftCurrency: 100, IsClaimed: false } };
}

export function storeInvitationCodeHandler(ctx) {
  const user = authenticate(ctx, true);
  ctx.db.prepare('UPDATE users SET invitation_code = ? WHERE id = ?').run(ctx.params.code || '', user.id);
  return { status: 204 };
}

export function useInvitationCodeHandler(ctx) {
  authenticate(ctx, true);
  return { status: 204 };
}
