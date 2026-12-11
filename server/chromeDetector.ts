import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import {
  BACKUPS_DIR,
  PROFILES_ROOT,
  addLog,
  createProfileRecord,
  getSetting,
  setSetting,
} from './db.ts';
import type {
  BrowserProfile,
  ChromeDetectionInfo,
  DetectedSystemChromeProfile,
} from '../shared/types.ts';

function probeVersion(executablePath: string): string {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `(Get-Item -LiteralPath '${executablePath.replace(/'/g, "''")}').VersionInfo.ProductVersion`,
        ],
        { timeout: 3000, encoding: 'utf8' },
      ).trim();
      if (out) return out;
    } else {
      const out = execFileSync(executablePath, ['--version'], {
        timeout: 3000,
        encoding: 'utf8',
      }).trim();
      const match = out.match(/(\d+\.\d+\.\d+\.\d+)/);
      if (match) return match[1];
      if (out) return out;
    }
  } catch {
    // fallback below
  }
  return 'Chromium Engine';
}

export function getSystemChromeUserDataRoot(): string | null {
  const home = os.homedir();
  const candidates: string[] = [];
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    candidates.push(path.join(localAppData, 'Google', 'Chrome', 'User Data'));
  } else if (process.platform === 'darwin') {
    candidates.push(path.join(home, 'Library', 'Application Support', 'Google', 'Chrome'));
  } else {
    candidates.push(
      path.join(home, '.config', 'google-chrome'),
      path.join(home, '.config', 'chromium'),
    );
  }
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return null;
}

export function detectInstalledChrome(): ChromeDetectionInfo {
  const customPath = (getSetting('chrome_executable_path') || process.env.CHROME_EXECUTABLE_PATH || '').trim();
  const candidateDefs: Array<{ label: string; path: string }> = [];

  if (customPath) {
    candidateDefs.push({ label: 'Custom Configured Path', path: customPath });
  }

  if (process.platform === 'win32') {
    const pf = process.env['PROGRAMFILES'] || 'C:\\Program Files';
    const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidateDefs.push(
      { label: 'Google Chrome (System 64-bit)', path: path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { label: 'Google Chrome (System 32-bit)', path: path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { label: 'Google Chrome (User Local)', path: path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe') },
    );
  } else if (process.platform === 'darwin') {
    candidateDefs.push({
      label: 'Google Chrome (macOS)',
      path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    });
  } else {
    candidateDefs.push(
      { label: 'Google Chrome (Linux)', path: '/usr/bin/google-chrome' },
      { label: 'Google Chrome Stable', path: '/usr/bin/google-chrome-stable' },
      { label: 'Chromium Browser', path: '/usr/bin/chromium' },
      { label: 'Chromium Snap/Alt', path: '/usr/bin/chromium-browser' },
    );
  }

  const pwCandidates: string[] = [];
  const pwExec = chromium.executablePath();
  if (pwExec) pwCandidates.push(pwExec);
  try {
    const msPwRoot = '/ms-playwright';
    if (fs.existsSync(msPwRoot)) {
      const entries = fs.readdirSync(msPwRoot);
      for (const entry of entries) {
        if (entry.startsWith('chromium-')) {
          pwCandidates.push(path.join(msPwRoot, entry, 'chrome-linux64', 'chrome'));
        }
      }
      for (const entry of entries) {
        if (entry.startsWith('chromium_headless_shell-')) {
          pwCandidates.push(path.join(msPwRoot, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
        }
      }
    }
  } catch {
    // ignore
  }
  const uniquePw = Array.from(new Set(pwCandidates));
  for (const p of uniquePw) {
    candidateDefs.push({ label: 'Integrated Chromium Engine', path: p });
  }

  const candidates = candidateDefs.map((c) => {
    const exists = Boolean(c.path && fs.existsSync(c.path));
    return {
      label: c.label,
      path: c.path,
      exists,
      version: exists ? probeVersion(c.path) : '',
    };
  });

  const firstExisting = candidates.find((c) => c.exists);
  let source: ChromeDetectionInfo['source'] = 'not-found';
  if (firstExisting) {
    if (customPath && firstExisting.path === customPath) source = 'custom-path';
    else if (uniquePw.includes(firstExisting.path)) source = 'playwright-chromium';
    else source = 'system-chrome';
  }

  return {
    found: Boolean(firstExisting),
    executablePath: firstExisting ? firstExisting.path : '',
    source,
    version: firstExisting ? firstExisting.version : 'Not Detected',
    candidates,
    userDataRoot: getSystemChromeUserDataRoot(),
  };
}

export function setCustomChromePath(executablePath: string): ChromeDetectionInfo {
  const trimmed = executablePath.trim();
  if (!trimmed) {
    setSetting('chrome_executable_path', '');
    addLog('info', 'chrome', 'Cleared custom Chrome executable path; reverted to auto-detection.');
    return detectInstalledChrome();
  }
  const normalized = path.resolve(trimmed);
  if (!fs.existsSync(normalized) || !fs.statSync(normalized).isFile()) {
    throw new Error(`Executable not found at path: ${normalized}`);
  }
  setSetting('chrome_executable_path', normalized);
  addLog('info', 'chrome', `Configured custom Chrome executable: ${normalized}`);
  return detectInstalledChrome();
}

function getDirectorySizeMb(dirPath: string): number {
  let bytes = 0;
  try {
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const entry of entries.slice(0, 80)) {
      const full = path.join(dirPath, entry.name);
      if (entry.isFile()) {
        bytes += fs.statSync(full).size;
      } else if (entry.isDirectory() && entry.name !== 'Cache' && entry.name !== 'Code Cache') {
        const sub = fs.readdirSync(full, { withFileTypes: true });
        for (const s of sub.slice(0, 40)) {
          if (s.isFile()) {
            bytes += fs.statSync(path.join(full, s.name)).size;
          }
        }
      }
    }
  } catch {
    // ignore permission errors on locked Chrome files
  }
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

export function scanExistingChromeProfiles(customUserDataDir?: string): {
  userDataDir: string | null;
  profiles: DetectedSystemChromeProfile[];
} {
  const root = customUserDataDir ? path.resolve(customUserDataDir) : getSystemChromeUserDataRoot();
  if (!root || !fs.existsSync(root)) {
    return { userDataDir: root, profiles: [] };
  }

  const localStatePath = path.join(root, 'Local State');
  let infoCache: Record<string, Record<string, unknown>> = {};
  if (fs.existsSync(localStatePath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(localStatePath, 'utf8'));
      infoCache = raw?.profile?.info_cache ?? {};
    } catch {
      infoCache = {};
    }
  }

  const entries = fs.readdirSync(root, { withFileTypes: true });
  const profiles: DetectedSystemChromeProfile[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (entry.name !== 'Default' && !/^Profile \d+$/i.test(entry.name)) continue;

    const fullPath = path.join(root, entry.name);
    const prefsPath = path.join(fullPath, 'Preferences');
    if (!fs.existsSync(prefsPath) && !infoCache[entry.name]) continue;

    const meta = infoCache[entry.name] ?? {};
    let displayName = typeof meta.name === 'string' && meta.name ? meta.name : entry.name;
    const email = typeof meta.user_name === 'string' ? meta.user_name : '';

    if (displayName === entry.name && fs.existsSync(prefsPath)) {
      try {
        const prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
        if (prefs?.profile?.name) displayName = String(prefs.profile.name);
      } catch {
        // ignore
      }
    }

    let lastUsed: string | null = null;
    try {
      lastUsed = fs.statSync(fullPath).mtime.toISOString();
    } catch {
      lastUsed = null;
    }

    profiles.push({
      directoryName: entry.name,
      displayName,
      email,
      avatarIcon: typeof meta.avatar_icon === 'string' ? meta.avatar_icon : 'chrome',
      fullPath,
      sizeMb: getDirectorySizeMb(fullPath),
      lastUsed,
    });
  }

  return { userDataDir: root, profiles };
}

// Safely import selected existing Chrome profiles WITHOUT modifying originals and WITHOUT reading OS passwords
export function importExistingChromeProfiles(
  selectedProfiles: Array<{ fullPath: string; displayName: string; directoryName: string }>,
  allowedRootDir?: string,
): { imported: BrowserProfile[]; backupDir: string } {
  const root = allowedRootDir ? path.resolve(allowedRootDir) : getSystemChromeUserDataRoot();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(BACKUPS_DIR, `chrome-import-${stamp}`);
  fs.mkdirSync(backupDir, { recursive: true });

  const imported: BrowserProfile[] = [];
  const SAFE_ITEMS = ['Bookmarks', 'Preferences', 'Favicons', 'Top Sites'];

  for (const item of selectedProfiles) {
    const resolvedSource = path.resolve(item.fullPath);
    if (root && !resolvedSource.startsWith(root + path.sep)) {
      throw new Error(`Invalid profile source path outside Chrome User Data directory: ${item.directoryName}`);
    }
    if (!fs.existsSync(resolvedSource)) {
      throw new Error(`Source Chrome profile does not exist: ${item.directoryName}`);
    }

    // 1. Create pre-import safety backup of safe metadata files
    const profileBackup = path.join(backupDir, item.directoryName);
    fs.mkdirSync(profileBackup, { recursive: true });
    for (const fileName of SAFE_ITEMS) {
      const srcFile = path.join(resolvedSource, fileName);
      if (fs.existsSync(srcFile)) {
        fs.copyFileSync(srcFile, path.join(profileBackup, fileName));
      }
    }

    // 2. Create a new isolated manager profile and copy safe state into its Default directory
    const newProfile = createProfileRecord({
      name: `${item.displayName} (Imported)`,
      url: 'cpmp://home?portal=google',
      color: '#16a34a',
    });

    const targetDefaultDir = path.join(PROFILES_ROOT, newProfile.id, 'Default');
    fs.mkdirSync(targetDefaultDir, { recursive: true });
    for (const fileName of SAFE_ITEMS) {
      const srcFile = path.join(resolvedSource, fileName);
      if (fs.existsSync(srcFile)) {
        fs.copyFileSync(srcFile, path.join(targetDefaultDir, fileName));
      }
    }

    addLog(
      'info',
      'import',
      `Imported Chrome profile "${item.displayName}" into isolated directory (backup created, original preserved).`,
      newProfile.id,
    );
    imported.push(newProfile);
  }

  return { imported, backupDir };
}
