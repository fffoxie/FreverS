import config from './config.js';

let runtimeBaseUrl = config.publicBaseUrl;

export function setPublicBaseUrl(url) {
  runtimeBaseUrl = String(url).replace(/\/+$/, '');
}

export function getPublicBaseUrl() {
  return runtimeBaseUrl;
}

function base() {
  return runtimeBaseUrl;
}

export function requestBaseUrl(req = null) {
  if (!req || !req.headers) return runtimeBaseUrl;
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  const fwdHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const rawHost = fwdHost || String(req.headers.host || '').trim();
  if (!rawHost) return runtimeBaseUrl;
  const proto = fwdProto === 'https' || fwdProto === 'http' ? fwdProto : 'http';
  return `${proto}://${rawHost}`.replace(/\/+$/, '');
}

export function safeJsonParse(raw, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function supportedVersions() {
  return { ...config.supportedVersions };
}

export function tokenResponse(accessToken, refreshToken, req = null) {
  const b = requestBaseUrl(req);
  return {
    access_token: accessToken,
    refresh_token: refreshToken,
    // Extra OAuth fields (not in the client's TokenResponse class, harmless).
    token_type: 'Bearer',
    expires_in: config.accessTokenTtlSeconds,
    // TokenResponse fields recovered from Bridge.Authorization.TokenResponse.
    server_url: b,
    asset_server: b,
    transcoding_server: b,
    video_server: b,
    social_server: b,
    notification_server: b,
    client_server: b,
    chat_server: b,
    assetmanager_server: b
  };
}

export function servicesUrls(req = null) {
  const b = requestBaseUrl(req);
  // Models.Client.ServicesUrls (exact 9 keys expected by existing tests & Bridge SDK)
  return {
    Main: b,
    Asset: b,
    Transcoding: b,
    Video: b,
    Social: b,
    Notification: b,
    AssetManager: b,
    Chat: b,
    Client: b
  };
}

export function userBalance(user = null) {
  return {
    SoftCurrencyAmount: user ? Number(user.soft_currency || 0) : 0,
    HardCurrencyAmount: user ? Number(user.hard_currency || 0) : 0
  };
}

export function profileKpi(db = null, groupId = null) {
  if (!db || !groupId) {
    return {
      FollowersCount: 0,
      FollowingCount: 0,
      VideoLikesCount: 0,
      PublishedVideoCount: 0,
      TotalVideoCount: 0,
      TaggedInVideoCount: 0,
      TotalDraftsCount: 0,
      TotalLevelsCount: 0,
      TaskVideoCount: 0,
      FriendsCount: 0,
      MutualFriendsCount: 0
    };
  }
  const followersCount = db.prepare('SELECT COUNT(*) AS n FROM followers WHERE following_group_id = ?').get(groupId).n;
  const followingCount = db.prepare('SELECT COUNT(*) AS n FROM followers WHERE follower_group_id = ?').get(groupId).n;
  const friendsCount = db
    .prepare(
      `SELECT COUNT(*) AS n FROM followers f1
       INNER JOIN followers f2 ON f1.follower_group_id = f2.following_group_id AND f1.following_group_id = f2.follower_group_id
       WHERE f1.follower_group_id = ?`
    )
    .get(groupId).n;
  const videoStats = db
    .prepare(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN access = 0 THEN 1 ELSE 0 END), 0) AS published,
              COALESCE(SUM(likes_count), 0) AS likes,
              COALESCE(SUM(CASE WHEN task_id > 0 THEN 1 ELSE 0 END), 0) AS taskVideos
       FROM videos WHERE group_id = ? AND is_deleted = 0`
    )
    .get(groupId);
  const totalLevels = db.prepare('SELECT COUNT(*) AS n FROM levels WHERE group_id = ? AND is_deleted = 0').get(groupId).n;
  return {
    FollowersCount: followersCount,
    FollowingCount: followingCount,
    VideoLikesCount: Number(videoStats?.likes || 0),
    PublishedVideoCount: Number(videoStats?.published || 0),
    TotalVideoCount: Number(videoStats?.total || 0),
    TaggedInVideoCount: 0,
    TotalDraftsCount: totalLevels,
    TotalLevelsCount: totalLevels,
    TaskVideoCount: Number(videoStats?.taskVideos || 0),
    FriendsCount: friendsCount,
    MutualFriendsCount: friendsCount
  };
}

export function characterDto(row) {
  if (!row) return null;
  return {
    Id: Number(row.id),
    Name: row.name,
    Files: safeJsonParse(row.files, []),
    Access: Number(row.access || 0),
    GenderId: Number(row.gender_id || 1),
    GroupId: Number(row.group_id),
    IsNew: false,
    IsFreverStar: Boolean(row.is_frever_star),
    RaceId: Number(row.race_id || 1)
  };
}

export function characterInfoDto(row) {
  if (!row) return null;
  return {
    Id: Number(row.id),
    Name: row.name,
    Access: Number(row.access || 0),
    GenderId: Number(row.gender_id || 1),
    RaceId: Number(row.race_id || 1),
    GroupId: Number(row.group_id),
    IsNew: false,
    IsFreverStar: Boolean(row.is_frever_star),
    PublicForCreation: Boolean(row.public_for_creation ?? 1),
    PublicForBackgroundDancing: Boolean(row.public_for_background_dancing ?? 1),
    SortOrder: 0,
    CreatedTime: row.created_at ? `${row.created_at.replace(' ', 'T')}Z` : new Date().toISOString(),
    Files: safeJsonParse(row.files, []),
    CharacterStyleId: Number(row.character_style_id || 1),
    UniverseId: Number(row.universe_id || 1),
    UmaRecipe: safeJsonParse(row.uma_recipe, { raceId: 1, dna: [] }),
    WardrobeIds: safeJsonParse(row.wardrobe_ids, [])
  };
}

export function outfitFullInfo(row) {
  if (!row) return null;
  return {
    Id: Number(row.id),
    Name: row.name,
    SaveMethod: Number(row.save_method || 0),
    GenderWardrobes: safeJsonParse(row.gender_wardrobes, {}),
    Files: safeJsonParse(row.files, []),
    Wardrobes: safeJsonParse(row.wardrobe_ids, []).map((id) => ({ Id: Number(id), Name: `Wardrobe_${id}` })),
    UmaSharedColors: safeJsonParse(row.uma_shared_colors, [])
  };
}

export function levelFullInfo(row) {
  if (!row) return null;
  return {
    Id: Number(row.id),
    RemixedFromLevelId: row.remixed_from_level_id ? Number(row.remixed_from_level_id) : null,
    SchoolTaskId: row.school_task_id ? Number(row.school_task_id) : null,
    Description: row.description || '',
    ContainsCopyrightedContent: Boolean(row.contains_copyrighted_content),
    Event: safeJsonParse(row.events, []),
    LevelTypeId: Number(row.level_type_id || 1)
  };
}

export function levelShortDto(row) {
  if (!row) return null;
  const events = safeJsonParse(row.events, []);
  const firstEvent = events[0] || {};
  return {
    Id: Number(row.id),
    FirstEventId: Number(firstEvent.Id || 1),
    CreatedTime: row.created_at ? `${row.created_at.replace(' ', 'T')}Z` : new Date().toISOString(),
    FirstEventFiles: safeJsonParse(row.first_event_files, firstEvent.Files || [])
  };
}

export function groupShortInfo(user, mainCharacter = null) {
  if (!user) return null;
  return {
    Id: Number(user.group_id),
    Nickname: user.nickname,
    MainCharacterId: user.main_character_id ? Number(user.main_character_id) : null,
    MainCharacterFiles: mainCharacter ? safeJsonParse(mainCharacter.files, []) : []
  };
}

/**
 * Bridge.Services.UserProfile.Profile.
 */
export function profile(user, { db = null, viewerGroupId = null } = {}) {
  const groupId = Number(user.group_id);
  let mainCharacter = null;
  let youFollow = false;
  let followsYou = false;
  let crewProfile = null;
  if (db) {
    if (user.main_character_id) {
      const charRow = db.prepare('SELECT * FROM characters WHERE id = ? AND is_deleted = 0').get(user.main_character_id);
      mainCharacter = characterDto(charRow);
    }
    if (viewerGroupId && viewerGroupId !== groupId) {
      youFollow = Boolean(
        db.prepare('SELECT 1 FROM followers WHERE follower_group_id = ? AND following_group_id = ?').get(viewerGroupId, groupId)
      );
      followsYou = Boolean(
        db.prepare('SELECT 1 FROM followers WHERE follower_group_id = ? AND following_group_id = ?').get(groupId, viewerGroupId)
      );
    }
    const crewRow = db
      .prepare(
        `SELECT c.id, c.name, c.files FROM crews c
         INNER JOIN crew_members m ON m.crew_id = c.id
         WHERE m.group_id = ? AND m.status = 'member' LIMIT 1`
      )
      .get(groupId);
    if (crewRow) {
      crewProfile = {
        Id: Number(crewRow.id),
        Name: crewRow.name,
        Files: safeJsonParse(crewRow.files, [])
      };
    }
  }

  return {
    MainGroupId: groupId,
    NickName: user.nickname,
    CreatorScoreBadge: 0,
    KPI: profileKpi(db, groupId),
    MainCharacter: mainCharacter,
    YouFollowUser: youFollow,
    UserFollowsYou: followsYou,
    CharacterAccess: 0,
    Bio: user.bio || '',
    BioLinks: safeJsonParse(user.bio_links, {}),
    CrewProfile: crewProfile,
    Crew: crewProfile,
    IsMinor: false,
    AllowChat: true,
    IsNewFriend: false,
    ChatAvailableAfterTime: '0001-01-01T00:00:00Z'
  };
}

export function myProfile(user, db = null) {
  const mainCharIds = db
    ? db
        .prepare('SELECT id FROM characters WHERE group_id = ? AND is_deleted = 0 ORDER BY id')
        .all(user.group_id)
        .map((r) => Number(r.id))
    : [];
  const xp = Number(user.xp || 0);
  const level = Number(user.level || 1);
  return {
    Id: Number(user.id),
    GroupId: Number(user.group_id),
    Email: user.email,
    Nickname: user.nickname,
    MainCharacterId: user.main_character_id ?? null,
    MainCharacterIds: mainCharIds,
    TaxationCountryId: null,
    IsBlocked: false,
    IsAdmin: Boolean(user.is_admin ?? 1),
    IsEmployee: Boolean(user.is_employee ?? 1),
    IsModerator: Boolean(user.is_moderator ?? 1),
    IsQA: Boolean(user.is_qa ?? 1),
    IsArtist: Boolean(user.is_artist ?? 1),
    IsFeatured: false,
    DataCollectionEnabled: user.data_collection_enabled !== undefined && user.data_collection_enabled !== null ? Boolean(user.data_collection_enabled) : null,
    BirthDate: user.birth_date || null,
    GenderId: user.gender_id ? Number(user.gender_id) : null,
    AnalyticsEnabled: Boolean(user.analytics_enabled),
    UserBalance: userBalance(user),
    LevelingProgress: {
      Xp: { CurrentLevel: level, Xp: xp },
      CreatorScore: 0,
      CreatorScoreBadge: 0,
      TotalVideoCount: 0
    },
    CharacterAccess: 0,
    RegistrationDate: user.created_at ? `${user.created_at.replace(' ', 'T')}Z` : '1970-01-01T00:00:00Z',
    IsStarCreator: Boolean(user.is_star_creator ?? 1),
    IsStarCreatorCandidate: false,
    FeatureSettings: {
      AllowCreatingNewLevel: true,
      AllowCrewCreation: true,
      AllowVideoToFeed: true
    },
    OnboardingTasksCompleted: Boolean(user.onboarding_tasks_completed ?? 1),
    Bio: user.bio || '',
    BioLinks: safeJsonParse(user.bio_links, {}),
    SupportedStarCreator: user.supported_star_creator_code
      ? { GroupId: 1001, NickName: 'Star Creator', Code: user.supported_star_creator_code }
      : null,
    DetectedLocationCountry: user.country || 'US',
    MusicEnabled: true,
    IsMinor: false,
    AdvertisingTrackingEnabled: Boolean(user.advertising_id),
    ParentalConsent: null,
    IsParentAgeValidated: Boolean(user.parent_age_validated ?? 1),
    IsInAppPurchaseAllowed: true,
    EmailRedacted: user.email ? user.email.replace(/^(.).*(@.*)$/, '$1***$2') : '',
    IsNicknameChangeAllowed: true,
    IsOnboardingCompleted: Boolean(user.onboarding_completed),
    InitialAccountBalance: {
      SoftCurrency: 100000,
      HardCurrency: 100000,
      IsAdded: Boolean(Number(user.soft_currency || 0) > 0 || Number(user.hard_currency || 0) > 0)
    },
    UsernameUpdateAvailableOn: null,
    HasDefaultUsername: false,
    HasUpdatedCredentials: true,
    HasPremiumPass: Boolean(user.is_premium ?? 1)
  };
}

export function videoInfoDto(row, { db = null, viewerGroupId = null, req = null } = {}) {
  const b = requestBaseUrl(req);
  const ownerRow = db ? db.prepare('SELECT * FROM users WHERE group_id = ?').get(row.group_id) : null;
  const ownerMainChar =
    db && ownerRow?.main_character_id
      ? db.prepare('SELECT * FROM characters WHERE id = ?').get(ownerRow.main_character_id)
      : null;
  const likedByCurrentUser =
    db && viewerGroupId
      ? Boolean(db.prepare('SELECT 1 FROM video_likes WHERE video_id = ? AND group_id = ?').get(row.id, viewerGroupId))
      : false;
  const owner = ownerRow
    ? groupShortInfo(ownerRow, ownerMainChar)
    : { Id: Number(row.group_id), Nickname: `user_${row.group_id}`, MainCharacterId: null, MainCharacterFiles: [] };
  const fileUrl = row.file_url || `${b}/media/video_${row.id}.mp4`;
  const thumbnailUrl = row.thumbnail_url || `${b}/media/thumb_${row.id}.jpg`;

  return {
    Id: Number(row.id),
    Key: row.upload_id || `video-${row.id}`,
    Version: '1',
    GroupId: Number(row.group_id),
    Size: Number(row.size || 0),
    Duration: Number(row.duration || 5),
    CreatedTime: row.created_at ? `${row.created_at.replace(' ', 'T')}Z` : new Date().toISOString(),
    KPI: {
      VideoId: Number(row.id),
      Likes: Number(row.likes_count || 0),
      Views: Number(row.views_count || 0),
      Comments: Number(row.comments_count || 0),
      Shares: Number(row.shares_count || 0),
      Remixes: Number(row.remixes_count || 0),
      BattlesWon: 0
    },
    LikedByCurrentUser: likedByCurrentUser,
    CharactersCount: 1,
    RemixedFromVideoId: null,
    RemixedFromLevelId: null,
    GroupCreatorScoreBadge: 0,
    Owner: owner,
    OriginalCreator: owner,
    TopListPosition: Number(row.id),
    IsRemixable: Boolean(row.is_remixable),
    IsDeleted: Boolean(row.is_deleted),
    IsPinned: Boolean(row.is_pinned),
    Access: Number(row.access || 0),
    PublishTypeId: 1,
    AllowRemix: Boolean(row.is_remixable),
    AllowComment: true,
    QualityInitial: 1.0,
    TemplateIds: safeJsonParse(row.template_ids, []),
    GeneratedTemplateId: null,
    MainTemplate: null,
    TemplateFromVideo: { AllowFeature: true },
    TaskId: Number(row.task_id || 0),
    TaskName: '',
    IsVotingTask: false,
    BattleResult: null,
    Hashtags: safeJsonParse(row.hashtags, []),
    Mentions: safeJsonParse(row.mentions, []),
    TaggedGroups: safeJsonParse(row.tagged_groups, []),
    NonCharacterTaggedGroups: [],
    Country: 'US',
    Language: 'en',
    Description: row.description || '',
    LevelId: row.level_id ? Number(row.level_id) : null,
    FileUrl: fileUrl,
    ThumbnailUrl: thumbnailUrl,
    SignedFileUrl: fileUrl,
    RedirectUrl: `${b}/video/${row.id}/view`,
    SharingUrl: `${b}/video/watch/v-${row.id}`,
    Links: {
      video: fileUrl,
      thumbnail: thumbnailUrl
    },
    SignedCookies: {}
  };
}

export function crewDto(row, db = null) {
  const members = db
    ? db
        .prepare(
          `SELECT u.* FROM crew_members m
           INNER JOIN users u ON u.group_id = m.group_id
           WHERE m.crew_id = ? AND m.status = 'member'
           ORDER BY m.role_id ASC, m.joined_at ASC`
        )
        .all(row.id)
    : [];
  return {
    Id: Number(row.id),
    Name: row.name,
    Description: row.description || '',
    MessageOfDay: row.message_of_day || '',
    MembersCount: members.length,
    TotalMembersCount: 20,
    TrophyScore: Number(row.trophy_score || 0),
    Files: safeJsonParse(row.files, []),
    IsPublic: Boolean(row.is_public),
    FriendsCount: 0,
    FollowingCount: 0,
    FollowersCount: 0,
    Members: members.map((m) => groupShortInfo(m)),
    LanguageId: Number(row.language_id || 1),
    ChatId: row.chat_id ? Number(row.chat_id) : null
  };
}

export function followRecommendation() {
  // Bridge.Models.ClientServer.Recommendations.FollowRecommendation
  return { Group: null, Reason: 'Personalized', CommonFriends: [] };
}

export function ageQuizResponse({ confirmed = true, runOutOfQuestions = true, questions = [] } = {}) {
  // Bridge.Models.ClientServer.AgeConfirmationQuizResponse
  return { IsAgeConfirmed: confirmed, IsRunOutOfQuestions: runOutOfQuestions, Questions: questions };
}

export function claimPastRewards({ rewardCount = 0, softCurrency = 0, hardCurrency = 0, assets = [] } = {}) {
  // Bridge.Models.ClientServer.Gamification.ClaimPastRewardsResult
  return { RewardCount: rewardCount, SoftCurrency: softCurrency, HardCurrency: hardCurrency, Assets: assets };
}
