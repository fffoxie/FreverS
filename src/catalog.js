import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { characterDto, safeJsonParse } from './models.js';

export function readAssetListFile(assetRoot, filename) {
  const root = assetRoot || path.join(path.dirname(config.dbPath), 'assets');
  const file = path.join(root, filename);
  try {
    if (!fs.existsSync(file)) return [];
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));
  } catch {
    return [];
  }
}

export function readLocalCatalogJson(assetRoot) {
  const root = assetRoot || path.join(path.dirname(config.dbPath), 'assets');
  const file = path.join(root, 'catalog.json');
  try {
    if (!fs.existsSync(file)) return [];
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

const DEFAULT_WARDROBE_CATEGORIES = [
  {
    Id: 1,
    Name: 'Tops',
    SortOrder: 1,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 101, Name: 'T-Shirts', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 2,
    Name: 'Bottoms',
    SortOrder: 2,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 201, Name: 'Pants', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 3,
    Name: 'Shoes',
    SortOrder: 3,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 301, Name: 'Sneakers', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 4,
    Name: 'Hair',
    SortOrder: 4,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 2,
    Files: [],
    SubCategories: [{ Id: 401, Name: 'Hairstyles', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: true }]
  },
  {
    Id: 5,
    Name: 'Accessories',
    SortOrder: 5,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 501, Name: 'Glasses', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  }
];

export function buildMetadataPack() {
  return {
    BodyAnimationCategories: [
      { Id: 1, Name: 'Dance', SortOrder: 1, HasNew: false },
      { Id: 2, Name: 'Pose', SortOrder: 2, HasNew: false },
      { Id: 3, Name: 'Walk', SortOrder: 3, HasNew: false }
    ],
    CameraAnimationTypes: [
      { Id: 1, Name: 'Static' },
      { Id: 2, Name: 'Orbit' },
      { Id: 3, Name: 'Zoom' }
    ],
    CameraCategories: [
      { Id: 1, Name: 'Standard', SortOrder: 1 },
      { Id: 2, Name: 'Dynamic', SortOrder: 2 }
    ],
    CameraFilterCategories: [
      { Id: 1, Name: 'Color', SortOrder: 1 },
      { Id: 2, Name: 'Retro', SortOrder: 2 }
    ],
    CharacterSpawnPositionFormationTypes: [
      { Id: 1, Name: 'Single' },
      { Id: 2, Name: 'Duo' }
    ],
    CreatorBadges: [
      { Id: 1, Name: 'Starter', ScoreRequirement: 0 },
      { Id: 2, Name: 'Creator', ScoreRequirement: 100 }
    ],
    Genders: [
      { Id: 1, Name: 'Female' },
      { Id: 2, Name: 'Male' },
      { Id: 3, Name: 'Non-binary' }
    ],
    Genres: [
      { Id: 1, Name: 'Pop' },
      { Id: 2, Name: 'Hip-Hop' },
      { Id: 3, Name: 'Electronic' }
    ],
    GlobalUmaBundles: [],
    MovementTypes: [
      { Id: 1, Name: 'Idle' },
      { Id: 2, Name: 'Dance' },
      { Id: 3, Name: 'Walk' }
    ],
    OnboardingQuests: [{ Id: 1, Title: 'Welcome to FreverS' }],
    SetLocationCategories: [
      { Id: 1, Name: 'Studios', SortOrder: 1, HasNew: false },
      { Id: 2, Name: 'Rooms', SortOrder: 2, HasNew: false }
    ],
    SpawnPositionSpaceSizes: [
      { Id: 1, Name: 'Small' },
      { Id: 2, Name: 'Medium' },
      { Id: 3, Name: 'Large' }
    ],
    TemplateCategories: [
      { Id: 1, Name: 'Trending', SortOrder: 1 },
      { Id: 2, Name: 'Dance', SortOrder: 2 }
    ],
    UmaAdjustments: [
      { Id: 1, Name: 'Height', SortOrder: 1 },
      { Id: 2, Name: 'HeadSize', SortOrder: 2 }
    ],
    UmaBundleTypes: [
      { Id: 1, Name: 'Global' },
      { Id: 2, Name: 'Wardrobe' }
    ],
    UmaSharedColors: [
      { Id: 1, Name: 'Skin', SharedColorId: 1 },
      { Id: 2, Name: 'Hair', SharedColorId: 2 },
      { Id: 3, Name: 'Eyes', SharedColorId: 3 }
    ],
    UnityAssetTypes: [
      { Id: 1, Name: 'SetLocationBundle' },
      { Id: 2, Name: 'Wardrobe' },
      { Id: 3, Name: 'BodyAnimation' }
    ],
    UnlockCreateTemplateFromVideoOnLevel: 1,
    VfxCategories: [{ Id: 1, Name: 'Particles', SortOrder: 1, HasNew: false }],
    VoiceFilterCategories: [{ Id: 1, Name: 'Effects', SortOrder: 1 }],
    VoiceFilters: [],
    WardrobeCategories: DEFAULT_WARDROBE_CATEGORIES,
    WardrobeCategoryTypes: [
      { Id: 1, Name: 'Clothing' },
      { Id: 2, Name: 'Appearance' }
    ],
    UnlockVideoToFeedOnLevel: 1,
    UnlockCrewCreationOnLevel: 1,
    ThemeCollection: [{ Id: 1, Title: 'Classic Frever' }],
    TemplateFromVideoRestrictionReasons: {},
    CaptionMetadata: { MaxLength: 200 },
    EditorMetadata: {
      CanCreateCharacters: true,
      CanUseCharacters: true,
      SupportsSelfieToAvatar: false
    },
    IntellectualProperty: [{ Id: 1, Name: 'Frever' }],
    Universes: [{ Id: 1, Name: 'Frever Main' }],
    FeatureFlags: [
      { Key: 'allow_local_offline_mode', Enabled: true },
      { Key: 'allow_character_creation', Enabled: true }
    ]
  };
}

export function buildPreFetchPack(assetRoot = null) {
  const catalog = readLocalCatalogJson(assetRoot);
  const setLocations = [];
  const bodyAnimations = [];
  const umaBundles = [];
  for (const [idx, item] of catalog.entries()) {
    const entry = { Id: Number(item.numericId || idx + 100), Files: item.files || [] };
    if (item.type === 'map' || item.type === 'set_location') setLocations.push(entry);
    else if (item.type === 'animation' || item.type === 'body_animation') bodyAnimations.push(entry);
    else if (item.type === 'wardrobe' || item.type === 'uma') umaBundles.push(entry);
  }
  return {
    BodyAnimations: bodyAnimations,
    CameraFilterVariants: [],
    SetLocationBundles: setLocations,
    UmaBundles: umaBundles,
    Vfxs: []
  };
}

export function buildDefaultUserAssets(db, user, assetRoot = null) {
  const chars = user
    ? db.prepare('SELECT * FROM characters WHERE group_id = ? AND is_deleted = 0 ORDER BY id').all(user.group_id)
    : [];
  const purchased = user
    ? db.prepare('SELECT asset_type, asset_id FROM purchased_assets WHERE group_id = ?').all(user.group_id)
    : [];

  const wardrobes = new Set([1001, 1002, 1003, 1004, 1005]);
  const setLocations = new Set(getSetLocations(assetRoot).map((s) => s.Id));
  const bodyAnimations = new Set(getBodyAnimations(assetRoot).map((a) => a.Id));
  const cameraFilters = new Set([1, 2]);
  const vfxs = new Set([1]);
  const voiceFilters = new Set([1]);

  for (const row of purchased) {
    if (row.asset_type === 'wardrobe') wardrobes.add(Number(row.asset_id));
    if (row.asset_type === 'set_location') setLocations.add(Number(row.asset_id));
    if (row.asset_type === 'body_animation') bodyAnimations.add(Number(row.asset_id));
    if (row.asset_type === 'camera_filter') cameraFilters.add(Number(row.asset_id));
    if (row.asset_type === 'vfx') vfxs.add(Number(row.asset_id));
    if (row.asset_type === 'voice_filter') voiceFilters.add(Number(row.asset_id));
  }

  return {
    HasInvitationReward: false,
    MainCharacterId: user?.main_character_id ? Number(user.main_character_id) : chars[0] ? Number(chars[0].id) : null,
    PurchasedAssetsData: {
      BodyAnimations: [...bodyAnimations],
      CameraFilters: [...cameraFilters],
      SetLocations: [...setLocations],
      Vfxs: [...vfxs],
      VoiceFilters: [...voiceFilters],
      Wardrobes: [...wardrobes]
    },
    TemplateEventId: 1,
    TemplateId: 1,
    UserCharacters: chars.map(characterDto),
    OnboardingTemplateId: 1,
    MainCharacterIds: chars.map((c) => Number(c.id))
  };
}

export function getWardrobes() {
  return [
    { Id: 1001, Name: 'Classic Tee', GenderId: 1, WardrobeCategoryId: 1, WardrobeSubCategoryIds: [101], UmaBundleId: 1001, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null },
    { Id: 1002, Name: 'Denim Jeans', GenderId: 1, WardrobeCategoryId: 2, WardrobeSubCategoryIds: [201], UmaBundleId: 1002, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null },
    { Id: 1003, Name: 'White Sneakers', GenderId: 1, WardrobeCategoryId: 3, WardrobeSubCategoryIds: [301], UmaBundleId: 1003, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null },
    { Id: 1004, Name: 'Casual Hair', GenderId: 1, WardrobeCategoryId: 4, WardrobeSubCategoryIds: [401], UmaBundleId: 1004, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null },
    { Id: 1005, Name: 'Studio Shades', GenderId: 1, WardrobeCategoryId: 5, WardrobeSubCategoryIds: [501], UmaBundleId: 1005, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null }
  ];
}

export function getSetLocations(assetRoot = null) {
  const defaults = [
    { Id: 1, Name: 'map_maya_studio', CategoryId: 1, AllowPhoto: true, AllowVideo: true, IsNew: false, Files: [], CharacterSpawnPosition: [{ Id: 1, Name: 'Center', Position: { X: 0, Y: 0, Z: 0 } }] },
    { Id: 2, Name: 'map_main_stage', CategoryId: 1, AllowPhoto: true, AllowVideo: true, IsNew: false, Files: [], CharacterSpawnPosition: [{ Id: 2, Name: 'Stage', Position: { X: 0, Y: 0, Z: 0 } }] },
    { Id: 3, Name: 'map_party_room', CategoryId: 2, AllowPhoto: true, AllowVideo: true, IsNew: false, Files: [], CharacterSpawnPosition: [{ Id: 3, Name: 'Center', Position: { X: 0, Y: 0, Z: 0 } }] },
    { Id: 4, Name: 'map_laboratory', CategoryId: 2, AllowPhoto: true, AllowVideo: true, IsNew: false, Files: [], CharacterSpawnPosition: [{ Id: 4, Name: 'Center', Position: { X: 0, Y: 0, Z: 0 } }] }
  ];
  const fileNames = readAssetListFile(assetRoot, 'maps.txt');
  const existingNames = new Set(defaults.map((d) => d.Name));
  let nextId = 100;
  for (const name of fileNames) {
    if (!existingNames.has(name)) {
      defaults.push({ Id: nextId++, Name: name, CategoryId: 1, AllowPhoto: true, AllowVideo: true, IsNew: true, Files: [], CharacterSpawnPosition: [] });
      existingNames.add(name);
    }
  }
  return defaults;
}

export function getBodyAnimations(assetRoot = null) {
  const defaults = [
    { Id: 1, Name: 'anim_idle_default', BodyAnimationCategoryId: 2, Looping: true, Locomotion: false, Continous: true, HasFaceAnimation: false, Files: [] },
    { Id: 2, Name: 'anim_dance_hiphop', BodyAnimationCategoryId: 1, Looping: true, Locomotion: false, Continous: true, HasFaceAnimation: false, Files: [] },
    { Id: 3, Name: 'anim_dance_kpop', BodyAnimationCategoryId: 1, Looping: true, Locomotion: false, Continous: true, HasFaceAnimation: false, Files: [] },
    { Id: 4, Name: 'anim_walk_catwalk', BodyAnimationCategoryId: 3, Looping: true, Locomotion: true, Continous: true, HasFaceAnimation: false, Files: [] },
    { Id: 5, Name: 'anim_wave_hello', BodyAnimationCategoryId: 2, Looping: false, Locomotion: false, Continous: false, HasFaceAnimation: true, Files: [] }
  ];
  const fileNames = readAssetListFile(assetRoot, 'animations.txt');
  const existingNames = new Set(defaults.map((d) => d.Name));
  let nextId = 100;
  for (const name of fileNames) {
    if (!existingNames.has(name)) {
      defaults.push({ Id: nextId++, Name: name, BodyAnimationCategoryId: 1, Looping: true, Locomotion: false, Continous: false, HasFaceAnimation: false, Files: [] });
      existingNames.add(name);
    }
  }
  return defaults;
}

export function getVfxes() {
  return [{ Id: 1, Name: 'Sparkles', VfxCategoryId: 1, Looping: true, Files: [] }];
}

export function getCameraFilters() {
  return [
    { Id: 1, Name: 'Warm Glow', CameraFilterCategoryId: 1, Files: [] },
    { Id: 2, Name: 'Retro VHS', CameraFilterCategoryId: 2, Files: [] }
  ];
}

export function getSongs() {
  return [
    { Id: 1, Name: 'Frever Beat', Artist: { Id: 1, Name: 'Frever Studio' }, GenreId: 1, Duration: 30, Files: [] },
    { Id: 2, Name: 'Local Groove', Artist: { Id: 2, Name: 'FreverS' }, GenreId: 2, Duration: 30, Files: [] }
  ];
}

export function getTemplates() {
  return [
    {
      Id: 1,
      Title: 'Frever Starter Scene',
      TemplateSubCategoryId: 1,
      CharacterCount: 1,
      UsageCount: 0,
      CreatorId: 1,
      CreatorNickname: 'Frever Official',
      EventId: 1,
      Files: []
    }
  ];
}

export function getTasks() {
  return [
    {
      Id: 1,
      Name: 'First Local Clip',
      Description: 'Create a video on your local FreverS server!',
      TaskType: 0,
      XpPayout: 50,
      SoftCurrencyPayout: 100,
      Deadline: '2099-12-31T23:59:59Z',
      PublishingTime: '2024-01-01T00:00:00Z',
      Files: [],
      LevelId: 1,
      TotalTime: 10
    }
  ];
}

export function getEmotions() {
  return [
    { Id: 1, EmojiCode: '😊', Name: 'Happy', SortOrder: 1 },
    { Id: 2, EmojiCode: '💃', Name: 'Dance', SortOrder: 2 },
    { Id: 3, EmojiCode: '🔥', Name: 'Hype', SortOrder: 3 }
  ];
}

export function getCountries() {
  return [
    { Id: 1, Iso2Code: 'US', Iso3Code: 'USA', DisplayName: 'United States', MobileNumberPrefix: '+1', EnableMusic: true, AvailableForMarketing: true },
    { Id: 2, Iso2Code: 'SE', Iso3Code: 'SWE', DisplayName: 'Sweden', MobileNumberPrefix: '+46', EnableMusic: true, AvailableForMarketing: true },
    { Id: 3, Iso2Code: 'GB', Iso3Code: 'GBR', DisplayName: 'United Kingdom', MobileNumberPrefix: '+44', EnableMusic: true, AvailableForMarketing: true }
  ];
}

export function getCrewLanguages() {
  return [
    { Id: 1, Name: 'English', IsoCode: 'en' },
    { Id: 2, Name: 'Swedish', IsoCode: 'sv' },
    { Id: 3, Name: 'Spanish', IsoCode: 'es' }
  ];
}

export function getLocalizationCsv() {
  return 'Key,en\ncommon_ok,OK\ncommon_cancel,Cancel\napp_name,Frever\n';
}

export function getEditorSettings() {
  return {
    LevelEditorSettings: {
      ShowTemplateButton: true,
      CharacterLimit: 3,
      EventDeletion: { AllowDeletingLastEvent: false },
      MusicSettings: { AllowUserSounds: true, AllowCommercialMusic: true },
      SetLocationSettings: { AllowCreatingNewSetLocation: true }
    },
    PostRecordEditorSettings: {
      VolumeSettings: { AllowEditing: true },
      CameraFilterSettings: { AllowEditing: true },
      VoiceFilterSettings: { AllowEditing: true }
    },
    CharacterEditorSettings: {
      AllowEditing: true,
      FilterSettings: {}
    }
  };
}

export function getCurrentSeason() {
  return {
    Id: 1,
    Title: 'FreverS Revival Season',
    Description: 'Local private server season',
    StartDate: '2024-01-01T00:00:00Z',
    EndDate: '2099-12-31T23:59:59Z',
    PremiumPrice: 0,
    LevelHardCurrencyPrice: 0,
    MarketingScreenshots: [],
    Levels: [
      { Id: 1, Level: 1, XpRequired: 0, Rewards: [{ Id: 1, Level: 1, SoftCurrency: 100, HardCurrency: 10, Xp: 0, Title: 'Starter Reward', IsPremium: false, Files: [] }] }
    ],
    Quests: [
      { Id: 1, Title: 'Log in locally', Description: 'Connect to FreverS', Xp: 50, SoftCurrency: 100, Type: 'Daily', Value: 1, CurrentProgress: 1, IsClaimed: false }
    ]
  };
}

export function paginate(items, skip = 0, take = 50) {
  const s = Math.max(0, Number.parseInt(skip, 10) || 0);
  const t = Math.max(1, Math.min(200, Number.parseInt(take, 10) || 50));
  return items.slice(s, s + t);
}

export function parseStorageJson(raw, fallback) {
  return safeJsonParse(raw, fallback);
}
