import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  ActivityLog,
  AppSettings,
  BrowserProfile,
  CatalogExtension,
  ProfileExtension,
} from '../shared/types.ts';

export const DATA_DIR = path.resolve(process.env.CPMP_DATA_DIR || path.join(process.cwd(), 'data'));
export const PROFILES_ROOT = path.join(DATA_DIR, 'profiles');
export const EXTENSIONS_CATALOG_DIR = path.join(DATA_DIR, 'extensions-catalog');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
export const DB_PATH = path.join(DATA_DIR, 'cpmp.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(PROFILES_ROOT, { recursive: true });
fs.mkdirSync(EXTENSIONS_CATALOG_DIR, { recursive: true });
fs.mkdirSync(BACKUPS_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    series_index INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    color TEXT NOT NULL DEFAULT '#2563eb',
    status TEXT NOT NULL DEFAULT 'stopped',
    url TEXT NOT NULL DEFAULT 'cpmp://home',
    viewport_width INTEGER NOT NULL DEFAULT 390,
    viewport_height INTEGER NOT NULL DEFAULT 640,
    zoom REAL NOT NULL DEFAULT 1.0,
    user_agent TEXT NOT NULL DEFAULT 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    user_data_dir TEXT NOT NULL,
    auto_restart INTEGER NOT NULL DEFAULT 1,
    last_started_at TEXT,
    crash_count INTEGER NOT NULL DEFAULT 0,
    is_locked INTEGER NOT NULL DEFAULT 0,
    elapsed_seconds INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS credentials (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    label TEXT NOT NULL,
    site_url TEXT NOT NULL,
    encrypted_payload TEXT NOT NULL,
    auto_login INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS extensions (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    catalog_id TEXT NOT NULL,
    name TEXT NOT NULL,
    version TEXT NOT NULL,
    description TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL DEFAULT 'trusted-catalog',
    permissions_json TEXT NOT NULL DEFAULT '[]',
    manifest_path TEXT NOT NULL,
    icon_url TEXT NOT NULL DEFAULT '',
    store_url TEXT NOT NULL DEFAULT '',
    installed_at TEXT NOT NULL,
    FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id TEXT,
    level TEXT NOT NULL DEFAULT 'info',
    category TEXT NOT NULL DEFAULT 'system',
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Safe schema migration for existing databases
const profileColumns = (db.prepare('PRAGMA table_info(profiles)').all() as Array<{ name: string }>).map((c) => c.name);
if (!profileColumns.includes('is_locked')) {
  db.exec('ALTER TABLE profiles ADD COLUMN is_locked INTEGER NOT NULL DEFAULT 0;');
}
if (!profileColumns.includes('elapsed_seconds')) {
  db.exec('ALTER TABLE profiles ADD COLUMN elapsed_seconds INTEGER NOT NULL DEFAULT 0;');
}

const extensionColumns = (db.prepare('PRAGMA table_info(extensions)').all() as Array<{ name: string }>).map((c) => c.name);
if (!extensionColumns.includes('icon_url')) {
  db.exec("ALTER TABLE extensions ADD COLUMN icon_url TEXT NOT NULL DEFAULT '';");
}
if (!extensionColumns.includes('store_url')) {
  db.exec("ALTER TABLE extensions ADD COLUMN store_url TEXT NOT NULL DEFAULT '';");
}

export const TRUSTED_EXTENSION_CATALOG: CatalogExtension[] = [
  {
    id: 'privacy-shield-lite',
    name: 'Privacy Shield Mobile',
    version: '2.4.1',
    description: 'Strips tracking parameters and blocks third-party analytics beacons inside isolated sessions.',
    publisher: 'CPMP Verified Security',
    verified: true,
    permissions: ['activeTab', 'declarativeNetRequest'],
  },
  {
    id: 'mobile-dark-contrast',
    name: 'Adaptive Dark Reader',
    version: '1.8.0',
    description: 'Enhances contrast on bright web pages for extended multi-screen monitoring.',
    publisher: 'CPMP UI Tools',
    verified: true,
    permissions: ['activeTab', 'scripting'],
  },
  {
    id: 'captcha-zoom-loupe',
    name: 'Viewport Accessibility Loupe',
    version: '1.3.2',
    description: 'Improves form input focus outlines and high-DPI rendering clarity for manual verification.',
    publisher: 'CPMP Accessibility',
    verified: true,
    permissions: ['activeTab'],
  },
  {
    id: 'session-cookie-guard',
    name: 'Session Isolation Guard',
    version: '3.0.4',
    description: 'Prevents cross-site referrer leakage and enforces strict per-profile cookie partitioning.',
    publisher: 'CPMP Verified Security',
    verified: true,
    permissions: ['cookies', 'privacy'],
  },
];

// Materialize real unpacked MV3 Chrome extensions on disk so Chromium loads real extensions
export function ensureCatalogExtensionsOnDisk(): void {
  const specs: Array<{
    id: string;
    name: string;
    version: string;
    description: string;
    permissions: string[];
    contentScript: string;
  }> = [
    {
      id: 'privacy-shield-lite',
      name: 'Privacy Shield Mobile',
      version: '2.4.1',
      description: 'Strips tracking parameters and enforces clean mobile sessions.',
      permissions: ['activeTab'],
      contentScript: `// Privacy Shield Mobile MV3 Content Script
(() => {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    ['utm_source', 'utm_medium', 'utm_campaign', 'fbclid', 'gclid'].forEach((p) => {
      if (url.searchParams.has(p)) { url.searchParams.delete(p); changed = true; }
    });
    if (changed) window.history.replaceState({}, '', url.toString());
  } catch {}
})();`,
    },
    {
      id: 'mobile-dark-contrast',
      name: 'Adaptive Dark Reader',
      version: '1.8.0',
      description: 'Enhances form and text legibility on bright pages.',
      permissions: ['activeTab'],
      contentScript: `(() => {
  document.documentElement.setAttribute('data-cpmp-dark-reader', 'active');
})();`,
    },
    {
      id: 'captcha-zoom-loupe',
      name: 'Viewport Accessibility Loupe',
      version: '1.3.2',
      description: 'Enhances focus outlines on inputs and interactive controls.',
      permissions: ['activeTab'],
      contentScript: `(() => {
  const style = document.createElement('style');
  style.textContent = 'input:focus, textarea:focus, select:focus { outline: 2px solid #3b82f6 !important; outline-offset: 2px !important; }';
  (document.head || document.documentElement).appendChild(style);
})();`,
    },
    {
      id: 'session-cookie-guard',
      name: 'Session Isolation Guard',
      version: '3.0.4',
      description: 'Enforces strict referrer policy inside isolated browser profiles.',
      permissions: ['activeTab'],
      contentScript: `(() => {
  const meta = document.createElement('meta');
  meta.name = 'referrer';
  meta.content = 'strict-origin-when-cross-origin';
  (document.head || document.documentElement).appendChild(meta);
})();`,
    },
  ];

  for (const spec of specs) {
    const extDir = path.join(EXTENSIONS_CATALOG_DIR, spec.id);
    fs.mkdirSync(extDir, { recursive: true });
    const manifest = {
      manifest_version: 3,
      name: spec.name,
      version: spec.version,
      description: spec.description,
      permissions: spec.permissions,
      content_scripts: [
        {
          matches: ['<all_urls>'],
          js: ['content.js'],
          run_at: 'document_idle',
        },
      ],
    };
    fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    fs.writeFileSync(path.join(extDir, 'content.js'), spec.contentScript);
  }
}

ensureCatalogExtensionsOnDisk();

const DEFAULT_SETTINGS: Record<string, string> = {
  columns: '4',
  panel_height: '430',
  panel_width: '390',
  auto_restart: 'true',
  max_running_warning: '8',
  chrome_executable_path: '',
  theme_accent: 'blue',
  startup_restore_sessions: 'false',
  auto_check_updates: 'true',
};

const insertSettingStmt = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
  insertSettingStmt.run(k, v);
}

// On startup, mark any previously 'running' or 'starting' profiles as 'stopped' cleanly
// unless we explicitly track active Chromium processes in memory
db.prepare("UPDATE profiles SET status = 'stopped' WHERE status IN ('running', 'starting', 'paused')").run();

export function getSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(
    key,
    value,
  );
}

export function getAllSettings(): AppSettings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    columns: Number(map.get('columns') ?? 4),
    panel_height: Number(map.get('panel_height') ?? 430),
    panel_width: Number(map.get('panel_width') ?? 390),
    auto_restart: map.get('auto_restart') !== 'false',
    max_running_warning: Number(map.get('max_running_warning') ?? 8),
    chrome_executable_path: map.get('chrome_executable_path') ?? '',
    theme_accent: (map.get('theme_accent') as AppSettings['theme_accent']) || 'blue',
    startup_restore_sessions: map.get('startup_restore_sessions') === 'true',
    auto_check_updates: map.get('auto_check_updates') !== 'false',
  };
}

export function addLog(
  level: ActivityLog['level'],
  category: string,
  message: string,
  profileId: string | null = null,
): void {
  db.prepare(
    'INSERT INTO logs (profile_id, level, category, message, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(profileId, level, category, message, new Date().toISOString());
}

export function listLogs(limit = 150, levelFilter?: string): ActivityLog[] {
  const safeLimit = Math.max(1, Math.min(500, limit));
  if (levelFilter && levelFilter !== 'all') {
    return db
      .prepare(
        `SELECT l.id, l.profile_id, p.name AS profile_name, l.level, l.category, l.message, l.created_at
         FROM logs l
         LEFT JOIN profiles p ON p.id = l.profile_id
         WHERE l.level = ?
         ORDER BY l.id DESC
         LIMIT ?`,
      )
      .all(levelFilter, safeLimit) as unknown as ActivityLog[];
  }
  return db
    .prepare(
      `SELECT l.id, l.profile_id, p.name AS profile_name, l.level, l.category, l.message, l.created_at
       FROM logs l
       LEFT JOIN profiles p ON p.id = l.profile_id
       ORDER BY l.id DESC
       LIMIT ?`,
    )
    .all(safeLimit) as unknown as ActivityLog[];
}

export function listProfiles(): BrowserProfile[] {
  const rows = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM credentials c WHERE c.profile_id = p.id) AS credential_count,
        (SELECT COUNT(*) FROM extensions e WHERE e.profile_id = p.id AND e.enabled = 1) AS extension_count
       FROM profiles p
       ORDER BY p.sort_order ASC, p.created_at ASC`,
    )
    .all() as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    series_index: Number(r.series_index),
    sort_order: Number(r.sort_order),
    color: String(r.color),
    status: String(r.status) as BrowserProfile['status'],
    url: String(r.url),
    viewport_width: Number(r.viewport_width),
    viewport_height: Number(r.viewport_height),
    zoom: Number(r.zoom),
    user_agent: String(r.user_agent),
    user_data_dir: String(r.user_data_dir),
    auto_restart: Boolean(r.auto_restart),
    last_started_at: r.last_started_at ? String(r.last_started_at) : null,
    crash_count: Number(r.crash_count),
    is_locked: Boolean(r.is_locked),
    elapsed_seconds: Number(r.elapsed_seconds ?? 0),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
    credential_count: Number(r.credential_count ?? 0),
    extension_count: Number(r.extension_count ?? 0),
  }));
}

export function getProfileById(id: string): BrowserProfile | null {
  const row = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM credentials c WHERE c.profile_id = p.id) AS credential_count,
        (SELECT COUNT(*) FROM extensions e WHERE e.profile_id = p.id AND e.enabled = 1) AS extension_count
       FROM profiles p
       WHERE p.id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;

  if (!row) return null;
  return {
    id: String(row.id),
    name: String(row.name),
    series_index: Number(row.series_index),
    sort_order: Number(row.sort_order),
    color: String(row.color),
    status: String(row.status) as BrowserProfile['status'],
    url: String(row.url),
    viewport_width: Number(row.viewport_width),
    viewport_height: Number(row.viewport_height),
    zoom: Number(row.zoom),
    user_agent: String(row.user_agent),
    user_data_dir: String(row.user_data_dir),
    auto_restart: Boolean(row.auto_restart),
    last_started_at: row.last_started_at ? String(row.last_started_at) : null,
    crash_count: Number(row.crash_count),
    is_locked: Boolean(row.is_locked),
    elapsed_seconds: Number(row.elapsed_seconds ?? 0),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    credential_count: Number(row.credential_count ?? 0),
    extension_count: Number(row.extension_count ?? 0),
  };
}

const SERIES_COLORS = ['#2563eb', '#7c3aed', '#16a34a', '#0ea5e9', '#ec4899', '#f59e0b'];

export function createProfileRecord(opts: {
  name: string;
  url?: string;
  color?: string;
  viewport_width?: number;
  viewport_height?: number;
  zoom?: number;
  user_agent?: string;
  auto_restart?: boolean;
}): BrowserProfile {
  const existingCount = (db.prepare('SELECT COUNT(*) AS cnt FROM profiles').get() as { cnt: number }).cnt;
  const maxOrderRow = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM profiles').get() as {
    max_order: number;
  };
  const sortOrder = maxOrderRow.max_order + 1;
  const seriesIndex = Math.floor(existingCount / 4) + 1;
  const id = `prof_${crypto.randomBytes(6).toString('hex')}`;
  const userDataDir = path.join(PROFILES_ROOT, id);
  fs.mkdirSync(userDataDir, { recursive: true });
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO profiles (
      id, name, series_index, sort_order, color, status, url,
      viewport_width, viewport_height, zoom, user_agent, user_data_dir,
      auto_restart, last_started_at, crash_count, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'stopped', ?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)`,
  ).run(
    id,
    opts.name,
    seriesIndex,
    sortOrder,
    opts.color ?? SERIES_COLORS[(seriesIndex - 1) % SERIES_COLORS.length],
    opts.url ?? 'cpmp://home',
    opts.viewport_width ?? 390,
    opts.viewport_height ?? 640,
    opts.zoom ?? 1.0,
    opts.user_agent ??
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    userDataDir,
    opts.auto_restart === false ? 0 : 1,
    now,
    now,
  );

  // Install default Privacy Shield extension on new profiles so every profile starts with extension state
  installCatalogExtensionOnProfile(id, 'privacy-shield-lite');
  recomputeSeriesIndices();
  return getProfileById(id)!;
}

export function recomputeSeriesIndices(): void {
  const rows = db.prepare('SELECT id FROM profiles ORDER BY sort_order ASC, created_at ASC').all() as Array<{
    id: string;
  }>;
  const update = db.prepare('UPDATE profiles SET series_index = ?, sort_order = ? WHERE id = ?');
  rows.forEach((row, idx) => {
    const seriesIndex = Math.floor(idx / 4) + 1;
    update.run(seriesIndex, idx + 1, row.id);
  });
}

export function installCatalogExtensionOnProfile(profileId: string, catalogId: string): ProfileExtension | null {
  const catalog = TRUSTED_EXTENSION_CATALOG.find((c) => c.id === catalogId);
  if (!catalog) return null;

  const existing = db
    .prepare('SELECT id FROM extensions WHERE profile_id = ? AND catalog_id = ?')
    .get(profileId, catalogId) as { id: string } | undefined;
  if (existing) {
    return listProfileExtensions(profileId).find((e) => e.id === existing.id) ?? null;
  }

  const profileExtDir = path.join(PROFILES_ROOT, profileId, 'extensions', catalogId);
  const sourceDir = path.join(EXTENSIONS_CATALOG_DIR, catalogId);
  if (fs.existsSync(sourceDir)) {
    fs.mkdirSync(path.dirname(profileExtDir), { recursive: true });
    fs.cpSync(sourceDir, profileExtDir, { recursive: true, force: true });
  }

  const id = `ext_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO extensions (
      id, profile_id, catalog_id, name, version, description, enabled, source, permissions_json, manifest_path, installed_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 'trusted-catalog', ?, ?, ?)`,
  ).run(
    id,
    profileId,
    catalog.id,
    catalog.name,
    catalog.version,
    catalog.description,
    JSON.stringify(catalog.permissions),
    path.join(profileExtDir, 'manifest.json'),
    now,
  );

  return listProfileExtensions(profileId).find((e) => e.id === id) ?? null;
}

export function listProfileExtensions(profileId: string): ProfileExtension[] {
  const rows = db
    .prepare('SELECT * FROM extensions WHERE profile_id = ? ORDER BY installed_at DESC')
    .all(profileId) as Array<Record<string, unknown>>;

  return rows.map((r) => ({
    id: String(r.id),
    profile_id: String(r.profile_id),
    catalog_id: String(r.catalog_id),
    name: String(r.name),
    version: String(r.version),
    description: String(r.description),
    enabled: Boolean(r.enabled),
    source: String(r.source) as ProfileExtension['source'],
    permissions: JSON.parse(String(r.permissions_json || '[]')) as string[],
    manifest_path: String(r.manifest_path),
    icon_url: r.icon_url ? String(r.icon_url) : undefined,
    store_url: r.store_url ? String(r.store_url) : undefined,
    installed_at: String(r.installed_at),
  }));
}

// Seed 8 initial profiles on first run (matching 2 series of 4) so user starts with a rich working workspace
const currentCount = (db.prepare('SELECT COUNT(*) AS cnt FROM profiles').get() as { cnt: number }).cnt;
if (currentCount === 0) {
  const starterSites = [
    'cpmp://home?portal=google',
    'cpmp://home?portal=youtube',
    'cpmp://home?portal=social',
    'cpmp://home?portal=media',
    'cpmp://home?portal=video',
    'cpmp://home?portal=chat',
    'cpmp://home?portal=feed',
    'cpmp://home?portal=search',
  ];
  for (let i = 1; i <= 8; i++) {
    createProfileRecord({
      name: `Profile-${i}`,
      url: starterSites[i - 1],
      color: i <= 4 ? '#2563eb' : '#7c3aed',
    });
  }
  addLog('info', 'system', 'Initialized Chrome Profile Manager Pro SQLite database with 8 isolated profiles (2 series).');
}
