import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { characterDto, requestBaseUrl, safeJsonParse } from './models.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_DATA_PATH = path.join(__dirname, 'data', 'frever-open-catalog.json');

function loadFreverOpenCatalog() {
  try {
    if (!fs.existsSync(CATALOG_DATA_PATH)) {
      return { wardrobes: [], bodyAnimations: [], setLocations: [], umaAssets: [] };
    }
    const parsed = JSON.parse(fs.readFileSync(CATALOG_DATA_PATH, 'utf8'));
    return {
      wardrobes: Array.isArray(parsed.wardrobes) ? parsed.wardrobes : [],
      bodyAnimations: Array.isArray(parsed.bodyAnimations) ? parsed.bodyAnimations : [],
      setLocations: Array.isArray(parsed.setLocations) ? parsed.setLocations : [],
      umaAssets: Array.isArray(parsed.umaAssets) ? parsed.umaAssets : []
    };
  } catch {
    return { wardrobes: [], bodyAnimations: [], setLocations: [], umaAssets: [] };
  }
}

const RAW_CATALOG = loadFreverOpenCatalog();

const WARDROBE_ITEMS = RAW_CATALOG.wardrobes.map((w) => ({
  Id: Number(w.Id),
  Name: w.Name,
  GenderId: Number(w.GenderId || 1),
  WardrobeCategoryId: Number(w.WardrobeCategoryId || 1),
  WardrobeSubCategoryIds: Array.isArray(w.WardrobeSubCategoryIds) ? w.WardrobeSubCategoryIds : [101],
  UmaBundleId: Number(w.UmaBundleId || w.Id),
  UmaBundle: {
    Id: Number(w.UmaBundleId || w.Id),
    AssetBundleName: w.Name,
    UmaBundleTypeId: 2,
    GenderIds: Array.isArray(w.CompatibleGenderIds) ? w.CompatibleGenderIds : [1, 2, 3],
    Files: []
  },
  AssetTierId: 1,
  AvailableForBaking: true,
  IsNew: false,
  Files: [],
  CompatibleGenderIds: Array.isArray(w.CompatibleGenderIds) ? w.CompatibleGenderIds : [1, 2, 3],
  SourceRepo: w.SourceRepo || 'frever-open',
  AssetOffer: {
    Id: Number(w.Id),
    Title: w.Name,
    SoftCurrencyPrice: 0,
    HardCurrencyPrice: 0,
    IsPurchased: true
  }
}));

const BASE_BODY_ANIMATIONS = RAW_CATALOG.bodyAnimations.map((a, idx) => ({
  Id: Number(a.Id),
  Name: a.Name,
  BodyAnimationCategoryId: Number(a.BodyAnimationCategoryId || 1),
  BodyAnimationGroupId: 1,
  AssetTierId: 1,
  Looping: Boolean(a.Looping),
  Locomotion: Boolean(a.Locomotion),
  Continous: a.Continous !== undefined ? Boolean(a.Continous) : true,
  HasFaceAnimation: Boolean(a.HasFaceAnimation),
  OrderIndexByCategory: idx + 1,
  SourceRepo: a.SourceRepo || 'frever-open-animation',
  Files: [],
  AssetOffer: null
}));

const BASE_SET_LOCATIONS = RAW_CATALOG.setLocations.map((s) => ({
  Id: Number(s.Id),
  Name: s.Name,
  CategoryId: Number(s.CategoryId || 1),
  SetLocationSubCategoryId: 1,
  AllowPhoto: true,
  AllowVideo: true,
  IsNew: false,
  IsStartPackMember: true,
  SourceRepo: s.SourceRepo || 'frever-open-setlocation',
  Files: [],
  AssetOffer: null,
  CharacterSpawnPosition: [
    {
      Id: Number(s.Id),
      Name: 'Center',
      IsDefault: true,
      MovementTypeId: 1,
      SpawnPositionSpaceSizeId: 2,
      Position: { X: 0, Y: 0, Z: 0 },
      Rotation: { X: 0, Y: 0, Z: 0 },
      Files: []
    }
  ]
}));

const GLOBAL_UMA_BUNDLES = RAW_CATALOG.umaAssets.map((u, idx) => ({
  Id: Number(u.Id || idx + 1),
  Name: u.Name,
  AssetBundleName: u.Name,
  UmaBundleTypeId: 1,
  SourceRepo: u.SourceRepo || 'frever-open-global-uma-assets',
  Files: []
}));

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

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32Uint(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function extensionEnumFor(filename) {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 2;
  if (ext === '.mp4') return 3;
  if (ext === '.txt') return 4;
  if (ext === '.wav') return 5;
  if (ext === '.mp3') return 6;
  if (ext === '.gif') return 7;
  if (ext === '.jpg' || ext === '.jpeg') return 8;
  return 0;
}

function fileInfoDto({ url, name, version = '1', platform = 'Android', fileKind = 0, extension = 0, size = 0, sha256 = '', md5 = '', crc = 0, tags = [] }) {
  return {
    Source: 0,
    Version: String(version),
    File: fileKind,
    Extension: extension,
    Platform: String(platform).toLowerCase() === 'ios' ? 1 : 2,
    UnityVersion: '2022.3',
    AssetManagerVersion: '1',
    Tags: tags.length ? tags : [name],
    Url: url,
    Size: size,
    Hash: sha256,
    Md5: md5,
    Crc: crc
  };
}

export function scanLocalBundles(assetRoot, { baseUrl = '', platform = 'Android', req = null } = {}) {
  const root = assetRoot || path.join(path.dirname(config.dbPath), 'assets');
  const resolvedBase = (baseUrl || requestBaseUrl(req)).replace(/\/+$/, '');
  const manifestsDir = path.join(root, 'manifest');
  const manifestById = new Map();

  if (fs.existsSync(manifestsDir)) {
    for (const file of fs.readdirSync(manifestsDir)) {
      if (!file.endsWith('.json')) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(manifestsDir, file), 'utf8'));
        if (parsed && parsed.id) manifestById.set(String(parsed.id), parsed);
      } catch {}
    }
  }

  const catalogById = new Map();
  for (const entry of readLocalCatalogJson(root)) {
    if (entry && entry.id) catalogById.set(String(entry.id), entry);
  }

  const candidateDirs = [
    { dir: path.join(root, 'bundles', platform), relPrefix: `bundles/${platform}` },
    { dir: path.join(root, 'bundles'), relPrefix: 'bundles', skipSubdirs: true }
  ];

  const seenNames = new Set();
  const items = [];
  let seqId = 1;

  for (const { dir, relPrefix, skipSubdirs } of candidateDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (skipSubdirs) continue;
        continue;
      }
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      const buf = fs.readFileSync(fullPath);
      const manifest = manifestById.get(entry.name) || manifestById.get(path.basename(entry.name, path.extname(entry.name)));
      const cat = catalogById.get(entry.name) || catalogById.get(path.basename(entry.name, path.extname(entry.name)));
      const sha256 = manifest?.hash || createHash('sha256').update(buf).digest('hex');
      const md5 = createHash('md5').update(buf).digest('hex');
      const crc = crc32Uint(buf);
      const relativePath = `${relPrefix}/${entry.name}`;
      const url = `${resolvedBase}/assets/${relativePath.split('/').map(encodeURIComponent).join('/')}`;
      const cleanName = cat?.name || path.basename(entry.name, path.extname(entry.name));
      const key = `${relativePath}`;
      if (seenNames.has(key)) continue;
      seenNames.add(key);

      const id = Number(cat?.numericId || cat?.id || seqId) || seqId;
      seqId += 1;
      const version = String(cat?.version || manifest?.version || '1');
      const info = fileInfoDto({
        url,
        name: cleanName,
        version,
        platform,
        fileKind: 0,
        extension: extensionEnumFor(entry.name),
        size: buf.length,
        sha256,
        md5,
        crc,
        tags: [entry.name, cleanName]
      });

      items.push({
        Id: id,
        Name: cleanName,
        BundleName: entry.name,
        Type: cat?.type || manifest?.type || 'bundle',
        Platform: platform,
        Version: version,
        Url: url,
        FileUrl: url,
        RelativePath: relativePath,
        Size: buf.length,
        Hash: sha256,
        Sha256: sha256,
        Md5: md5,
        Crc: crc,
        Crc32: crc.toString(16).padStart(8, '0'),
        Tags: [entry.name, cleanName],
        Files: [info]
      });
    }
  }

  return items;
}

export function buildAssetBundleIndex(assetRoot, { baseUrl = '', db = null, platform = 'Android', req = null } = {}) {
  const resolvedBase = (baseUrl || requestBaseUrl(req)).replace(/\/+$/, '');
  const items = scanLocalBundles(assetRoot, { baseUrl: resolvedBase, platform, req });

  if (db) {
    try {
      const rows = db.prepare('SELECT * FROM asset_files WHERE platform = ? OR platform = "" ORDER BY id').all(platform);
      for (const row of rows) {
        const url = `${resolvedBase}/storage/${encodeURIComponent(row.storage_key)}`;
        const name = `${row.asset_type}_${row.asset_id}`;
        const existing = items.find((i) => i.Name === name || i.Url === url);
        if (!existing) {
          items.push({
            Id: Number(row.asset_id),
            Name: name,
            BundleName: row.storage_key,
            Type: row.asset_type,
            Platform: row.platform || platform,
            Version: row.version || '1',
            Url: url,
            FileUrl: url,
            RelativePath: `storage/${row.storage_key}`,
            Size: Number(row.size || 0),
            Hash: row.sha256 || '',
            Sha256: row.sha256 || '',
            Md5: row.md5 || '',
            Crc: 0,
            Crc32: '00000000',
            Tags: [row.asset_type, name],
            Files: [
              fileInfoDto({
                url,
                name,
                version: row.version || '1',
                platform: row.platform || platform,
                fileKind: row.file_kind === 'Thumbnail' ? 1 : 0,
                extension: extensionEnumFor(row.storage_key),
                size: Number(row.size || 0),
                sha256: row.sha256 || '',
                md5: row.md5 || '',
                crc: 0,
                tags: [row.asset_type, name]
              })
            ]
          });
        }
      }
    } catch {}
  }

  return {
    Version: '1',
    Platform: platform,
    BaseUrl: `${resolvedBase}/assets/`,
    CdnBaseUrl: `${resolvedBase}/api/Cdn/`,
    GeneratedAt: new Date().toISOString(),
    Count: items.length,
    Items: items,
    AssetBundleIndexItems: items,
    Bundles: items
  };
}

const DEFAULT_WARDROBE_CATEGORIES = [
  {
    Id: 1,
    Name: 'Tops & Jackets',
    SortOrder: 1,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 101, Name: 'Tops & Jackets', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 2,
    Name: 'Pants & Bottoms',
    SortOrder: 2,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 201, Name: 'Pants & Shorts', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 3,
    Name: 'Shoes',
    SortOrder: 3,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 301, Name: 'Shoes', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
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
    Name: 'Glasses',
    SortOrder: 5,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 501, Name: 'Eyewear', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 6,
    Name: 'Skirts',
    SortOrder: 6,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 601, Name: 'Skirts', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 7,
    Name: 'Outfits',
    SortOrder: 7,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 701, Name: 'Full Outfits', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 8,
    Name: 'Headwear',
    SortOrder: 8,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 801, Name: 'Hats & Headwear', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 9,
    Name: 'Jewelry',
    SortOrder: 9,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 901, Name: 'Jewelry', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 10,
    Name: 'Accessories',
    SortOrder: 10,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 1001, Name: 'Accessories', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 11,
    Name: 'Socks',
    SortOrder: 11,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 1,
    Files: [],
    SubCategories: [{ Id: 1101, Name: 'Socks & Tights', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: false }]
  },
  {
    Id: 12,
    Name: 'Makeup',
    SortOrder: 12,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 2,
    Files: [],
    SubCategories: [{ Id: 1201, Name: 'Makeup & Facepaint', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: true }]
  },
  {
    Id: 13,
    Name: 'Body & Face',
    SortOrder: 13,
    HasNew: false,
    HasSubCategoryAll: true,
    WardrobeCategoryTypeId: 2,
    Files: [],
    SubCategories: [{ Id: 1301, Name: 'Features & Skin', SortOrder: 1, HasNew: false, UmaAdjustments: [], HasFreeAssets: true, KeepOnUndressing: true }]
  }
];

export function getWardrobeCategories() {
  return DEFAULT_WARDROBE_CATEGORIES;
}

export function getVoiceFilters() {
  return [
    { Id: 1, Name: 'Natural', DisplayName: 'Natural', VoiceFilterCategoryId: 1, Pitch: 1.0, Files: [] },
    { Id: 2, Name: 'High Pitch', DisplayName: 'High Pitch', VoiceFilterCategoryId: 1, Pitch: 1.35, Files: [] },
    { Id: 3, Name: 'Deep Studio', DisplayName: 'Deep Studio', VoiceFilterCategoryId: 1, Pitch: 0.78, Files: [] },
    { Id: 4, Name: 'Robot', DisplayName: 'Robot', VoiceFilterCategoryId: 1, Pitch: 1.0, Files: [] }
  ];
}

export function buildMetadataPack() {
  return {
    BodyAnimationCategories: [
      { Id: 1, Name: 'Dance', SortOrder: 1, HasNew: false },
      { Id: 2, Name: 'Pose & Idle', SortOrder: 2, HasNew: false },
      { Id: 3, Name: 'Walk & Action', SortOrder: 3, HasNew: false }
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
    GlobalUmaBundles: GLOBAL_UMA_BUNDLES,
    MovementTypes: [
      { Id: 1, Name: 'Idle' },
      { Id: 2, Name: 'Dance' },
      { Id: 3, Name: 'Walk' }
    ],
    OnboardingQuests: [{ Id: 1, Title: 'Welcome to FreverS' }],
    SetLocationCategories: [
      { Id: 1, Name: 'Rooms', SortOrder: 1, HasNew: false },
      { Id: 2, Name: 'Studios & Labs', SortOrder: 2, HasNew: false }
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
    VoiceFilters: getVoiceFilters(),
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
      { Key: 'allow_character_creation', Enabled: true },
      { Key: 'free_premium_store', Enabled: true },
      { Key: 'enable_studio_ragdoll', Enabled: true }
    ]
  };
}

export function buildPreFetchPack(assetRoot = null, req = null) {
  const catalog = readLocalCatalogJson(assetRoot);
  const bundles = assetRoot ? scanLocalBundles(assetRoot, { req }) : [];
  const bundleByName = new Map();
  for (const b of bundles) {
    bundleByName.set(b.Name.toLowerCase(), b.Files);
    bundleByName.set(b.BundleName.toLowerCase(), b.Files);
  }
  const setLocations = [];
  const bodyAnimations = [];
  const umaBundles = [];
  for (const [idx, item] of catalog.entries()) {
    const idName = String(item.id || item.name || '').toLowerCase();
    const files = (Array.isArray(item.files) && item.files.length ? item.files : null) || bundleByName.get(idName) || [];
    const entry = { Id: Number(item.numericId || idx + 100), Files: files };
    if (item.type === 'map' || item.type === 'set_location') setLocations.push(entry);
    else if (item.type === 'animation' || item.type === 'body_animation') bodyAnimations.push(entry);
    else if (item.type === 'wardrobe' || item.type === 'uma') umaBundles.push(entry);
  }
  if (setLocations.length === 0) {
    for (const s of BASE_SET_LOCATIONS) {
      const files = (s.Files && s.Files.length ? s.Files : null) || bundleByName.get(s.Name.toLowerCase()) || [];
      setLocations.push({ Id: s.Id, Files: files });
    }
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

  // Every official FriendFactory asset is unlocked & free locally
  const wardrobes = new Set(getWardrobes().map((w) => w.Id));
  const setLocations = new Set(getSetLocations(assetRoot).map((s) => s.Id));
  const bodyAnimations = new Set(getBodyAnimations(assetRoot).map((a) => a.Id));
  const cameraFilters = new Set(getCameraFilters().map((f) => f.Id));
  const vfxs = new Set(getVfxes().map((v) => v.Id));
  const voiceFilters = new Set(getVoiceFilters().map((v) => v.Id));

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
  if (WARDROBE_ITEMS.length > 0) return WARDROBE_ITEMS;
  return [
    { Id: 1001, Name: 'Classic Tee', GenderId: 1, WardrobeCategoryId: 1, WardrobeSubCategoryIds: [101], UmaBundleId: 1001, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null },
    { Id: 1002, Name: 'Denim Jeans', GenderId: 1, WardrobeCategoryId: 2, WardrobeSubCategoryIds: [201], UmaBundleId: 1002, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null },
    { Id: 1003, Name: 'White Sneakers', GenderId: 1, WardrobeCategoryId: 3, WardrobeSubCategoryIds: [301], UmaBundleId: 1003, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null },
    { Id: 1004, Name: 'Casual Hair', GenderId: 1, WardrobeCategoryId: 4, WardrobeSubCategoryIds: [401], UmaBundleId: 1004, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null },
    { Id: 1005, Name: 'Studio Shades', GenderId: 1, WardrobeCategoryId: 5, WardrobeSubCategoryIds: [501], UmaBundleId: 1005, Files: [], CompatibleGenderIds: [1, 2, 3], AssetOffer: null }
  ];
}

export function getGlobalUmaAssets() {
  return GLOBAL_UMA_BUNDLES;
}

export function getSetLocations(assetRoot = null) {
  const defaults = BASE_SET_LOCATIONS.length > 0
    ? [...BASE_SET_LOCATIONS]
    : [
        { Id: 1, Name: 'Set_SlumberPartyRoom', CategoryId: 1, AllowPhoto: true, AllowVideo: true, IsNew: false, Files: [], CharacterSpawnPosition: [{ Id: 1, Name: 'Center', Position: { X: 0, Y: 0, Z: 0 } }] },
        { Id: 2, Name: 'Set_Laboratory', CategoryId: 2, AllowPhoto: true, AllowVideo: true, IsNew: false, Files: [], CharacterSpawnPosition: [{ Id: 2, Name: 'Center', Position: { X: 0, Y: 0, Z: 0 } }] },
        { Id: 3, Name: 'Set_PreppyBedroom', CategoryId: 1, AllowPhoto: true, AllowVideo: true, IsNew: false, Files: [], CharacterSpawnPosition: [{ Id: 3, Name: 'Center', Position: { X: 0, Y: 0, Z: 0 } }] },
        { Id: 4, Name: 'Set_BohemianBedroom', CategoryId: 1, AllowPhoto: true, AllowVideo: true, IsNew: false, Files: [], CharacterSpawnPosition: [{ Id: 4, Name: 'Center', Position: { X: 0, Y: 0, Z: 0 } }] }
      ];
  const fileNames = readAssetListFile(assetRoot, 'maps.txt');
  const existingNames = new Set(defaults.map((d) => d.Name));
  let nextId = Math.max(...defaults.map((d) => d.Id), 99) + 1;
  for (const name of fileNames) {
    if (!existingNames.has(name)) {
      defaults.push({ Id: nextId++, Name: name, CategoryId: 1, AllowPhoto: true, AllowVideo: true, IsNew: true, Files: [], CharacterSpawnPosition: [{ Id: nextId, Name: 'Center', Position: { X: 0, Y: 0, Z: 0 } }] });
      existingNames.add(name);
    }
  }
  return defaults;
}

export function getBodyAnimations(assetRoot = null) {
  const defaults = BASE_BODY_ANIMATIONS.length > 0
    ? [...BASE_BODY_ANIMATIONS]
    : [
        { Id: 1, Name: 'anim_idle_default', BodyAnimationCategoryId: 2, Looping: true, Locomotion: false, Continous: true, HasFaceAnimation: false, Files: [] },
        { Id: 2, Name: 'anim_dance_hiphop', BodyAnimationCategoryId: 1, Looping: true, Locomotion: false, Continous: true, HasFaceAnimation: false, Files: [] },
        { Id: 3, Name: 'anim_dance_kpop', BodyAnimationCategoryId: 1, Looping: true, Locomotion: false, Continous: true, HasFaceAnimation: false, Files: [] },
        { Id: 4, Name: 'anim_walk_catwalk', BodyAnimationCategoryId: 3, Looping: true, Locomotion: true, Continous: true, HasFaceAnimation: false, Files: [] },
        { Id: 5, Name: 'anim_wave_hello', BodyAnimationCategoryId: 2, Looping: false, Locomotion: false, Continous: false, HasFaceAnimation: true, Files: [] }
      ];
  if (!defaults.some((a) => a.Name === 'anim_ragdoll_fall')) {
    defaults.push({
      Id: 9001,
      Name: 'anim_ragdoll_fall',
      DisplayName: 'Ragdoll Fall',
      BodyAnimationCategoryId: 3,
      BodyAnimationGroupId: 1,
      AssetTierId: 1,
      Looping: false,
      Locomotion: false,
      Continous: false,
      HasFaceAnimation: false,
      IsRagdoll: true,
      OrderIndexByCategory: defaults.length + 1,
      Files: [],
      AssetOffer: null
    });
  }
  const fileNames = readAssetListFile(assetRoot, 'animations.txt');
  const existingNames = new Set(defaults.map((d) => d.Name));
  let nextId = Math.max(...defaults.map((d) => d.Id), 99) + 1;
  for (const name of fileNames) {
    if (!existingNames.has(name)) {
      defaults.push({ Id: nextId++, Name: name, BodyAnimationCategoryId: 1, Looping: true, Locomotion: false, Continous: false, HasFaceAnimation: false, Files: [] });
      existingNames.add(name);
    }
  }
  return defaults;
}

export function getVfxes() {
  return [
    { Id: 1, Name: 'Sparkles', VfxCategoryId: 1, Looping: true, Files: [] },
    { Id: 2, Name: 'Neon Glow', VfxCategoryId: 1, Looping: true, Files: [] },
    { Id: 3, Name: 'Confetti Party', VfxCategoryId: 1, Looping: true, Files: [] }
  ];
}

export function getCameraFilters() {
  return [
    { Id: 1, Name: 'Warm Glow', CameraFilterCategoryId: 1, Files: [] },
    { Id: 2, Name: 'Retro VHS', CameraFilterCategoryId: 2, Files: [] },
    { Id: 3, Name: 'Studio Crisp', CameraFilterCategoryId: 1, Files: [] }
  ];
}

export function getSongs() {
  return [
    { Id: 1, Name: 'Frever Beat', Artist: { Id: 1, Name: 'Frever Studio' }, GenreId: 1, Duration: 30, Files: [] },
    { Id: 2, Name: 'Local Groove', Artist: { Id: 2, Name: 'FreverS' }, GenreId: 2, Duration: 30, Files: [] },
    { Id: 3, Name: 'Neon Stage', Artist: { Id: 1, Name: 'Frever Studio' }, GenreId: 3, Duration: 45, Files: [] }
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
    },
    {
      Id: 2,
      Title: 'Slumber Party Dance',
      TemplateSubCategoryId: 2,
      CharacterCount: 2,
      UsageCount: 0,
      CreatorId: 1001,
      CreatorNickname: 'Star Creator',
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
      XpPayout: 100,
      SoftCurrencyPayout: 5000,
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
      SetLocationSettings: { AllowCreatingNewSetLocation: true },
      RagdollSettings: { AllowRagdollButton: true, EnableStudioRagdoll: true, RagdollAnimationId: 9001 }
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

export function getCurrentSeason(isPremium = true) {
  return {
    Id: 1,
    Title: 'FreverS Free All-Access Pass',
    Description: 'All premium rewards, outfits, Coins & Gems are 100% free on FreverS',
    StartDate: '2024-01-01T00:00:00Z',
    EndDate: '2099-12-31T23:59:59Z',
    PremiumPrice: 0,
    LevelHardCurrencyPrice: 0,
    MarketingScreenshots: [],
    UserSeason: {
      SeasonId: 1,
      IsPremium: Boolean(isPremium),
      Level: 1,
      Xp: 0
    },
    Levels: [
      {
        Id: 1,
        Level: 1,
        XpRequired: 0,
        Rewards: [
          { Id: 1, Level: 1, SoftCurrency: 10000, HardCurrency: 1000, Xp: 0, Title: 'Free Welcome Pack', IsPremium: false, Files: [] },
          { Id: 2, Level: 1, SoftCurrency: 25000, HardCurrency: 5000, Xp: 0, Title: 'Free Premium Pass Bonus', IsPremium: true, Files: [] }
        ]
      },
      {
        Id: 2,
        Level: 2,
        XpRequired: 50,
        Rewards: [
          { Id: 3, Level: 2, SoftCurrency: 10000, HardCurrency: 2500, Xp: 0, Title: 'Studio Pack', IsPremium: false, Files: [] },
          { Id: 4, Level: 2, SoftCurrency: 50000, HardCurrency: 10000, Xp: 0, Title: 'VIP Creator Vault', IsPremium: true, Files: [] }
        ]
      }
    ],
    Quests: [
      { Id: 1, Title: 'Log in locally', Description: 'Connect to FreverS', Xp: 50, SoftCurrency: 5000, HardCurrency: 500, Type: 'Daily', Value: 1, CurrentProgress: 1, IsClaimed: false }
    ]
  };
}

export function getAvailableOffers() {
  return {
    CurrencyExchange: [
      { Id: 1, HardCurrencyRequired: 0, SoftCurrencyGiven: 10000, Title: 'Free 10,000 Coins' },
      { Id: 2, HardCurrencyRequired: 0, SoftCurrencyGiven: 100000, Title: 'Free 100,000 Coins' }
    ],
    InAppProducts: [
      {
        Id: 1,
        Title: 'Free Coin Bag (100,000 Coins)',
        Description: 'Claim 100,000 free Coins locally',
        IsFree: true,
        IsSeasonPass: false,
        ReferencePriceUsdCents: 0,
        AppStoreProductRef: 'frevers.coins.100k',
        PlayMarketProductRef: 'frevers.coins.100k',
        SoftCurrency: 100000,
        HardCurrency: 0,
        Files: []
      },
      {
        Id: 2,
        Title: 'Free Gem Chest (100,000 Gems)',
        Description: 'Claim 100,000 free Gems locally',
        IsFree: true,
        IsSeasonPass: false,
        ReferencePriceUsdCents: 0,
        AppStoreProductRef: 'frevers.gems.100k',
        PlayMarketProductRef: 'frevers.gems.100k',
        SoftCurrency: 0,
        HardCurrency: 100000,
        Files: []
      },
      {
        Id: 3,
        Title: 'Free Season Pass',
        Description: 'Full Season Pass unlocked for $0',
        IsFree: true,
        IsSeasonPass: true,
        ReferencePriceUsdCents: 0,
        AppStoreProductRef: 'frevers.season.pass.free',
        PlayMarketProductRef: 'frevers.season.pass.free',
        SoftCurrency: 50000,
        HardCurrency: 10000,
        Files: []
      }
    ],
    HardCurrencyOffers: [
      { Id: 10, Title: 'Free 10,000 Gems', HardCurrencyGiven: 10000, SoftCurrencyGiven: 0, PriceUsdCents: 0, IsFree: true },
      { Id: 11, Title: 'Free 100,000 Gems + Coins', HardCurrencyGiven: 100000, SoftCurrencyGiven: 100000, PriceUsdCents: 0, IsFree: true }
    ]
  };
}

export function getStoreDeals() {
  const sampleWardrobes = getWardrobes().slice(0, 6);
  return sampleWardrobes.map((w, idx) => ({
    Id: idx + 1,
    AssetOfferId: Number(w.Id),
    Title: w.Name,
    Description: 'Unlocked for $0 on FreverS',
    SoftCurrencyPrice: 0,
    HardCurrencyPrice: 0,
    IsPurchased: true,
    Assets: [{ AssetId: Number(w.Id), AssetType: 'Wardrobe', Title: w.Name }],
    Files: []
  }));
}

export function paginate(items, skip = 0, take = 50) {
  const s = Math.max(0, Number.parseInt(skip, 10) || 0);
  const t = Math.max(1, Math.min(200, Number.parseInt(take, 10) || 50));
  return items.slice(s, s + t);
}

export function parseStorageJson(raw, fallback) {
  return safeJsonParse(raw, fallback);
}

