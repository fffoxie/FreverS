import {
  login,
  registerAccount,
  updateTemporaryAccount,
  updateAccount,
  validateLoginInfo,
  validateRegistrationInfo,
  validatePassword,
  suggestNicknames,
  loginWithExternal,
  updateUsername,
  credentialStatus,
  verifyCredential,
  verifyUserCredential,
  addOrUpdateCredentials,
  requestVerification,
  verifyAuthCode,
  registerTemporaryAccount,
  switchAccount,
  listAccounts,
  parentalConsent,
  assignParentEmail,
  verifyParentEmailCode,
  noContentOk
} from './handlers-auth.js';
import {
  versions,
  urls,
  ageQuiz,
  confirmAge,
  emptyArray,
  officialProfile,
  pastRewards,
  currentSeason,
  claimReward,
  buyPremium,
  currentUser,
  updateMe,
  deleteMe,
  profileStatus,
  setOnlineStatus,
  addInitialBalance,
  purchasedAssetsInfo,
  advertisingTracking,
  currentBalance,
  getGroup,
  getGroupsShortInfo,
  getTopProfiles,
  lookupContacts,
  getPublicProfile,
  getGroupInvitationCode,
  followUser,
  unfollowUser,
  getFollowing,
  getFollowers,
  getFriends,
  getBlockedUsers,
  blockUser,
  unblockUser,
  starCreators,
  startPackMetadata,
  startPackPreFetch,
  startPackDefaultUserAssets,
  bakingCharacters,
  moderationWardrobeAvailability,
  moderateText,
  moderateVisual,
  moderationReasons,
  questsList,
  legacyPurchaseOffers,
  inAppPurchaseOffers,
  exchangeHardCurrency,
  completeInAppPurchase,
  getDeals,
  purchaseDeal,
  getTaskList,
  getTaskById,
  getTaskNextAvailableTime,
  getTaskVotingCount,
  getTemplateList,
  getTemplateById,
  renameTemplate,
  getEditorSettingsHandler,
  getEmotionsHandler,
  getEmotionAssetsHandler,
  getCountryListHandler,
  getCountryByIsoHandler,
  getCrewLanguagesHandler,
  getLocalizationHandler,
  getTopChartHandler,
  getTopChartSongHandler,
  signMusicUrlHandler,
  getSocialActionsHandler,
  getMyCreatorCodeHandler,
  getMyCreatorSupportersCount,
  useCreatorCodeHandler,
  deleteCreatorCodeHandler,
  getMyInvitationCodeHandler,
  getInviteeRewardHandler,
  storeInvitationCodeHandler,
  useInvitationCodeHandler,
  assetMaps,
  assetAnimations
} from './handlers-data.js';
import {
  getMyCharacters,
  getFriendsCharacters,
  getPublicCharacters,
  getStarCharacters,
  getStyleCharacters,
  getCharacterById,
  getCharactersByIds,
  saveCharacter,
  updateCharacterFiles,
  renameCharacter,
  deleteCharacter,
  getOutfitList,
  getOutfitById,
  saveOutfit,
  saveOutfits,
  updateOutfitSaveMethod,
  deleteOutfit,
  getLevelDrafts,
  getLevelShortInfo,
  getLevelFullInfo,
  saveLevel,
  updateLevelDescription,
  updateLevelEvents,
  markLevelDeleted,
  restoreLevelDeleted,
  getWardrobeById,
  getWardrobeList,
  getWardrobesByNames,
  getWardrobesByIds,
  getWardrobeCategoriesByGender,
  getSetLocationById,
  getSetLocationList,
  getSetLocationBackgrounds,
  getBodyAnimationList,
  getBodyAnimationByIds,
  getBodyAnimationById,
  getVfxList,
  getCameraFilterList,
  getVoiceFilterList,
  getVoiceFilterById,
  getSongList,
  getSongById,
  getUserSounds,
  getUserSoundById,
  saveUserSound,
  patchUserSound,
  getSoundsCombo,
  getFavoriteSounds,
  addFavoriteSound,
  removeFavoriteSound,
  getRandomScene,
  getStorageFileByKey,
  initFileUpload,
  handleStorageUpload,
  handleStorageDownload,
  getPreUploadingUrl,
  getPreConversionUrl,
  saveAssetUploadedFile,
  getAssetBundleIndex,
  getAssetFile,
  getCdnAsset,
  getAssetServerConfigs
} from './handlers-assets.js';
import {
  getTrendingVideos,
  getFypVideos,
  getFeaturedVideos,
  getMyVideos,
  getMyFriendsVideos,
  getMyFollowingVideos,
  getGroupVideos,
  getGroupTaskVideos,
  getTaskVideos,
  getTemplateVideos,
  getSoundVideos,
  getHashtagVideos,
  getTaggedVideos,
  getVideoRemixes,
  getVideoInfo,
  getVideoPlayerUrl,
  getVideoViewInfo,
  getVideoSharingInfo,
  addVideoShare,
  videoViewPage,
  initVideoUpload,
  completeVideoUpload,
  initTranscodingUpload,
  completeTranscoding,
  checkTemplateNameHandler,
  recordVideoViews,
  likeVideo,
  unlikeVideo,
  updateVideoAccess,
  patchVideo,
  pinVideo,
  deleteVideo,
  deleteVideoByLevel,
  getComments,
  getCommentById,
  getPinnedComments,
  getWhoCommented,
  addComment,
  likeComment,
  pinComment,
  reportVideo,
  getCreatePageContent,
  getCreatePageRow,
  getHashtags,
  getVideosForRating,
  rateVideo,
  getBattles,
  getBattleResult,
  isBattleRewardClaimed,
  voteBattle,
  crewsList,
  getCrewById,
  getCrewMembersTopList,
  getMyCrewChat,
  createCrew,
  updateCrew,
  joinCrew,
  leaveCrew,
  validateCrewName,
  updateCrewMessageOfDay,
  crewNoContent,
  crewEmptyList,
  getMyChats,
  getChatById,
  getPrivateChatByGroupId,
  getChatMessages,
  getUnreadMessagesCount,
  createChat,
  updateChat,
  inviteChatMembers,
  sendMessage,
  sendMessageToGroups,
  likeChatMessage,
  muteChat,
  deleteChatMessage,
  leaveChat,
  getMyNotifications,
  markNotificationsAsRead
} from './handlers-video.js';

function withApiAliases(paths) {
  const out = new Set();
  for (const p of paths) {
    out.add(p);
    if (p.startsWith('/api/')) {
      out.add(p.slice(4));
    } else if (!p.startsWith('/auth/') && !p.startsWith('/connect/') && !p.startsWith('/health') && !p.startsWith('/storage')) {
      out.add(`/api${p}`);
    }
  }
  return [...out];
}

function compilePattern(pattern) {
  const paramNames = [];
  const regexBody = pattern
    .split('/')
    .map((segment) => {
      if (segment === '*') {
        paramNames.push('wildcard');
        return '(.*)';
      }
      if (segment.startsWith(':')) {
        paramNames.push(segment.slice(1));
        return '([^/]+)';
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  return { regex: new RegExp(`^${regexBody}$`, 'i'), paramNames };
}

/**
 * Route table combining FreverS existing routes and the full FriendFactory/frever-open-backend
 * AuthServer, ClientService, Video, Chat, and Notification endpoints.
 */
export const endpoints = [
  // --- Health & Compatibility ---
  {
    id: 'health',
    method: 'GET',
    paths: ['/health', '/healthz', '/api/health', '/ping', '/api/ping'],
    handler: () => ({ body: { status: 'ok', service: 'frevers', version: '0.1.0' } }),
    description: 'Local health / reachability probe'
  },
  {
    id: 'supported-versions',
    method: 'GET',
    paths: ['/api/Client/SupportedVersions', '/Client/SupportedVersions', '/api/client/SupportedVersions'],
    handler: versions,
    description: 'Startup version compatibility check (CompatibilityService)'
  },
  {
    id: 'client-urls',
    method: 'GET',
    paths: ['/api/client/urls', '/Client/urls', '/auth/api/client/urls', '/api/api/client/urls', '/auth/api/api/client/urls'],
    handler: urls,
    description: 'Service host list (AuthService.GetServicesUrls)'
  },
  {
    id: 'client-urls-post',
    method: 'POST',
    paths: ['/api/client/urls', '/Client/urls', '/auth/api/client/urls'],
    handler: urls,
    description: 'POST variant of the service host list'
  },

  // --- AuthServer & Account ---
  {
    id: 'token',
    method: 'POST',
    paths: [
      '/connect/token',
      '/auth/connect/token',
      '/api/connect/token',
      '/api/auth/connect/token',
      '/4.0.5/connect/token',
      '/auth/4.0.5/connect/token',
      '/api/4.0.5/connect/token'
    ],
    handler: login,
    description: 'OAuth password / refresh_token grant (AuthService.LogInAsync / RenewToken)'
  },
  {
    id: 'register-account',
    method: 'POST',
    paths: ['/Account/Register', '/auth/Account/Register', '/api/Account/Register'],
    handler: registerAccount,
    description: 'Register a new user account'
  },
  {
    id: 'register-temporary-account',
    method: 'POST',
    paths: ['/Account/RegisterTemporaryAccount', '/auth/Account/RegisterTemporaryAccount', '/api/Account/RegisterTemporaryAccount'],
    handler: registerTemporaryAccount,
    description: 'Register temporary/alt account (AuthService.RegisterTemporaryAccount)'
  },
  {
    id: 'switch-account',
    method: 'POST',
    paths: ['/Account/Switch', '/auth/Account/Switch', '/api/Account/Switch', '/api/account/switch'],
    handler: switchAccount,
    description: 'Switch active local account/alt and issue fresh tokens'
  },
  {
    id: 'list-accounts',
    method: 'GET',
    paths: ['/Account/List', '/auth/Account/List', '/api/Account/List', '/api/account/list'],
    handler: listAccounts,
    description: 'List local admin accounts and active account'
  },
  {
    id: 'update-temporary-account',
    method: 'POST',
    paths: ['/Account/UpdateTemporaryAccount', '/auth/Account/UpdateTemporaryAccount', '/api/Account/UpdateTemporaryAccount'],
    handler: updateTemporaryAccount,
    description: 'Upgrade temporary guest account'
  },
  {
    id: 'update-account',
    method: 'PUT',
    paths: ['/Account/Update', '/auth/Account/Update', '/api/Account/Update'],
    handler: updateAccount,
    description: 'Update account details'
  },
  {
    id: 'validate-login-info',
    method: 'POST',
    paths: ['/Account/ValidateLoginInfo', '/auth/Account/ValidateLoginInfo', '/api/Account/ValidateLoginInfo'],
    handler: validateLoginInfo,
    description: 'Validate login credentials'
  },
  {
    id: 'validate-registration-info',
    method: 'POST',
    paths: ['/Account/ValidateRegistrationInfo', '/auth/Account/ValidateRegistrationInfo', '/api/Account/ValidateRegistrationInfo'],
    handler: validateRegistrationInfo,
    description: 'Validate registration credentials'
  },
  {
    id: 'validate-password',
    method: 'POST',
    paths: [
      '/Account/ValidatePassword',
      '/Account/ValidatePasswordStrength',
      '/auth/Account/ValidatePassword',
      '/auth/Account/ValidatePasswordStrength',
      '/api/Account/ValidatePassword'
    ],
    handler: validatePassword,
    description: 'Validate password strength'
  },
  {
    id: 'suggest-nicknames',
    method: 'POST',
    paths: ['/Account/SuggestNicknames', '/auth/Account/SuggestNicknames', '/api/Account/SuggestNicknames'],
    handler: suggestNicknames,
    description: 'Generate suggested nicknames'
  },
  {
    id: 'suggest-nicknames-get',
    method: 'GET',
    paths: ['/Account/SuggestNicknames', '/auth/Account/SuggestNicknames', '/api/Account/SuggestNicknames'],
    handler: suggestNicknames,
    description: 'Generate suggested nicknames (GET alias)'
  },
  {
    id: 'login-external',
    method: 'POST',
    paths: ['/Account/LoginWithGoogle', '/Account/LoginWithApple', '/auth/Account/LoginWithGoogle', '/auth/Account/LoginWithApple'],
    handler: loginWithExternal,
    description: 'Local external login stub'
  },
  {
    id: 'store-email-apple',
    method: 'POST',
    paths: ['/Account/StoreEmailForAppleId', '/auth/Account/StoreEmailForAppleId'],
    handler: noContentOk,
    description: 'Store email for Apple ID'
  },
  {
    id: 'check-parent-email-bound',
    method: 'GET',
    paths: ['/account/CheckIfParentEmailBound', '/auth/account/CheckIfParentEmailBound', '/api/account/CheckIfParentEmailBound'],
    handler: parentalConsent,
    description: 'Check if parent email bound (GET)'
  },
  {
    id: 'check-parent-email-bound-post',
    method: 'POST',
    paths: ['/account/CheckIfParentEmailBound', '/auth/account/CheckIfParentEmailBound', '/api/account/CheckIfParentEmailBound'],
    handler: parentalConsent,
    description: 'Check if parent email bound (POST)'
  },
  {
    id: 'parent-email-verify',
    method: 'POST',
    paths: ['/Account/VerifyParentEmail', '/Account/VerifyMyAccountEmail', '/Account/ConfigureParentalConsent', '/auth/Account/VerifyParentEmail', '/auth/Account/VerifyMyAccountEmail', '/auth/Account/ConfigureParentalConsent'],
    handler: noContentOk,
    description: 'Parental consent / email verification'
  },
  {
    id: 'parent-email-assign',
    method: 'POST',
    paths: ['/Account/AssignParentEmail', '/auth/Account/AssignParentEmail'],
    handler: assignParentEmail,
    description: 'Assign parent email'
  },
  {
    id: 'parent-email-code-verify',
    method: 'POST',
    paths: ['/Account/VerifyMyAccountEmailCode', '/auth/Account/VerifyMyAccountEmailCode'],
    handler: verifyParentEmailCode,
    description: 'Verify parent email code'
  },
  {
    id: 'parent-consent-revoke',
    method: 'DELETE',
    paths: ['/Account/RevokeParentConsent', '/auth/Account/RevokeParentConsent'],
    handler: noContentOk,
    description: 'Revoke parental consent'
  },
  {
    id: 'verify-email',
    method: 'POST',
    paths: ['/api/verify-email', '/api/email/send', '/api/phone-number/send'],
    handler: requestVerification,
    description: 'E-mail / phone verification request'
  },
  {
    id: 'verify-phone-number',
    method: 'POST',
    paths: ['/api/verify-phone-number'],
    handler: requestVerification,
    description: 'Phone verification request (AuthService.RequestPhoneNumberVerificationCode)'
  },
  {
    id: 'verify-auth-code',
    method: 'POST',
    paths: ['/api/email/verify', '/api/phone-number/verify'],
    handler: verifyAuthCode,
    description: 'Verify email or phone code'
  },
  {
    id: 'credential-status',
    method: 'GET',
    paths: ['/api/credential/status', '/auth/api/credential/status'],
    handler: credentialStatus,
    description: 'Get user credential status'
  },
  {
    id: 'credential-verify',
    method: 'POST',
    paths: ['/api/credential/verify', '/auth/api/credential/verify'],
    handler: verifyCredential,
    description: 'Verify user credential'
  },
  {
    id: 'credential-verify-user',
    method: 'POST',
    paths: ['/api/credential/verify/user', '/auth/api/credential/verify/user'],
    handler: verifyUserCredential,
    description: 'Verify user credential details'
  },
  {
    id: 'credential-add',
    method: 'POST',
    paths: ['/api/credential', '/auth/api/credential'],
    handler: addOrUpdateCredentials,
    description: 'Add credentials'
  },
  {
    id: 'credential-update',
    method: 'PUT',
    paths: ['/api/credential', '/auth/api/credential'],
    handler: addOrUpdateCredentials,
    description: 'Update credentials'
  },
  {
    id: 'update-username',
    method: 'POST',
    paths: ['/api/credential/username', '/api/credential/username/v2', '/auth/api/credential/username'],
    handler: updateUsername,
    description: 'Change username (AuthService.UpdateUsername)'
  },
  {
    id: 'update-username-put',
    method: 'PUT',
    paths: ['/api/credential/username'],
    handler: updateUsername,
    description: 'Change username, PUT variant'
  },
  {
    id: 'age-quiz',
    method: 'GET',
    paths: ['/auth/age-confirmation/quiz', '/api/auth/age-confirmation/quiz'],
    handler: ageQuiz,
    description: 'Age-confirmation quiz (AgeControlService.GetAgeConfirmationQuestions)'
  },
  {
    id: 'age-quiz-post',
    method: 'POST',
    paths: ['/auth/age-confirmation/quiz', '/api/auth/age-confirmation/quiz'],
    handler: confirmAge,
    description: 'Submit age answers (AgeControlService.ConfirmAgeWithAnswers)'
  },
  {
    id: 'age-quiz-status',
    method: 'GET',
    paths: ['/auth/age-confirmation/quiz/status', '/api/auth/age-confirmation/quiz/status'],
    handler: ageQuiz,
    description: 'Age-confirmation status (AgeControlService.GetQuizStatus)'
  },

  // --- StartPack (Protobuf + JSON negotiated) ---
  {
    id: 'start-pack-metadata',
    method: 'GET',
    paths: withApiAliases(['/api/start-pack/metadata']),
    handler: startPackMetadata,
    description: 'StartPack MetadataPack (Protobuf/JSON)'
  },
  {
    id: 'start-pack-pre-fetch',
    method: 'GET',
    paths: withApiAliases(['/api/start-pack/pre-fetch']),
    handler: startPackPreFetch,
    description: 'StartPack PreFetchPack (Protobuf/JSON)'
  },
  {
    id: 'start-pack-default-user-assets',
    method: 'GET',
    paths: withApiAliases(['/api/start-pack/default-user-assets']),
    handler: startPackDefaultUserAssets,
    description: 'StartPack DefaultUserAssets (Protobuf/JSON)'
  },

  // --- MyProfile & Social ---
  { id: 'me', method: 'GET', paths: withApiAliases(['/api/me']), handler: currentUser, description: 'Current user profile (MyProfile)' },
  { id: 'me-put', method: 'PUT', paths: withApiAliases(['/api/me']), handler: updateMe, description: 'Update current user profile' },
  { id: 'me-patch', method: 'PATCH', paths: withApiAliases(['/api/me']), handler: updateMe, description: 'Patch current user profile' },
  { id: 'me-delete', method: 'DELETE', paths: withApiAliases(['/api/me']), handler: deleteMe, description: 'Delete account stub' },
  { id: 'me-status', method: 'POST', paths: withApiAliases(['/api/me/status']), handler: profileStatus, description: 'Check profile block status' },
  { id: 'me-status-online', method: 'POST', paths: withApiAliases(['/api/me/status/online']), handler: setOnlineStatus, description: 'Set user online status' },
  { id: 'me-purchased-assets', method: 'GET', paths: withApiAliases(['/api/me/PurchasedAssetsInfo']), handler: purchasedAssetsInfo, description: 'Purchased assets info' },
  { id: 'me-balance', method: 'GET', paths: withApiAliases(['/api/me/balance']), handler: currentBalance, description: 'Current user currency balance' },
  { id: 'me-balance-initial', method: 'POST', paths: withApiAliases(['/api/me/balance/initial']), handler: addInitialBalance, description: 'Grant initial starter balance' },
  { id: 'me-ad-tracking-post', method: 'POST', paths: withApiAliases(['/api/me/advertising/tracking/:appsFlyerId']), handler: advertisingTracking, description: 'Set ad tracking id' },
  { id: 'me-ad-tracking-delete', method: 'DELETE', paths: withApiAliases(['/api/me/advertising/tracking']), handler: advertisingTracking, description: 'Delete ad tracking id' },

  { id: 'follow-recommendations', method: 'GET', paths: withApiAliases(['/api/group/follow-recommendations']), handler: emptyArray, description: 'Follow recommendations' },
  { id: 'follow-back-recommendations', method: 'GET', paths: withApiAliases(['/api/group/follow-back-recommendations']), handler: emptyArray, description: 'Follow back recommendations' },
  { id: 'start-to-follow-recommendations', method: 'GET', paths: withApiAliases(['/api/group/start-to-follow-recommendations']), handler: emptyArray, description: 'Start-to-follow recommendations' },
  { id: 'frever-official', method: 'GET', paths: withApiAliases(['/api/group/frever-official']), handler: officialProfile, description: 'Frever Official profile' },
  { id: 'star-creators', method: 'GET', paths: ['/group/star-creators-in-your-country', '/api/group/star-creators-in-your-country', '/group/public/group/star-creators-in-your-country'], handler: starCreators, description: 'Star creators list' },
  { id: 'group-top', method: 'GET', paths: withApiAliases(['/api/group/top']), handler: getTopProfiles, description: 'Top / search user profiles' },
  { id: 'group-lookup', method: 'POST', paths: withApiAliases(['/api/group/lookup']), handler: lookupContacts, description: 'Lookup contacts' },
  { id: 'group-blocked-users', method: 'GET', paths: withApiAliases(['/api/group/blocked-users']), handler: getBlockedUsers, description: 'List blocked users' },
  { id: 'group-block', method: 'POST', paths: withApiAliases(['/api/group/block/:groupId']), handler: blockUser, description: 'Block a user' },
  { id: 'group-unblock', method: 'POST', paths: withApiAliases(['/api/group/unblock/:groupId']), handler: unblockUser, description: 'Unblock a user' },
  { id: 'group-short-info', method: 'POST', paths: withApiAliases(['/api/group']), handler: getGroupsShortInfo, description: 'Get short profile info by group IDs' },
  { id: 'group-public-invite', method: 'GET', paths: withApiAliases(['/api/group/public/:nickname/invitation-code']), handler: getGroupInvitationCode, description: 'Public profile invitation code' },
  { id: 'group-public-profile', method: 'GET', paths: withApiAliases(['/api/group/public/:nickname']), handler: getPublicProfile, description: 'Public profile by nickname' },
  { id: 'group-following', method: 'GET', paths: withApiAliases(['/api/group/:groupId/following']), handler: getFollowing, description: 'List groups followed by user' },
  { id: 'group-followers', method: 'GET', paths: withApiAliases(['/api/group/:groupId/follower']), handler: getFollowers, description: 'List followers of user' },
  { id: 'group-friends', method: 'GET', paths: withApiAliases(['/api/group/:groupId/friends']), handler: getFriends, description: 'List mutual friends' },
  { id: 'group-follow', method: 'POST', paths: withApiAliases(['/api/group/:groupId/follower']), handler: followUser, description: 'Follow a user' },
  { id: 'group-unfollow', method: 'DELETE', paths: withApiAliases(['/api/group/:groupId/follower']), handler: unfollowUser, description: 'Unfollow a user' },
  { id: 'group-profile', method: 'GET', paths: withApiAliases(['/api/group/:id']), handler: getGroup, description: 'Profile by group id or username' },

  // --- Characters & Outfits ---
  { id: 'character-my', method: 'GET', paths: withApiAliases(['/api/character/my']), handler: getMyCharacters, description: 'My characters' },
  { id: 'character-friends', method: 'GET', paths: withApiAliases(['/api/character/friends']), handler: getFriendsCharacters, description: 'Friends characters' },
  { id: 'character-public', method: 'GET', paths: withApiAliases(['/api/character/public']), handler: getPublicCharacters, description: 'Public characters' },
  { id: 'character-stars', method: 'GET', paths: withApiAliases(['/api/character/stars']), handler: getStarCharacters, description: 'Star creator characters' },
  { id: 'character-style', method: 'GET', paths: withApiAliases(['/api/character/style']), handler: getStyleCharacters, description: 'Style preset characters' },
  { id: 'character-by-ids', method: 'POST', paths: withApiAliases(['/api/character/characters']), handler: getCharactersByIds, description: 'Characters full info by IDs' },
  { id: 'character-save', method: 'POST', paths: withApiAliases(['/api/character']), handler: saveCharacter, description: 'Create or update character' },
  { id: 'character-files', method: 'POST', paths: withApiAliases(['/api/character/files']), handler: updateCharacterFiles, description: 'Update character files' },
  { id: 'character-rename', method: 'POST', paths: withApiAliases(['/api/character/:id/name/:name']), handler: renameCharacter, description: 'Rename character' },
  { id: 'character-get', method: 'GET', paths: withApiAliases(['/api/character/:id']), handler: getCharacterById, description: 'Get character full info' },
  { id: 'character-delete', method: 'DELETE', paths: withApiAliases(['/api/character/:id']), handler: deleteCharacter, description: 'Delete character' },

  { id: 'outfit-list', method: 'GET', paths: withApiAliases(['/api/outfit']), handler: getOutfitList, description: 'List outfits' },
  { id: 'outfit-get', method: 'GET', paths: withApiAliases(['/api/outfit/:id']), handler: getOutfitById, description: 'Get outfit full info' },
  { id: 'outfit-save', method: 'POST', paths: withApiAliases(['/api/outfit']), handler: saveOutfit, description: 'Save outfit' },
  { id: 'outfit-save-multi', method: 'POST', paths: withApiAliases(['/api/outfit/multiple']), handler: saveOutfits, description: 'Save multiple outfits' },
  { id: 'outfit-save-method', method: 'POST', paths: withApiAliases(['/api/outfit/:id/save-method/:saveMethod']), handler: updateOutfitSaveMethod, description: 'Update outfit save method' },
  { id: 'outfit-delete', method: 'DELETE', paths: withApiAliases(['/api/outfit/:id']), handler: deleteOutfit, description: 'Delete outfit' },

  // --- Levels ---
  { id: 'level-drafts', method: 'GET', paths: withApiAliases(['/api/level/drafts']), handler: getLevelDrafts, description: 'List level drafts' },
  { id: 'level-video-message', method: 'GET', paths: withApiAliases(['/api/level/video-message']), handler: getLevelFullInfo, description: 'Level info for video message' },
  { id: 'level-remix-get', method: 'GET', paths: withApiAliases(['/api/level/remix/:originalLevelId']), handler: getLevelFullInfo, description: 'Get level for remix' },
  { id: 'level-remix-post', method: 'POST', paths: withApiAliases(['/api/level/remix/:originalLevelId']), handler: saveLevel, description: 'Save remixed level' },
  { id: 'level-description', method: 'POST', paths: withApiAliases(['/api/level/description']), handler: updateLevelDescription, description: 'Update level description' },
  { id: 'level-events-thumbs', method: 'POST', paths: withApiAliases(['/api/level/events/thumbnails', '/api/level/events/camera-animations']), handler: updateLevelEvents, description: 'Update level event files' },
  { id: 'level-purchase', method: 'POST', paths: withApiAliases(['/api/level/:levelId/purchase-level-assets']), handler: noContentOk, description: 'Purchase level assets' },
  { id: 'level-delete', method: 'DELETE', paths: withApiAliases(['/api/level/:id/mark-deleted']), handler: markLevelDeleted, description: 'Mark level deleted' },
  { id: 'level-restore', method: 'POST', paths: withApiAliases(['/api/level/:id/restore-deleted']), handler: restoreLevelDeleted, description: 'Restore deleted level' },
  { id: 'level-short', method: 'GET', paths: withApiAliases(['/api/level/:id/info']), handler: getLevelShortInfo, description: 'Get level short info' },
  { id: 'level-full', method: 'GET', paths: withApiAliases(['/api/level/:id']), handler: getLevelFullInfo, description: 'Get level full info' },
  { id: 'level-save', method: 'POST', paths: withApiAliases(['/api/level']), handler: saveLevel, description: 'Save level' },

  // --- Assets & Storage ---
  { id: 'asset-maps', method: 'GET', paths: ['/assets/maps', '/api/assets/maps'], handler: assetMaps, description: 'List studio maps inventory' },
  { id: 'asset-animations', method: 'GET', paths: ['/assets/animations', '/api/assets/animations'], handler: assetAnimations, description: 'List studio animations inventory' },
  {
    id: 'asset-bundle-index',
    method: 'GET',
    paths: withApiAliases([
      '/api/assets/index',
      '/api/assets/bundle-index',
      '/api/assets/AssetBundleIndex',
      '/api/AssetBundle/index',
      '/api/assets/index/:platform'
    ]),
    handler: getAssetBundleIndex,
    description: 'AssetBundleIndex / AssetBundleIndexList discovery manifest with SHA-256, MD5, CRC32 & FileInfo'
  },
  { id: 'asset-wardrobe-cats', method: 'GET', paths: withApiAliases(['/api/assets/wardrobe/categories/by-gender']), handler: getWardrobeCategoriesByGender, description: 'Wardrobe categories by gender' },
  { id: 'asset-wardrobe-byname', method: 'POST', paths: withApiAliases(['/api/assets/wardrobe/by-name']), handler: getWardrobesByNames, description: 'Wardrobes by name' },
  { id: 'asset-wardrobe-byids', method: 'POST', paths: withApiAliases(['/api/assets/wardrobe/by-ids']), handler: getWardrobesByIds, description: 'Wardrobes by ids' },
  { id: 'asset-wardrobe-list', method: 'POST', paths: withApiAliases(['/api/assets/wardrobe', '/api/assets/wardrobe/my', '/api/assets/wardrobe/my/info']), handler: getWardrobeList, description: 'Filter wardrobes' },
  { id: 'asset-wardrobe-gender', method: 'GET', paths: withApiAliases(['/api/assets/wardrobe/:id/for-gender/:genderId']), handler: getWardrobeById, description: 'Wardrobe by id for gender' },
  { id: 'asset-wardrobe-get', method: 'GET', paths: withApiAliases(['/api/assets/wardrobe/:id']), handler: getWardrobeById, description: 'Wardrobe by id' },
  { id: 'asset-setloc-bg', method: 'GET', paths: withApiAliases(['/api/assets/SetLocation/background', '/api/assets/SetLocation/background-and-settings']), handler: getSetLocationBackgrounds, description: 'SetLocation backgrounds' },
  { id: 'asset-setloc-list', method: 'POST', paths: withApiAliases(['/api/assets/SetLocation', '/api/assets/SetLocation/recommended', '/api/assets/SetLocation/my']), handler: getSetLocationList, description: 'List SetLocations' },
  { id: 'asset-setloc-get', method: 'GET', paths: withApiAliases(['/api/assets/SetLocation/:id']), handler: getSetLocationById, description: 'SetLocation by id' },
  { id: 'asset-anim-byids', method: 'POST', paths: withApiAliases(['/api/assets/BodyAnimation/by-ids']), handler: getBodyAnimationByIds, description: 'BodyAnimations by ids' },
  { id: 'asset-anim-list', method: 'POST', paths: withApiAliases(['/api/assets/BodyAnimation', '/api/assets/BodyAnimation/recommended', '/api/assets/BodyAnimation/my']), handler: getBodyAnimationList, description: 'List BodyAnimations' },
  { id: 'asset-anim-group', method: 'GET', paths: withApiAliases(['/api/assets/BodyAnimation/group/:id']), handler: getBodyAnimationList, description: 'BodyAnimations by group' },
  { id: 'asset-anim-get', method: 'GET', paths: withApiAliases(['/api/assets/BodyAnimation/:id']), handler: getBodyAnimationById, description: 'BodyAnimation by id' },
  { id: 'asset-vfx', method: 'POST', paths: withApiAliases(['/api/assets/vfx', '/api/assets/vfx/my']), handler: getVfxList, description: 'List VFX' },
  { id: 'asset-camfilter', method: 'POST', paths: withApiAliases(['/api/assets/CameraFilter', '/api/assets/CameraFilter/my']), handler: getCameraFilterList, description: 'List CameraFilters' },
  { id: 'asset-voicefilter-list', method: 'POST', paths: withApiAliases(['/api/assets/VoiceFilter', '/api/assets/VoiceFilter/my']), handler: getVoiceFilterList, description: 'List VoiceFilters' },
  { id: 'asset-voicefilter-get', method: 'GET', paths: withApiAliases(['/api/assets/VoiceFilter/:id']), handler: getVoiceFilterById, description: 'VoiceFilter by id' },
  { id: 'asset-song-list', method: 'POST', paths: withApiAliases(['/api/assets/song']), handler: getSongList, description: 'List songs' },
  { id: 'asset-song-promo', method: 'GET', paths: withApiAliases(['/api/assets/promoted-song']), handler: getSongList, description: 'Promoted songs' },
  { id: 'asset-song-get', method: 'GET', paths: withApiAliases(['/api/assets/song/:id', '/api/assets/ExternalSong/:id']), handler: getSongById, description: 'Get song by id' },
  { id: 'asset-usersound-my', method: 'POST', paths: withApiAliases(['/api/assets/UserSound/my']), handler: getUserSounds, description: 'My user sounds' },
  { id: 'asset-usersound-trending', method: 'GET', paths: withApiAliases(['/api/assets/UserSound/trending']), handler: emptyArray, description: 'Trending user sounds' },
  { id: 'asset-usersound-save', method: 'POST', paths: withApiAliases(['/api/assets/UserSound']), handler: saveUserSound, description: 'Save user sound' },
  { id: 'asset-usersound-patch', method: 'PATCH', paths: withApiAliases(['/api/assets/UserSound/:userSoundId']), handler: patchUserSound, description: 'Patch user sound' },
  { id: 'asset-usersound-get', method: 'GET', paths: withApiAliases(['/api/assets/UserSound/:id']), handler: getUserSoundById, description: 'Get user sound by id' },
  { id: 'asset-sounds-combo', method: 'POST', paths: withApiAliases(['/api/assets/sounds']), handler: getSoundsCombo, description: 'Combined sound search' },
  { id: 'asset-fav-sound-get', method: 'GET', paths: withApiAliases(['/api/assets/favorite-sound', '/api/assets/favorite-sound-v2']), handler: getFavoriteSounds, description: 'List favorite sounds' },
  { id: 'asset-fav-sound-add', method: 'POST', paths: withApiAliases(['/api/assets/favorite-sound/:id/:type']), handler: addFavoriteSound, description: 'Add favorite sound' },
  { id: 'asset-fav-sound-del', method: 'DELETE', paths: withApiAliases(['/api/assets/favorite-sound/:id/:type']), handler: removeFavoriteSound, description: 'Remove favorite sound' },
  { id: 'asset-random-scene', method: 'GET', paths: withApiAliases(['/api/assets/random-scene']), handler: getRandomScene, description: 'Get random scene preset' },

  { id: 'storage-file-key', method: 'POST', paths: withApiAliases(['/api/StorageFile']), handler: getStorageFileByKey, description: 'Get local storage file URL by key' },
  { id: 'storage-file-get-key', method: 'GET', paths: ['/api/StorageFile/:key', '/StorageFile/:key'], handler: handleStorageDownload, description: 'Download local storage file by StorageFile key' },
  { id: 'file-upload-init', method: 'POST', paths: withApiAliases(['/api/file/upload']), handler: initFileUpload, description: 'Init local file upload (replaces S3 presigned upload)' },
  { id: 'file-pre-upload', method: 'GET', paths: ['/api/File/PreUploadingUrl', '/File/PreUploadingUrl'], handler: getPreUploadingUrl, description: 'AssetServer pre-uploading URL' },
  { id: 'file-pre-conv', method: 'GET', paths: ['/api/File/PreConversionUrl/:fileExtension', '/File/PreConversionUrl/:fileExtension'], handler: getPreConversionUrl, description: 'AssetServer pre-conversion URL' },
  { id: 'file-save-main', method: 'POST', paths: ['/api/File/:assetType/:id/MainFile/:platform/Save/:uploadId', '/api/File/:assetType/:id/Thumbnail/:resolution/Save/:uploadId'], handler: saveAssetUploadedFile, description: 'AssetServer save main/thumbnail file' },
  { id: 'file-get-main-ver', method: 'GET', paths: ['/api/File/:assetType/:id/MainFile/:platform/:version', '/File/:assetType/:id/MainFile/:platform/:version'], handler: getAssetFile, description: 'AssetServer download main file by version' },
  { id: 'file-get-main', method: 'GET', paths: ['/api/File/:assetType/:id/MainFile/:platform', '/File/:assetType/:id/MainFile/:platform', '/api/File/:assetType/:id/MainFile', '/File/:assetType/:id/MainFile'], handler: getAssetFile, description: 'AssetServer download main file' },
  { id: 'file-get-thumb-ver', method: 'GET', paths: ['/api/File/:assetType/:id/Thumbnail/:resolution/:version', '/File/:assetType/:id/Thumbnail/:resolution/:version'], handler: getAssetFile, description: 'AssetServer download thumbnail by version' },
  { id: 'file-get-thumb', method: 'GET', paths: ['/api/File/:assetType/:id/Thumbnail/:resolution', '/File/:assetType/:id/Thumbnail/:resolution'], handler: getAssetFile, description: 'AssetServer download thumbnail' },
  { id: 'cdn-get', method: 'GET', paths: ['/api/Cdn/*', '/Cdn/*', '/cdn/*'], handler: getCdnAsset, description: 'AssetServer CDN asset delivery with Range & ETag' },
  { id: 'asset-server-configs', method: 'GET', paths: ['/api/Configs', '/Configs'], handler: getAssetServerConfigs, description: 'AssetServer configuration' },
  { id: 'storage-upload-put', method: 'PUT', paths: ['/storage/upload/:key'], handler: handleStorageUpload, description: 'Upload binary file to local storage' },
  { id: 'storage-download-get', method: 'GET', paths: ['/storage/:key', '/transcoding/api/GetResultFile/:key'], handler: handleStorageDownload, description: 'Download file from local storage' },

  // --- Baking & Moderation ---
  { id: 'baking-characters', method: 'GET', paths: withApiAliases(['/api/baking/characters']), handler: bakingCharacters, description: 'Wardrobe and character baking list' },
  { id: 'moderation-wardrobe-availability', method: 'GET', paths: withApiAliases(['/api/moderation/wardrobe/baking/availability']), handler: moderationWardrobeAvailability, description: 'Check wardrobe baking availability' },
  { id: 'moderate-text', method: 'POST', paths: withApiAliases(['/api/moderate/text']), handler: moderateText, description: 'Local text moderation stub' },
  { id: 'moderate-visual', method: 'POST', paths: withApiAliases(['/api/moderate/visual', '/api/moderate/uploaded-visual/:uploadId/:extension']), handler: moderateVisual, description: 'Local visual moderation stub' },
  { id: 'moderation-reasons', method: 'GET', paths: withApiAliases(['/api/moderation/reasons', '/video/report/reasons']), handler: moderationReasons, description: 'List moderation report reasons' },

  // --- Gamification, Quests, Tasks, Templates, IAP, Deals ---
  { id: 'past-rewards', method: 'GET', paths: withApiAliases(['/api/gamification/reward/past']), handler: pastRewards, description: 'SeasonService.ClaimPastRewards' },
  { id: 'past-rewards-post', method: 'POST', paths: withApiAliases(['/api/gamification/reward/past']), handler: pastRewards, description: 'POST SeasonService.ClaimPastRewards' },
  { id: 'current-season', method: 'GET', paths: withApiAliases(['/api/gamification/current-season']), handler: currentSeason, description: 'Current season & quests' },
  { id: 'claim-reward', method: 'POST', paths: withApiAliases(['/api/gamification/reward/daily-quest/:id', '/api/gamification/reward/level/:id', '/api/gamification/reward/season-quest/:id', '/api/gamification/reward/creator-level/:id', '/api/gamification/reward/battle/:id', '/api/gamification/reward/invitee', '/api/gamification/reward/inviter/:id', '/api/gamification/reward/crew/:id', '/api/gamification/reward/onboarding/:id', '/api/gamification/reward/video-rater/:id', '/api/gamification/reward/rated-video/:id']), handler: claimReward, description: 'Claim gamification reward' },
  { id: 'gamification-premium', method: 'PUT', paths: withApiAliases(['/api/gamification/premium']), handler: buyPremium, description: 'Enable season pass locally' },
  { id: 'quests', method: 'GET', paths: ['/quest', '/daily-quest', '/api/quest', '/api/daily-quest'], handler: questsList, description: 'Quests and daily quests' },

  { id: 'iap-offers-legacy', method: 'GET', paths: ['/purchase/in-app-purchase/offers'], handler: legacyPurchaseOffers, description: 'Legacy empty purchase offers stub' },
  { id: 'iap-offers', method: 'GET', paths: ['/api/in-app-purchase/offers', '/in-app-purchase/offers'], handler: inAppPurchaseOffers, description: 'Free In-app purchase offers (0 cost Coins/Gems/Pass)' },
  { id: 'iap-exchange', method: 'POST', paths: withApiAliases(['/api/in-app-purchase/exchange-hard-currency']), handler: exchangeHardCurrency, description: 'Exchange hard currency for soft currency' },
  { id: 'iap-init-complete', method: 'POST', paths: withApiAliases(['/api/in-app-purchase/init', '/api/in-app-purchase/complete', '/api/in-app-purchase/test/refund/:platform/:orderId']), handler: completeInAppPurchase, description: 'Free local IAP purchase completion' },
  { id: 'deals-list', method: 'GET', paths: withApiAliases(['/api/deals']), handler: getDeals, description: 'Free asset store deals' },
  { id: 'deals-buy', method: 'POST', paths: withApiAliases(['/api/deals/season-level', '/api/deals/:assetOfferId']), handler: purchaseDeal, description: 'Claim free deal locally' },

  { id: 'task-voting-count', method: 'GET', paths: withApiAliases(['/api/task/voting/my/count']), handler: getTaskVotingCount, description: 'Joined voting tasks count' },
  { id: 'task-voting-my', method: 'GET', paths: withApiAliases(['/api/task/voting/my']), handler: emptyArray, description: 'Joined voting tasks' },
  { id: 'task-available-time', method: 'GET', paths: withApiAliases(['/api/task/available/time']), handler: getTaskNextAvailableTime, description: 'Next available task time' },
  { id: 'task-trending', method: 'GET', paths: withApiAliases(['/api/task/trending']), handler: getTaskList, description: 'Trending tasks' },
  { id: 'task-level', method: 'GET', paths: withApiAliases(['/api/task/:taskId/level']), handler: getLevelFullInfo, description: 'Task level info' },
  { id: 'task-get', method: 'GET', paths: withApiAliases(['/api/task/:id']), handler: getTaskById, description: 'Task by id' },
  { id: 'task-list', method: 'GET', paths: withApiAliases(['/api/task']), handler: getTaskList, description: 'List tasks' },

  { id: 'template-list', method: 'GET', paths: withApiAliases(['/api/Template', '/api/Template/personal', '/api/Template/trending', '/api/Template/discovery', '/api/Template/on-boarding', '/api/Template/on-boarding/randomized', '/api/Template/trending-challenges']), handler: getTemplateList, description: 'List templates' },
  { id: 'template-my-post', method: 'POST', paths: withApiAliases(['/api/Template/my']), handler: getTemplateList, description: 'List my templates' },
  { id: 'template-check-name', method: 'POST', paths: withApiAliases(['/api/Template/check-name']), handler: checkTemplateNameHandler, description: 'Validate template name' },
  { id: 'template-level', method: 'GET', paths: withApiAliases(['/api/Template/:templateId/level']), handler: getLevelFullInfo, description: 'Template level info' },
  { id: 'template-get', method: 'GET', paths: withApiAliases(['/api/Template/:id']), handler: getTemplateById, description: 'Template by id' },
  { id: 'template-rename', method: 'PUT', paths: withApiAliases(['/api/Template/:templateId']), handler: renameTemplate, description: 'Rename template' },

  { id: 'editor-settings', method: 'GET', paths: withApiAliases(['/api/editor-settings/default', '/api/editor-settings/remix', '/api/editor-settings/by-task/:taskId']), handler: getEditorSettingsHandler, description: 'Editor settings' },
  { id: 'emotions-list', method: 'GET', paths: withApiAliases(['/api/emotion']), handler: getEmotionsHandler, description: 'List emotions' },
  { id: 'emotions-assets', method: 'GET', paths: withApiAliases(['/api/emotion/:emotionId/assets']), handler: getEmotionAssetsHandler, description: 'Assets for emotion' },
  { id: 'countries-list', method: 'GET', paths: withApiAliases(['/api/country']), handler: getCountryListHandler, description: 'List countries' },
  { id: 'country-iso', method: 'GET', paths: withApiAliases(['/api/country/:iso']), handler: getCountryByIsoHandler, description: 'Get country by ISO code' },
  { id: 'crew-languages', method: 'GET', paths: withApiAliases(['/api/language/crew']), handler: getCrewLanguagesHandler, description: 'List crew languages' },
  { id: 'localization-csv', method: 'GET', paths: withApiAliases(['/api/localization/:isoCode/for-start-up', '/api/localization/:isoCode']), handler: getLocalizationHandler, description: 'Localization CSV' },
  { id: 'top-chart', method: 'GET', paths: withApiAliases(['/api/top-chart', '/api/music/search']), handler: getTopChartHandler, description: 'Top chart / music search' },
  { id: 'top-chart-song', method: 'GET', paths: withApiAliases(['/api/top-chart/:externalTrackId', '/api/music/playlist/:id']), handler: getTopChartSongHandler, description: 'Song / playlist by id' },
  { id: 'music-sign-url', method: 'POST', paths: withApiAliases(['/api/MusicProvider/SignUrl']), handler: signMusicUrlHandler, description: 'Sign music URL stub' },
  { id: 'ext-playlists-get', method: 'GET', paths: withApiAliases(['/api/external-playlists/:id']), handler: emptyArray, description: 'External playlist by id' },
  { id: 'ext-playlists-post', method: 'POST', paths: withApiAliases(['/api/external-playlists']), handler: emptyArray, description: 'Filter external playlists' },
  { id: 'social-actions', method: 'GET', paths: withApiAliases(['/api/social-action/personal']), handler: getSocialActionsHandler, description: 'Social action recommendations' },
  { id: 'social-action-complete', method: 'POST', paths: withApiAliases(['/api/social-action/complete/:recommendationId/:actionId']), handler: noContentOk, description: 'Complete social action' },
  { id: 'social-action-cancel', method: 'DELETE', paths: withApiAliases(['/api/social-action/cancel/:recommendationId/:actionId']), handler: noContentOk, description: 'Discard social action' },
  { id: 'creator-code-my', method: 'GET', paths: withApiAliases(['/api/creator-code/my']), handler: getMyCreatorCodeHandler, description: 'My star creator code' },
  { id: 'creator-code-count', method: 'GET', paths: withApiAliases(['/api/creator-code/my/supporters/count']), handler: getMyCreatorSupportersCount, description: 'Supporters count' },
  { id: 'creator-code-use', method: 'POST', paths: withApiAliases(['/api/creator-code/usage/:code']), handler: useCreatorCodeHandler, description: 'Support a star creator' },
  { id: 'creator-code-del', method: 'DELETE', paths: withApiAliases(['/api/creator-code/usage']), handler: deleteCreatorCodeHandler, description: 'Stop supporting star creator' },
  { id: 'invite-code-my', method: 'GET', paths: withApiAliases(['/api/invitation-code/my']), handler: getMyInvitationCodeHandler, description: 'My invitation code' },
  { id: 'invite-code-reward', method: 'GET', paths: withApiAliases(['/api/invitation-code/invitee/reward']), handler: getInviteeRewardHandler, description: 'Invitee reward' },
  { id: 'invite-code-store', method: 'POST', paths: withApiAliases(['/api/invitation-code/my/:code']), handler: storeInvitationCodeHandler, description: 'Store invitation code' },
  { id: 'invite-code-use', method: 'POST', paths: withApiAliases(['/api/invitation-code/usage/:invitationGuid']), handler: useInvitationCodeHandler, description: 'Use invitation code' },

  // --- Crews ---
  { id: 'crew-top', method: 'GET', paths: withApiAliases(['/api/crew/top', '/api/crew']), handler: crewsList, description: 'List / top crews' },
  { id: 'crew-my-chat', method: 'GET', paths: withApiAliases(['/api/crew/my/chat']), handler: getMyCrewChat, description: 'My crew chat' },
  { id: 'crew-invitations', method: 'GET', paths: withApiAliases(['/api/crew/invitations']), handler: crewEmptyList, description: 'My crew invitations' },
  { id: 'crew-create', method: 'POST', paths: withApiAliases(['/api/crew']), handler: createCrew, description: 'Create crew' },
  { id: 'crew-join', method: 'POST', paths: withApiAliases(['/api/crew/join']), handler: joinCrew, description: 'Join crew' },
  { id: 'crew-leave', method: 'POST', paths: withApiAliases(['/api/crew/leave']), handler: leaveCrew, description: 'Leave crew' },
  { id: 'crew-validate', method: 'POST', paths: withApiAliases(['/api/crew/validate']), handler: validateCrewName, description: 'Validate crew name' },
  { id: 'crew-update', method: 'PUT', paths: withApiAliases(['/api/crew/:id']), handler: updateCrew, description: 'Update crew' },
  { id: 'crew-motd', method: 'POST', paths: withApiAliases(['/api/crew/:id/message-of-day']), handler: updateCrewMessageOfDay, description: 'Update crew MOTD' },
  { id: 'crew-members-top', method: 'GET', paths: withApiAliases(['/api/crew/:crewId/members/top-list']), handler: getCrewMembersTopList, description: 'Crew members top list' },
  { id: 'crew-requests', method: 'GET', paths: withApiAliases(['/api/crew/:crewId/requests', '/api/crew/:crewId/invited/groups']), handler: crewEmptyList, description: 'Crew join requests / invites' },
  { id: 'crew-actions', method: 'POST', paths: withApiAliases(['/api/crew/:crewId/invitation/approve', '/api/crew/:crewId/invitation/ignore', '/api/crew/:crewId/request/:groupId/approve', '/api/crew/:crewId/request/:groupId/ignore', '/api/crew/:crewId/invitations', '/api/crew/:crewId/member/:groupId/role/:roleId']), handler: crewNoContent, description: 'Crew membership actions' },
  { id: 'crew-member-del', method: 'DELETE', paths: withApiAliases(['/api/crew/:crewId/member/:groupId']), handler: crewNoContent, description: 'Remove crew member' },
  { id: 'crew-get', method: 'GET', paths: withApiAliases(['/api/crew/:crewId']), handler: getCrewById, description: 'Get crew by id' },

  // --- Chat ---
  { id: 'chat-my', method: 'GET', paths: withApiAliases(['/api/chat/my']), handler: getMyChats, description: 'My chats' },
  { id: 'chat-unread', method: 'GET', paths: withApiAliases(['/api/chat/message/unread/count']), handler: getUnreadMessagesCount, description: 'Unread messages count' },
  { id: 'chat-report-reasons', method: 'GET', paths: withApiAliases(['/api/chat/report/reasons']), handler: moderationReasons, description: 'Chat report reasons' },
  { id: 'chat-private', method: 'GET', paths: withApiAliases(['/api/chat/private/:groupId']), handler: getPrivateChatByGroupId, description: 'Get or create private chat' },
  { id: 'chat-messages-get', method: 'GET', paths: withApiAliases(['/api/chat/:chatId/message']), handler: getChatMessages, description: 'Get chat messages' },
  { id: 'chat-reports-get', method: 'GET', paths: withApiAliases(['/api/chat/:chatId/reports']), handler: emptyArray, description: 'Get chat message reports' },
  { id: 'chat-get', method: 'GET', paths: withApiAliases(['/api/chat/:chatId']), handler: getChatById, description: 'Get chat by id' },
  { id: 'chat-create', method: 'POST', paths: withApiAliases(['/api/chat']), handler: createChat, description: 'Create chat' },
  { id: 'chat-update', method: 'PUT', paths: withApiAliases(['/api/chat/:chatId']), handler: updateChat, description: 'Update chat' },
  { id: 'chat-invites', method: 'POST', paths: withApiAliases(['/api/chat/invites']), handler: inviteChatMembers, description: 'Invite chat members' },
  { id: 'chat-msg-send-groups', method: 'POST', paths: withApiAliases(['/api/chat/message']), handler: sendMessageToGroups, description: 'Send message to groups' },
  { id: 'chat-msg-send', method: 'POST', paths: withApiAliases(['/api/chat/:chatId/message']), handler: sendMessage, description: 'Send chat message' },
  { id: 'chat-msg-like', method: 'POST', paths: withApiAliases(['/api/chat/:chatId/message/:messageId/like']), handler: (ctx) => likeChatMessage(ctx, true), description: 'Like chat message' },
  { id: 'chat-msg-unlike', method: 'DELETE', paths: withApiAliases(['/api/chat/:chatId/message/:messageId/like']), handler: (ctx) => likeChatMessage(ctx, false), description: 'Unlike chat message' },
  { id: 'chat-mute', method: 'POST', paths: withApiAliases(['/api/chat/:chatId/mute/:option']), handler: muteChat, description: 'Mute chat' },
  { id: 'chat-msg-delete', method: 'DELETE', paths: withApiAliases(['/api/chat/:chatId/message/:messageId']), handler: deleteChatMessage, description: 'Delete chat message' },
  { id: 'chat-leave', method: 'DELETE', paths: withApiAliases(['/api/chat/:chatId']), handler: leaveChat, description: 'Leave chat' },

  // --- Notifications ---
  { id: 'notifications-get', method: 'GET', paths: withApiAliases(['/api/notifications']), handler: getMyNotifications, description: 'Get my notifications' },
  { id: 'notifications-read', method: 'PUT', paths: withApiAliases(['/api/notifications/mark-as-read']), handler: markNotificationsAsRead, description: 'Mark notifications as read' },

  // --- Video, CreatePage, Hashtags, Rating, Battles & Transcoding ---
  { id: 'transcoding-upload', method: 'POST', paths: withApiAliases(['/transcoding/upload']), handler: initTranscodingUpload, description: 'Init video transcoding upload' },
  { id: 'transcoding-transcode', method: 'PUT', paths: withApiAliases(['/transcoding/transcode']), handler: completeTranscoding, description: 'Complete video transcoding' },
  { id: 'transcoding-convert', method: 'POST', paths: withApiAliases(['/transcoding/api/Convert']), handler: completeTranscoding, description: 'Convert media file locally' },
  { id: 'video-play', method: 'GET', paths: withApiAliases(['/video/play', '/video/watch/:videoShortGuid']), handler: videoViewPage, description: 'Video web player / share watch page' },
  { id: 'video-share-post', method: 'POST', paths: withApiAliases(['/video/share/:videoShortGuid']), handler: addVideoShare, description: 'Record video share' },
  { id: 'video-trending', method: 'GET', paths: withApiAliases(['/video/trending', '/video/new']), handler: getTrendingVideos, description: 'Trending & new video feed' },
  { id: 'video-fyp', method: 'GET', paths: withApiAliases(['/video/fyp', '/video/fyp-v2']), handler: getFypVideos, description: 'For You Page video feed' },
  { id: 'video-featured', method: 'GET', paths: withApiAliases(['/video/featured']), handler: getFeaturedVideos, description: 'Featured video feed' },
  { id: 'video-my', method: 'GET', paths: withApiAliases(['/video/my-videos']), handler: getMyVideos, description: 'My videos feed' },
  { id: 'video-my-friends', method: 'GET', paths: withApiAliases(['/video/my-friends-videos']), handler: getMyFriendsVideos, description: 'Friends videos feed' },
  { id: 'video-my-following', method: 'GET', paths: withApiAliases(['/video/my-following']), handler: getMyFollowingVideos, description: 'Following videos feed' },
  { id: 'video-by-group-tasks', method: 'GET', paths: withApiAliases(['/video/by-group/:groupId/tasks']), handler: getGroupTaskVideos, description: 'Group task videos feed' },
  { id: 'video-by-group', method: 'GET', paths: withApiAliases(['/video/by-group/:groupId']), handler: getGroupVideos, description: 'Group videos feed' },
  { id: 'video-by-task', method: 'GET', paths: withApiAliases(['/video/by-task/:taskId']), handler: getTaskVideos, description: 'Task videos feed' },
  { id: 'video-by-template', method: 'GET', paths: withApiAliases(['/video/template/:templateId']), handler: getTemplateVideos, description: 'Template videos feed' },
  { id: 'video-by-sound', method: 'GET', paths: withApiAliases(['/video/sound/:soundId/:type']), handler: getSoundVideos, description: 'Sound videos feed' },
  { id: 'video-by-hashtag', method: 'GET', paths: withApiAliases(['/video/hashtag/:hashtagId']), handler: getHashtagVideos, description: 'Hashtag videos feed' },
  { id: 'video-tagged', method: 'GET', paths: withApiAliases(['/video/tagged/:groupId']), handler: getTaggedVideos, description: 'Videos user tagged in' },
  { id: 'video-remixes', method: 'GET', paths: withApiAliases(['/video/:videoId/remixes']), handler: getVideoRemixes, description: 'Remixes of video' },
  { id: 'video-tagged-friends', method: 'GET', paths: withApiAliases(['/video/:videoId/tagged/friends']), handler: emptyArray, description: 'Tagged friends in video' },
  { id: 'video-view-info', method: 'GET', paths: withApiAliases(['/video/:videoId/view']), handler: getVideoViewInfo, description: 'Video view content info' },
  { id: 'video-sharing-info', method: 'GET', paths: withApiAliases(['/video/:videoId/sharing-info']), handler: getVideoSharingInfo, description: 'Video sharing metadata' },
  { id: 'video-view-urls', method: 'GET', paths: withApiAliases(['/video/:videoId/player-url', '/video/:videoId/file-url']), handler: getVideoPlayerUrl, description: 'Video playback URL (plain text)' },
  { id: 'video-comments-root', method: 'GET', paths: withApiAliases(['/video/:videoId/comment/root', '/video/:videoId/comment/thread/:rootCommentKey']), handler: getComments, description: 'Get video comments' },
  { id: 'video-comments-pinned', method: 'GET', paths: withApiAliases(['/video/:videoId/comment/pinned']), handler: getPinnedComments, description: 'Get pinned comments' },
  { id: 'video-comments-who', method: 'GET', paths: withApiAliases(['/video/:videoId/who-commented']), handler: getWhoCommented, description: 'Users who commented' },
  { id: 'video-comments-byid', method: 'GET', paths: withApiAliases(['/video/:videoId/comment/by-id/:commentId']), handler: getCommentById, description: 'Get comment by id' },
  { id: 'video-comment-add', method: 'POST', paths: withApiAliases(['/video/:videoId/comment']), handler: addComment, description: 'Add comment to video' },
  { id: 'video-comment-like', method: 'PUT', paths: withApiAliases(['/video/:videoId/comment/:commentId/like']), handler: (ctx) => likeComment(ctx, true), description: 'Like video comment' },
  { id: 'video-comment-unlike', method: 'DELETE', paths: withApiAliases(['/video/:videoId/comment/:commentId/like']), handler: (ctx) => likeComment(ctx, false), description: 'Unlike video comment' },
  { id: 'video-comment-pin', method: 'PUT', paths: withApiAliases(['/video/:videoId/comment/:commentId/pin']), handler: (ctx) => pinComment(ctx, true), description: 'Pin video comment' },
  { id: 'video-comment-unpin', method: 'DELETE', paths: withApiAliases(['/video/:videoId/comment/:commentId/pin']), handler: (ctx) => pinComment(ctx, false), description: 'Unpin video comment' },
  { id: 'video-upload-init', method: 'POST', paths: withApiAliases(['/video/upload']), handler: initVideoUpload, description: 'Init video upload' },
  { id: 'video-upload-complete', method: 'PUT', paths: withApiAliases(['/video/upload/:uploadId', '/video/upload-non-level/:uploadId', '/video/upload-non-level/:uploadId/ai']), handler: completeVideoUpload, description: 'Complete video upload' },
  { id: 'video-views', method: 'POST', paths: withApiAliases(['/video/views']), handler: recordVideoViews, description: 'Record video views' },
  { id: 'video-like', method: 'POST', paths: withApiAliases(['/video/:videoId/like']), handler: likeVideo, description: 'Like video' },
  { id: 'video-unlike', method: 'POST', paths: withApiAliases(['/video/:videoId/unlike']), handler: unlikeVideo, description: 'Unlike video' },
  { id: 'video-access', method: 'POST', paths: withApiAliases(['/video/:videoId/access']), handler: updateVideoAccess, description: 'Update video access' },
  { id: 'video-patch', method: 'PATCH', paths: withApiAliases(['/video/:videoId']), handler: patchVideo, description: 'Patch video metadata' },
  { id: 'video-pin', method: 'PUT', paths: withApiAliases(['/video/:videoId/pin']), handler: (ctx) => pinVideo(ctx, true), description: 'Pin video' },
  { id: 'video-unpin', method: 'DELETE', paths: withApiAliases(['/video/:videoId/pin']), handler: (ctx) => pinVideo(ctx, false), description: 'Unpin video' },
  { id: 'video-report', method: 'POST', paths: withApiAliases(['/video/:videoId/report']), handler: reportVideo, description: 'Report video' },
  { id: 'video-delete-level', method: 'DELETE', paths: withApiAliases(['/video/level/:levelId']), handler: deleteVideoByLevel, description: 'Delete video by level' },
  { id: 'video-delete', method: 'DELETE', paths: withApiAliases(['/video/:videoId']), handler: deleteVideo, description: 'Delete video' },
  { id: 'video-info', method: 'GET', paths: withApiAliases(['/video/:videoId']), handler: getVideoInfo, description: 'Get video info' },

  { id: 'create-page-content', method: 'GET', paths: withApiAliases(['/create-page/content']), handler: getCreatePageContent, description: 'Create page content' },
  { id: 'create-page-row', method: 'GET', paths: withApiAliases(['/create-page/row/:id/hashtags', '/create-page/row/:id/songs', '/create-page/row/:id/templates', '/create-page/row/:id/videos']), handler: getCreatePageRow, description: 'Create page row items' },
  { id: 'hashtag-all', method: 'GET', paths: withApiAliases(['/hashtag/all']), handler: getHashtags, description: 'All hashtags' },
  { id: 'rating-get', method: 'GET', paths: withApiAliases(['/rating/:raterLevelId']), handler: getVideosForRating, description: 'Videos for rating' },
  { id: 'rating-post', method: 'POST', paths: withApiAliases(['/rating']), handler: rateVideo, description: 'Submit video rating' },
  { id: 'battle-result', method: 'GET', paths: withApiAliases(['/battle/:taskId/result']), handler: getBattleResult, description: 'Battle result' },
  { id: 'battle-reward-claimed', method: 'GET', paths: withApiAliases(['/battle/:taskId/reward/claimed']), handler: isBattleRewardClaimed, description: 'Check battle reward claimed' },
  { id: 'battle-get', method: 'GET', paths: withApiAliases(['/battle/:taskId']), handler: getBattles, description: 'Get battles for task' },
  { id: 'battle-vote', method: 'POST', paths: withApiAliases(['/battle/:taskId/vote']), handler: voteBattle, description: 'Vote in battle' }
];

// Precompute static and parameterized lookup tables
const staticRouteMap = new Map();
const paramRoutes = [];

for (const endpoint of endpoints) {
  for (const candidate of endpoint.paths) {
    if (candidate.includes(':') || candidate.includes('*')) {
      paramRoutes.push({ endpoint, ...compilePattern(candidate) });
    } else {
      const key = `${endpoint.method}:${candidate.toLowerCase()}`;
      if (!staticRouteMap.has(key)) staticRouteMap.set(key, endpoint);
    }
  }
}

export function normalizePath(pathname) {
  let value = pathname.replace(/\/{2,}/g, '/');
  if (value.length > 1) value = value.replace(/\/+$/, '');
  return value;
}

function lookupDirectEndpoint(method, targetPath) {
  const staticHit = staticRouteMap.get(`${method}:${targetPath.toLowerCase()}`);
  if (staticHit) return { endpoint: staticHit, params: {} };

  for (const route of paramRoutes) {
    if (route.endpoint.method !== method) continue;
    const match = route.regex.exec(targetPath);
    if (match) {
      const params = {};
      route.paramNames.forEach((name, idx) => {
        params[name] = decodeURIComponent(match[idx + 1]);
      });
      return { endpoint: route.endpoint, params };
    }
  }
  return null;
}

const BRIDGE_PREFIX_RE = /^\/(?:4\.\d+(?:\.\d+)?|v\d+|auth|client|main|assetmanager|asset-manager|asset|notification|social|video|chat|transcoding)(?=\/)/i;

export function matchEndpoint(method, pathname) {
  const reqPath = normalizePath(pathname);
  const lookupMethod = method === 'HEAD' ? 'GET' : method;

  const direct = lookupDirectEndpoint(lookupMethod, reqPath);
  if (direct) return direct;

  // Handle Frever Bridge client version/service prefixes such as /4.0.5/api/Client/SupportedVersions,
  // /client/api/client/urls, /auth/4.0.5/api/..., or duplicated /api/api/... segments.
  let candidate = reqPath;
  for (let i = 0; i < 3; i += 1) {
    let next = candidate.replace(/^\/api\/api(?=\/)/i, '/api');
    if (next === candidate) {
      next = candidate.replace(BRIDGE_PREFIX_RE, '');
    }
    if (!next || next === candidate) break;
    candidate = next;
    const hit = lookupDirectEndpoint(lookupMethod, candidate);
    if (hit) return hit;
  }

  // The auth base URL could not be reconstructed exactly (auth/<version>).
  // Any POST that ends in /connect/token is the token endpoint.
  if (method === 'POST' && /\/connect\/token$/i.test(reqPath)) {
    return { endpoint: { id: 'token-suffix', handler: login, description: 'Token endpoint (suffix alias)' }, params: {} };
  }
  return null;
}
