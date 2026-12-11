import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import * as archiverNs from 'archiver';
const archiver = (archiverNs as unknown as { default?: typeof archiverNs }).default ?? archiverNs;
import { WebSocketServer } from 'ws';
import {
  DATA_DIR,
  PROFILES_ROOT,
  TRUSTED_EXTENSION_CATALOG,
  addLog,
  createProfileRecord,
  db,
  getAllSettings,
  getProfileById,
  installCatalogExtensionOnProfile,
  listLogs,
  listProfileExtensions,
  listProfiles,
  recomputeSeriesIndices,
  setSetting,
} from './server/db.ts';
import {
  changeMasterPassword,
  deleteCredential,
  getVaultStatus,
  listCredentials,
  lockVault,
  saveCredential,
  setupMasterPassword,
  unlockVault,
  updateCredential,
} from './server/vault.ts';
import {
  detectInstalledChrome,
  importExistingChromeProfiles,
  scanExistingChromeProfiles,
  setCustomChromePath,
} from './server/chromeDetector.ts';
import {
  autoFillProfileCredential,
  clearProfileHistoryData,
  deleteProfileDataOnDisk,
  dispatchBrowserInput,
  getActiveCounts,
  getLastFrame,
  getLiveElapsedSeconds,
  getRuntimeStates,
  navigateProfile,
  pauseProfile,
  restartProfile,
  resumeProfile,
  setManagerServerPort,
  startProfile,
  stopAllProfiles,
  stopProfile,
  subscribeProfileSocket,
  toggleProfileLock,
  unsubscribeSocket,
  updateProfileViewport,
} from './server/chromiumManager.ts';
import type { BrowserProfile } from './shared/types.ts';
import { renderMobileHomeHtml } from './server/mobilePortal.ts';
import { collectSystemTelemetry } from './server/telemetry.ts';
import {
  INSTALLER_EXE_PATH,
  PORTABLE_EXE_PATH,
  getWindowsBuildState,
  startWindowsExeBuild,
} from './server/windowsBuilder.ts';
import {
  installChromeWebStoreExtension,
  searchChromeWebStore,
} from './server/chromeWebStore.ts';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

setManagerServerPort(PORT);

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '5mb' }));

// Hosting Platform Health Check
app.get('/api/health', (_req, res) => {
  const chrome = detectInstalledChrome();
  const counts = getActiveCounts();
  res.json({
    ok: true,
    status: 'healthy',
    uptimeSeconds: Math.round(process.uptime()),
    nodeVersion: process.version,
    chromeFound: chrome.found,
    dataDir: DATA_DIR,
    activeProfiles: counts.running,
  });
});

// Mobile Home Portal served locally inside Chromium profiles
app.get('/api/mobile-home', (req, res) => {
  const profileId = String(req.query.profile || 'default');
  const portal = String(req.query.portal || 'google');
  const profile = getProfileById(profileId);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(
    renderMobileHomeHtml({
      profileId,
      profileName: profile?.name || 'Browser Profile',
      portal,
    }),
  );
});

function enrichProfile(p: BrowserProfile): BrowserProfile {
  const runtime = getRuntimeStates();
  const rt = runtime.get(p.id);
  return {
    ...p,
    status: rt ? rt.status : p.status === 'crashed' ? 'crashed' : 'stopped',
    url: rt?.url || p.url,
    elapsed_seconds: getLiveElapsedSeconds(p.id),
  };
}

// Profiles CRUD & Lifecycle
app.get('/api/profiles', (_req, res) => {
  const profiles = listProfiles().map(enrichProfile);
  res.json({ profiles });
});

app.post('/api/profiles', (req, res) => {
  try {
    const { name, url, color, viewport_width, viewport_height } = req.body || {};
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Profile name is required.' });
    }
    const profile = createProfileRecord({
      name: name.trim().slice(0, 48),
      url: typeof url === 'string' && url.trim() ? url.trim() : 'cpmp://home',
      color: typeof color === 'string' ? color : undefined,
      viewport_width: Number(viewport_width) || 390,
      viewport_height: Number(viewport_height) || 640,
    });
    addLog('info', 'profile', `Created profile "${profile.name}".`, profile.id);
    res.status(201).json({ profile });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/batch', (req, res) => {
  try {
    const rawCount = Number(req.body?.count);
    const count = Math.max(1, Math.min(50, Number.isFinite(rawCount) ? Math.floor(rawCount) : 4));
    const replaceExisting = Boolean(req.body?.replaceExisting);

    if (replaceExisting) {
      const existing = listProfiles();
      for (const p of existing) {
        stopProfile(p.id).catch(() => {});
        deleteProfileDataOnDisk(p.id);
      }
      db.prepare('DELETE FROM profiles').run();
    }

    const existingCount = listProfiles().length;
    const created = [];
    const starterPortals = ['google', 'youtube', 'social', 'media', 'video', 'chat', 'feed', 'search'];
    for (let i = 1; i <= count; i++) {
      const num = existingCount + i;
      const portal = starterPortals[(num - 1) % starterPortals.length];
      const profile = createProfileRecord({
        name: `Profile-${num}`,
        url: `cpmp://home?portal=${portal}`,
      });
      created.push(profile);
    }

    addLog('info', 'batch', `Created ${created.length} isolated browser profiles across ${Math.ceil(listProfiles().length / 4)} series.`);
    res.status(201).json({ created, profiles: listProfiles() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.patch('/api/profiles/:id', (req, res) => {
  try {
    const profile = getProfileById(req.params.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    const { name, color, url, auto_restart, viewport_width, viewport_height, zoom } = req.body || {};
    db.prepare(
      `UPDATE profiles SET
        name = ?, color = ?, url = ?, auto_restart = ?,
        viewport_width = ?, viewport_height = ?, zoom = ?, updated_at = ?
       WHERE id = ?`,
    ).run(
      typeof name === 'string' && name.trim() ? name.trim().slice(0, 48) : profile.name,
      typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : profile.color,
      typeof url === 'string' && url.trim() ? url.trim() : profile.url,
      typeof auto_restart === 'boolean' ? (auto_restart ? 1 : 0) : profile.auto_restart ? 1 : 0,
      Number(viewport_width) || profile.viewport_width,
      Number(viewport_height) || profile.viewport_height,
      Number(zoom) || profile.zoom,
      new Date().toISOString(),
      profile.id,
    );
    addLog('info', 'profile', `Updated settings for "${name || profile.name}".`, profile.id);
    res.json({ profile: getProfileById(profile.id) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.delete('/api/profiles/:id', async (req, res) => {
  try {
    const profile = getProfileById(req.params.id);
    if (!profile) return res.status(404).json({ error: 'Profile not found.' });
    await stopProfile(profile.id);
    db.prepare('DELETE FROM profiles WHERE id = ?').run(profile.id);
    deleteProfileDataOnDisk(profile.id);
    recomputeSeriesIndices();
    addLog('info', 'profile', `Deleted profile "${profile.name}" and wiped isolated directory.`);
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/duplicate', (req, res) => {
  try {
    const source = getProfileById(req.params.id);
    if (!source) return res.status(404).json({ error: 'Profile not found.' });
    const clone = createProfileRecord({
      name: `${source.name} (Copy)`,
      url: source.url,
      color: source.color,
      viewport_width: source.viewport_width,
      viewport_height: source.viewport_height,
      zoom: source.zoom,
      user_agent: source.user_agent,
      auto_restart: source.auto_restart,
    });
    const exts = listProfileExtensions(source.id);
    for (const ext of exts) {
      if (ext.source === 'trusted-catalog') {
        installCatalogExtensionOnProfile(clone.id, ext.catalog_id);
      }
    }
    addLog('info', 'profile', `Duplicated "${source.name}" into "${clone.name}".`, clone.id);
    res.status(201).json({ profile: getProfileById(clone.id) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Single Profile Browser Actions
app.post('/api/profiles/:id/start', async (req, res) => {
  try {
    await startProfile(req.params.id);
    const p = getProfileById(req.params.id);
    res.json({ profile: p ? enrichProfile(p) : null });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/stop', async (req, res) => {
  try {
    await stopProfile(req.params.id);
    const p = getProfileById(req.params.id);
    res.json({ profile: p ? enrichProfile(p) : null });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/pause', async (req, res) => {
  try {
    await pauseProfile(req.params.id);
    const p = getProfileById(req.params.id);
    res.json({ profile: p ? enrichProfile(p) : null });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/resume', async (req, res) => {
  try {
    await resumeProfile(req.params.id);
    const p = getProfileById(req.params.id);
    res.json({ profile: p ? enrichProfile(p) : null });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/lock', async (req, res) => {
  try {
    const desired = typeof req.body?.locked === 'boolean' ? req.body.locked : undefined;
    const profile = await toggleProfileLock(req.params.id, desired);
    res.json({ profile: enrichProfile(profile) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/restart', async (req, res) => {
  try {
    await restartProfile(req.params.id);
    const p = getProfileById(req.params.id);
    res.json({ profile: p ? enrichProfile(p) : null });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/navigate', async (req, res) => {
  try {
    const url = String(req.body?.url || 'cpmp://home');
    const resolved = await navigateProfile(req.params.id, url);
    res.json({ url: resolved });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/viewport', async (req, res) => {
  try {
    const width = Number(req.body?.width) || 390;
    const height = Number(req.body?.height) || 640;
    const zoom = Number(req.body?.zoom) || 1.0;
    await updateProfileViewport(req.params.id, width, height, zoom);
    const p = getProfileById(req.params.id);
    res.json({ profile: p ? enrichProfile(p) : null });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/input', async (req, res) => {
  try {
    await dispatchBrowserInput(req.params.id, req.body);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/profiles/:id/frame', (req, res) => {
  const frame = getLastFrame(req.params.id);
  if (!frame) return res.status(204).end();
  res.json({ data: frame });
});

app.post('/api/profiles/:id/clear-history', async (req, res) => {
  try {
    await clearProfileHistoryData(req.params.id, req.body || { history: true, cache: true, cookies: true, downloads: true, siteData: true });
    res.json({ cleared: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Global Controls
app.post('/api/profiles/global', async (req, res) => {
  try {
    const action = String(req.body?.action || '');
    const profiles = listProfiles();
    const runtime = getRuntimeStates();

    if (action === 'start_all') {
      // Launch sequentially in small batches of 4 to avoid CPU spikes (skip locked profiles)
      const unlocked = profiles.filter((p) => !p.is_locked);
      for (let i = 0; i < unlocked.length; i += 4) {
        const chunk = unlocked.slice(i, i + 4);
        await Promise.all(chunk.map((p) => startProfile(p.id).catch((e) => addLog('error', 'global', (e as Error).message, p.id))));
      }
      addLog('info', 'global', `Started ${unlocked.length} unlocked profiles.`);
    } else if (action === 'stop_all') {
      await stopAllProfiles();
      addLog('info', 'global', 'Stopped all active browser profiles.');
    } else if (action === 'pause_all') {
      for (const p of profiles) {
        if (runtime.get(p.id)?.status === 'running') {
          await pauseProfile(p.id);
        }
      }
      addLog('info', 'global', 'Paused all running browser profiles.');
    } else if (action === 'restart_all') {
      const unlocked = profiles.filter((p) => !p.is_locked);
      const runningIds = unlocked.filter((p) => {
        const st = runtime.get(p.id)?.status;
        return st === 'running' || st === 'paused';
      });
      const targets = runningIds.length > 0 ? runningIds : unlocked;
      for (const p of targets) {
        await restartProfile(p.id).catch((e) => addLog('error', 'global', (e as Error).message, p.id));
      }
      addLog('info', 'global', `Restarted ${targets.length} unlocked browser profiles.`);
    } else if (action === 'refresh_all') {
      for (const p of profiles) {
        if (!p.is_locked && runtime.get(p.id)?.status === 'running') {
          await dispatchBrowserInput(p.id, { type: 'reload' });
        }
      }
      addLog('info', 'global', 'Refreshed all active unlocked browser pages.');
    } else if (action === 'clear_history_all') {
      for (const p of profiles) {
        await clearProfileHistoryData(p.id, {
          history: true,
          cache: true,
          cookies: true,
          downloads: true,
          siteData: true,
        });
      }
      addLog('info', 'global', 'Cleared browsing history, cache, cookies, and site data across all profiles (passwords preserved).');
    } else {
      return res.status(400).json({ error: `Unknown global action: ${action}` });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Encrypted Credential Vault & Master Password
app.get('/api/vault/status', (_req, res) => {
  res.json(getVaultStatus());
});

app.post('/api/vault/setup', (req, res) => {
  try {
    setupMasterPassword(String(req.body?.masterPassword || ''));
    res.json(getVaultStatus());
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/vault/unlock', (req, res) => {
  try {
    const ok = unlockVault(String(req.body?.masterPassword || ''));
    if (!ok) return res.status(401).json({ error: 'Incorrect Master Password.' });
    res.json(getVaultStatus());
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/vault/lock', (_req, res) => {
  lockVault();
  res.json(getVaultStatus());
});

app.post('/api/vault/change-password', (req, res) => {
  try {
    changeMasterPassword(String(req.body?.currentPassword || ''), String(req.body?.newPassword || ''));
    res.json(getVaultStatus());
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/profiles/:id/credentials', (req, res) => {
  try {
    res.json({ credentials: listCredentials(req.params.id), vault: getVaultStatus() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/credentials', (req, res) => {
  try {
    const { label, site_url, username, user_id, password, auto_login } = req.body || {};
    if (!label || !password) {
      return res.status(400).json({ error: 'Label and password are required.' });
    }
    const credential = saveCredential({
      profile_id: req.params.id,
      label: String(label).trim(),
      site_url: String(site_url || '').trim(),
      username: String(username || '').trim(),
      user_id: String(user_id || '').trim(),
      password: String(password),
      auto_login: Boolean(auto_login),
    });
    res.status(201).json({ credential });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.patch('/api/credentials/:credId', (req, res) => {
  try {
    const { label, site_url, username, user_id, password, auto_login } = req.body || {};
    const credential = updateCredential(req.params.credId, {
      label: String(label || '').trim(),
      site_url: String(site_url || '').trim(),
      username: String(username || '').trim(),
      user_id: String(user_id || '').trim(),
      password: password !== undefined ? String(password) : undefined,
      auto_login: Boolean(auto_login),
    });
    res.json({ credential });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/credentials/:credId', (req, res) => {
  deleteCredential(req.params.credId);
  res.json({ deleted: true });
});

app.post('/api/profiles/:id/autofill', async (req, res) => {
  try {
    const { credentialId, submit, confirmed } = req.body || {};
    if (!confirmed) {
      return res.status(400).json({ error: 'Explicit user confirmation is required before filling credentials.' });
    }
    const result = await autoFillProfileCredential(req.params.id, String(credentialId), Boolean(submit));
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Extensions Manager
app.get('/api/extensions/catalog', (_req, res) => {
  res.json({ catalog: TRUSTED_EXTENSION_CATALOG });
});

app.get('/api/extensions/webstore/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ results: [] });
    const results = await searchChromeWebStore(q);
    res.json({ results });
  } catch (err) {
    res.status(502).json({ error: (err as Error).message });
  }
});

app.get('/api/profiles/:id/extensions', (req, res) => {
  res.json({ extensions: listProfileExtensions(req.params.id) });
});

app.post('/api/profiles/:id/extensions/install', (req, res) => {
  try {
    const catalogId = String(req.body?.catalogId || '');
    const ext = installCatalogExtensionOnProfile(req.params.id, catalogId);
    if (!ext) return res.status(404).json({ error: 'Extension not found in trusted catalog.' });
    addLog('info', 'extensions', `Installed "${ext.name}" v${ext.version} on profile.`, req.params.id);
    res.status(201).json({ extension: ext });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/extensions/install-webstore', async (req, res) => {
  try {
    const extensionId = String(req.body?.extensionId || req.body?.url || '').trim();
    if (!extensionId) {
      return res.status(400).json({ error: 'Chrome Web Store extension ID or URL is required.' });
    }
    const ext = await installChromeWebStoreExtension(req.params.id, extensionId, {
      name: typeof req.body?.name === 'string' ? req.body.name : undefined,
      description: typeof req.body?.description === 'string' ? req.body.description : undefined,
      iconUrl: typeof req.body?.iconUrl === 'string' ? req.body.iconUrl : undefined,
      detailUrl: typeof req.body?.detailUrl === 'string' ? req.body.detailUrl : undefined,
    });
    res.status(201).json({ extension: ext });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/profiles/:id/extensions/install-custom', (req, res) => {
  try {
    const { name, version, description, permissions, scriptCode } = req.body || {};
    if (!name || typeof name !== 'string') {
      return res.status(400).json({ error: 'Extension name is required.' });
    }
    const extId = `ext_${crypto.randomBytes(5).toString('hex')}`;
    const safeSlug = extId;
    const extDir = path.join(PROFILES_ROOT, req.params.id, 'extensions', safeSlug);
    fs.mkdirSync(extDir, { recursive: true });
    const permList = Array.isArray(permissions) ? permissions.map(String) : ['activeTab'];
    const manifest = {
      manifest_version: 3,
      name: name.trim(),
      version: String(version || '1.0.0'),
      description: String(description || 'Custom unpacked MV3 extension'),
      permissions: permList,
      content_scripts: [{ matches: ['<all_urls>'], js: ['content.js'], run_at: 'document_idle' }],
    };
    fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    fs.writeFileSync(path.join(extDir, 'content.js'), String(scriptCode || '// Custom extension content script\n'));

    db.prepare(
      `INSERT INTO extensions (id, profile_id, catalog_id, name, version, description, enabled, source, permissions_json, manifest_path, installed_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 'local-unpacked', ?, ?, ?)`,
    ).run(
      extId,
      req.params.id,
      safeSlug,
      manifest.name,
      manifest.version,
      manifest.description,
      JSON.stringify(permList),
      path.join(extDir, 'manifest.json'),
      new Date().toISOString(),
    );
    addLog('info', 'extensions', `Installed custom unpacked extension "${manifest.name}".`, req.params.id);
    res.status(201).json({ extension: listProfileExtensions(req.params.id).find((e) => e.id === extId) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.patch('/api/extensions/:extId', (req, res) => {
  const enabled = req.body?.enabled ? 1 : 0;
  const row = db.prepare('SELECT profile_id, name FROM extensions WHERE id = ?').get(req.params.extId) as
    | { profile_id: string; name: string }
    | undefined;
  if (!row) return res.status(404).json({ error: 'Extension not found.' });
  db.prepare('UPDATE extensions SET enabled = ? WHERE id = ?').run(enabled, req.params.extId);
  addLog('info', 'extensions', `${enabled ? 'Enabled' : 'Disabled'} extension "${row.name}".`, row.profile_id);
  res.json({ ok: true });
});

app.delete('/api/extensions/:extId', (req, res) => {
  const row = db.prepare('SELECT profile_id, name, manifest_path FROM extensions WHERE id = ?').get(req.params.extId) as
    | { profile_id: string; name: string; manifest_path: string }
    | undefined;
  if (!row) return res.status(404).json({ error: 'Extension not found.' });
  db.prepare('DELETE FROM extensions WHERE id = ?').run(req.params.extId);
  const extDir = path.dirname(row.manifest_path);
  if (extDir.startsWith(PROFILES_ROOT + path.sep) && fs.existsSync(extDir)) {
    fs.rmSync(extDir, { recursive: true, force: true });
  }
  addLog('info', 'extensions', `Removed extension "${row.name}".`, row.profile_id);
  res.json({ deleted: true });
});

// Chrome PC Detection & Existing Chrome Profile Import
app.get('/api/chrome/detect', (_req, res) => {
  res.json(detectInstalledChrome());
});

app.post('/api/chrome/set-path', (req, res) => {
  try {
    const info = setCustomChromePath(String(req.body?.executablePath || ''));
    res.json(info);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/chrome/scan-profiles', (req, res) => {
  try {
    const customDir = typeof req.body?.userDataDir === 'string' && req.body.userDataDir.trim() ? req.body.userDataDir.trim() : undefined;
    res.json(scanExistingChromeProfiles(customDir));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/chrome/import-profiles', (req, res) => {
  try {
    const selected = Array.isArray(req.body?.profiles) ? req.body.profiles : [];
    const allowedRoot = typeof req.body?.userDataDir === 'string' && req.body.userDataDir.trim() ? req.body.userDataDir.trim() : undefined;
    const result = importExistingChromeProfiles(selected, allowedRoot);
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// Settings, Logs, Telemetry
app.get('/api/settings', (_req, res) => {
  res.json({ settings: getAllSettings() });
});

app.patch('/api/settings', (req, res) => {
  const allowedKeys = [
    'columns',
    'panel_height',
    'panel_width',
    'auto_restart',
    'max_running_warning',
    'theme_accent',
    'startup_restore_sessions',
    'auto_check_updates',
  ];
  for (const key of allowedKeys) {
    if (req.body && req.body[key] !== undefined) {
      setSetting(key, String(req.body[key]));
    }
  }
  addLog('info', 'settings', 'Saved application settings.');
  res.json({ settings: getAllSettings() });
});

app.get('/api/logs', (req, res) => {
  const level = typeof req.query.level === 'string' ? req.query.level : 'all';
  const limit = Number(req.query.limit) || 150;
  res.json({ logs: listLogs(limit, level) });
});

app.delete('/api/logs', (_req, res) => {
  db.prepare('DELETE FROM logs').run();
  addLog('info', 'system', 'Cleared activity log history.');
  res.json({ cleared: true });
});

app.get('/api/telemetry', (_req, res) => {
  const counts = getActiveCounts();
  res.json(collectSystemTelemetry(counts.running, counts.paused));
});

// Windows EXE Installers & ZIP Download Center
app.get('/api/downloads/status', (_req, res) => {
  const installerExists = fs.existsSync(INSTALLER_EXE_PATH);
  const portableExists = fs.existsSync(PORTABLE_EXE_PATH);
  res.json({
    installer: {
      available: installerExists,
      filename: 'Chrome-Profile-Manager-Pro-Setup-1.0.0.exe',
      sizeBytes: installerExists ? fs.statSync(INSTALLER_EXE_PATH).size : 0,
      url: '/api/downloads/installer.exe',
    },
    portable: {
      available: portableExists,
      filename: 'Chrome-Profile-Manager-Pro-1.0.0-Portable.exe',
      sizeBytes: portableExists ? fs.statSync(PORTABLE_EXE_PATH).size : 0,
      url: '/api/downloads/portable.exe',
    },
    sourceZip: {
      available: true,
      filename: 'Chrome-Profile-Manager-Pro-Source.zip',
      url: '/api/downloads/source.zip',
    },
    backupZip: {
      available: true,
      filename: `CPMP-Backup-${new Date().toISOString().slice(0, 10)}.zip`,
      url: '/api/downloads/backup.zip',
    },
    buildState: getWindowsBuildState(),
  });
});

app.post('/api/downloads/build-windows', (_req, res) => {
  const buildState = startWindowsExeBuild();
  res.json({ buildState });
});

app.get('/api/downloads/chunk', (req, res) => {
  const fileKey = String(req.query.file || '');
  const targetPath =
    fileKey === 'installer'
      ? INSTALLER_EXE_PATH
      : fileKey === 'portable'
        ? PORTABLE_EXE_PATH
        : null;
  if (!targetPath || !fs.existsSync(targetPath)) {
    return res.status(404).json({ error: 'Requested Windows executable is not available.' });
  }
  try {
    const stat = fs.statSync(targetPath);
    const offset = Math.max(0, Math.min(stat.size, Number(req.query.offset) || 0));
    const maxChunk = 8 * 1024 * 1024;
    const requestedLen = Number(req.query.length) || 4 * 1024 * 1024;
    const length = Math.max(0, Math.min(maxChunk, requestedLen, stat.size - offset));
    const buf = Buffer.allocUnsafe(length);
    const fd = fs.openSync(targetPath, 'r');
    try {
      fs.readSync(fd, buf, 0, length, offset);
    } finally {
      fs.closeSync(fd);
    }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('X-File-Size', String(stat.size));
    res.send(buf);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/downloads/installer.exe', (_req, res) => {
  if (!fs.existsSync(INSTALLER_EXE_PATH)) {
    return res.status(404).json({ error: 'Windows installer EXE has not been built yet.' });
  }
  addLog('info', 'download', 'Downloaded Windows Installer (.exe).');
  res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  res.download(INSTALLER_EXE_PATH, 'Chrome-Profile-Manager-Pro-Setup-1.0.0.exe');
});

app.get('/api/downloads/portable.exe', (_req, res) => {
  if (!fs.existsSync(PORTABLE_EXE_PATH)) {
    return res.status(404).json({ error: 'Windows portable EXE has not been built yet.' });
  }
  addLog('info', 'download', 'Downloaded Windows Portable (.exe).');
  res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Accel-Buffering', 'no');
  res.download(PORTABLE_EXE_PATH, 'Chrome-Profile-Manager-Pro-1.0.0-Portable.exe');
});

app.get('/api/downloads/source.zip', (_req, res) => {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', 'attachment; filename="Chrome-Profile-Manager-Pro-Source.zip"');
  const archive = (archiver as unknown as (fmt: string, opts: { zlib: { level: number } }) => archiverNs.Archiver)('zip', { zlib: { level: 6 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) res.status(500).json({ error: err.message });
  });
  archive.pipe(res);

  const rootDir = process.cwd();
  const topFiles = ['package.json', 'tsconfig.json', 'vite.config.ts', 'index.html', 'server.ts', 'metadata.json', '.env.example'];
  for (const f of topFiles) {
    const fp = path.join(rootDir, f);
    if (fs.existsSync(fp)) archive.file(fp, { name: f });
  }
  for (const dir of ['src', 'server', 'shared', 'electron-app']) {
    const dp = path.join(rootDir, dir);
    if (fs.existsSync(dp)) {
      archive.glob('**/*', {
        cwd: dp,
        ignore: ['node_modules/**', 'dist/**', 'dist-electron/**', 'dist-installer/**'],
      }, { prefix: dir });
    }
  }
  addLog('info', 'download', 'Exported complete source code (.zip).');
  archive.finalize();
});

app.get('/api/downloads/backup.zip', (_req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="CPMP-Backup-${stamp}.zip"`);
  const archive = (archiver as unknown as (fmt: string, opts: { zlib: { level: number } }) => archiverNs.Archiver)('zip', { zlib: { level: 5 } });
  archive.on('error', (err: Error) => {
    if (!res.headersSent) res.status(500).json({ error: err.message });
  });
  archive.pipe(res);

  if (fs.existsSync(DATA_DIR)) {
    archive.glob('**/*', {
      cwd: DATA_DIR,
      ignore: ['**/Cache/**', '**/Code Cache/**', '**/GPUCache/**', 'backups/**'],
    }, { prefix: 'data' });
  }
  addLog('info', 'backup', 'Exported full project & profile backup (.zip).');
  archive.finalize();
});

app.get('/api/profiles/:id/export', (req, res) => {
  const profile = getProfileById(req.params.id);
  if (!profile) return res.status(404).json({ error: 'Profile not found.' });
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${profile.name.replace(/[^a-zA-Z0-9_-]/g, '_')}-backup.zip"`);
  const archive = (archiver as unknown as (fmt: string, opts: { zlib: { level: number } }) => archiverNs.Archiver)('zip', { zlib: { level: 5 } });
  archive.pipe(res);
  archive.append(JSON.stringify(profile, null, 2), { name: 'profile-metadata.json' });
  if (fs.existsSync(profile.user_data_dir)) {
    archive.glob('**/*', {
      cwd: profile.user_data_dir,
      ignore: ['**/Cache/**', '**/Code Cache/**', '**/GPUCache/**'],
    }, { prefix: 'user_data_dir' });
  }
  addLog('info', 'backup', `Exported backup for "${profile.name}".`, profile.id);
  archive.finalize();
});

async function bootstrap() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/browser' });

  wss.on('connection', (ws) => {
    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'subscribe' && typeof msg.profileId === 'string') {
          subscribeProfileSocket(msg.profileId, ws);
        } else if (msg.type === 'input' && typeof msg.profileId === 'string' && msg.action) {
          await dispatchBrowserInput(msg.profileId, msg.action);
        }
      } catch {
        // ignore malformed ws packets
      }
    });
    ws.on('close', () => {
      unsubscribeSocket(ws);
    });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(distIndexPath));

  if (isProduction) {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API route not found.' });
      }
      if (!fs.existsSync(distIndexPath)) {
        return res.status(503).send('Production bundle not built yet. Run "npm run build" first.');
      }
      res.sendFile(distIndexPath);
    });
  } else {
    // Serve a clean no-op Vite client shim before Vite middlewares so the browser
    // never attempts an HMR WebSocket connection in reverse-proxied environments.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
let lastInsertedStyle;

export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}

export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, HOST, () => {
    console.log(`Chrome Profile Manager Pro server running at http://${HOST}:${PORT} (${isProduction ? 'production' : 'development'})`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, closing active browser profiles cleanly...`);
    await stopAllProfiles().catch(() => {});
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

bootstrap();
