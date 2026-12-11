import { app, BrowserWindow, dialog, ipcMain, safeStorage, session, WebContentsView } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import Database from 'better-sqlite3';

const userDataRoot = app.getPath('userData');
const profilesRoot = path.join(userDataRoot, 'profiles');
const backupsRoot = path.join(userDataRoot, 'backups');
fs.mkdirSync(profilesRoot, { recursive: true });
fs.mkdirSync(backupsRoot, { recursive: true });

const db = new Database(path.join(userDataRoot, 'cpmp-desktop.db'));
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS profiles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    series_index INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    color TEXT NOT NULL DEFAULT '#2563eb',
    url TEXT NOT NULL DEFAULT 'https://www.google.com',
    viewport_width INTEGER NOT NULL DEFAULT 390,
    viewport_height INTEGER NOT NULL DEFAULT 640,
    zoom REAL NOT NULL DEFAULT 1.0,
    user_data_dir TEXT NOT NULL,
    auto_restart INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS credentials (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL,
    label TEXT NOT NULL,
    site_url TEXT NOT NULL,
    dpapi_blob TEXT NOT NULL,
    auto_login INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

let mainWindow: BrowserWindow | null = null;
const embeddedViews = new Map<string, WebContentsView>();
const chromeProcesses = new Map<string, ChildProcess>();

function detectWindowsChrome(): { found: boolean; executablePath: string; version: string; userDataRoot: string | null } {
  const custom = (db.prepare("SELECT value FROM settings WHERE key = 'chrome_path'").get() as { value: string } | undefined)?.value;
  const candidates: string[] = [];
  if (custom) candidates.push(custom);
  if (process.platform === 'win32') {
    const pf = process.env['PROGRAMFILES'] || 'C:\\Program Files';
    const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    );
    try {
      const regOut = execFileSync(
        'reg.exe',
        ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe', '/ve'],
        { encoding: 'utf8', timeout: 2500 },
      );
      const match = regOut.match(/REG_SZ\s+(.+)/i);
      if (match?.[1]) candidates.unshift(match[1].trim());
    } catch {
      // ignore if registry key absent
    }
  } else {
    candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium');
  }

  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      let version = 'Detected';
      try {
        if (process.platform === 'win32') {
          version = execFileSync(
            'powershell.exe',
            ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${p.replace(/'/g, "''")}').VersionInfo.ProductVersion`],
            { encoding: 'utf8', timeout: 3000 },
          ).trim() || 'Detected';
        } else {
          version = execFileSync(p, ['--version'], { encoding: 'utf8', timeout: 3000 }).trim();
        }
      } catch {
        // ignore
      }
      const chromeUserData =
        process.platform === 'win32'
          ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Google', 'Chrome', 'User Data')
          : path.join(os.homedir(), '.config', 'google-chrome');
      return {
        found: true,
        executablePath: p,
        version,
        userDataRoot: fs.existsSync(chromeUserData) ? chromeUserData : null,
      };
    }
  }
  return { found: false, executablePath: '', version: 'Not Found', userDataRoot: null };
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: '#050816',
    title: 'Chrome Profile Manager Pro',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  createWindow();

  ipcMain.handle('chrome:detect', () => detectWindowsChrome());

  ipcMain.handle('chrome:browse', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Select Google Chrome Executable (chrome.exe)',
      filters: [{ name: 'Executable', extensions: ['exe'] }],
      properties: ['openFile'],
    });
    if (!res.canceled && res.filePaths[0]) {
      db.prepare("INSERT INTO settings (key, value) VALUES ('chrome_path', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
        res.filePaths[0],
      );
      return detectWindowsChrome();
    }
    return null;
  });

  ipcMain.handle('profiles:list', () => db.prepare('SELECT * FROM profiles ORDER BY sort_order ASC').all());

  ipcMain.handle('profiles:createBatch', (_evt, count: number) => {
    const existing = (db.prepare('SELECT COUNT(*) AS cnt FROM profiles').get() as { cnt: number }).cnt;
    const insert = db.prepare(
      'INSERT INTO profiles (id, name, series_index, sort_order, color, url, user_data_dir, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    const created = [];
    for (let i = 1; i <= count; i++) {
      const idx = existing + i;
      const id = `prof_${crypto.randomBytes(6).toString('hex')}`;
      const dir = path.join(profilesRoot, id);
      fs.mkdirSync(dir, { recursive: true });
      const series = Math.floor((idx - 1) / 4) + 1;
      insert.run(id, `Profile-${idx}`, series, idx, '#2563eb', 'https://www.google.com', dir, new Date().toISOString());
      created.push({ id, name: `Profile-${idx}`, series_index: series });
    }
    return created;
  });

  ipcMain.handle('profiles:launchChromeExternal', (_evt, profileId: string) => {
    const profile = db.prepare('SELECT * FROM profiles WHERE id = ?').get(profileId) as
      | { id: string; name: string; user_data_dir: string; url: string; viewport_width: number; viewport_height: number }
      | undefined;
    if (!profile) throw new Error('Profile not found.');
    const chrome = detectWindowsChrome();
    if (!chrome.found) throw new Error('Google Chrome executable not found. Please select chrome.exe in Settings.');
    if (chromeProcesses.has(profileId)) return { pid: chromeProcesses.get(profileId)?.pid };

    const proc = spawn(
      chrome.executablePath,
      [
        `--user-data-dir=${profile.user_data_dir}`,
        `--window-size=${profile.viewport_width},${profile.viewport_height}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--user-agent=Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
        profile.url || 'https://www.google.com',
      ],
      { detached: false, stdio: 'ignore' },
    );
    chromeProcesses.set(profileId, proc);
    proc.on('exit', () => chromeProcesses.delete(profileId));
    return { pid: proc.pid };
  });

  ipcMain.handle('profiles:stopChromeExternal', (_evt, profileId: string) => {
    const proc = chromeProcesses.get(profileId);
    if (proc) {
      proc.kill();
      chromeProcesses.delete(profileId);
    }
  });

  ipcMain.handle('profiles:mountEmbedded', (_evt, opts: { profileId: string; url: string; bounds: { x: number; y: number; width: number; height: number } }) => {
    if (!mainWindow) return;
    let view = embeddedViews.get(opts.profileId);
    if (!view) {
      const ses = session.fromPartition(`persist:${opts.profileId}`);
      view = new WebContentsView({ webPreferences: { session: ses, contextIsolation: true } });
      embeddedViews.set(opts.profileId, view);
      mainWindow.contentView.addChildView(view);
      view.webContents.loadURL(opts.url || 'https://www.google.com');
    }
    view.setBounds(opts.bounds);
  });

  ipcMain.handle('profiles:clearHistory', async (_evt, profileId: string) => {
    const ses = session.fromPartition(`persist:${profileId}`);
    await ses.clearCache();
    await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'serviceworkers', 'cachestorage'] });
    return { cleared: true };
  });

  ipcMain.handle('vault:saveCredential', (_evt, input: { profileId: string; label: string; siteUrl: string; username: string; userId: string; password: string }) => {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('Windows DPAPI safeStorage is unavailable on this host.');
    }
    const encrypted = safeStorage.encryptString(
      JSON.stringify({ username: input.username, userId: input.userId, password: input.password }),
    );
    const id = `cred_${crypto.randomBytes(6).toString('hex')}`;
    db.prepare('INSERT INTO credentials (id, profile_id, label, site_url, dpapi_blob, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      input.profileId,
      input.label,
      input.siteUrl,
      encrypted.toString('base64'),
      new Date().toISOString(),
    );
    return { id };
  });

  ipcMain.handle('vault:listCredentials', (_evt, profileId: string) => {
    const rows = db.prepare('SELECT * FROM credentials WHERE profile_id = ?').all(profileId) as Array<{
      id: string;
      label: string;
      site_url: string;
      dpapi_blob: string;
      created_at: string;
    }>;
    return rows.map((r) => {
      const dec = JSON.parse(safeStorage.decryptString(Buffer.from(r.dpapi_blob, 'base64')));
      return { id: r.id, label: r.label, site_url: r.site_url, ...dec, created_at: r.created_at };
    });
  });

  ipcMain.handle('system:telemetry', () => {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    return {
      ramPercent: Math.round(((totalMem - freeMem) / totalMem) * 1000) / 10,
      ramUsedMb: Math.round((totalMem - freeMem) / (1024 * 1024)),
      ramTotalMb: Math.round(totalMem / (1024 * 1024)),
      runningExternalChrome: chromeProcesses.size,
      embeddedViews: embeddedViews.size,
      appMetrics: app.getAppMetrics().length,
    };
  });
});

app.on('window-all-closed', () => {
  for (const proc of chromeProcesses.values()) {
    proc.kill();
  }
  if (process.platform !== 'darwin') app.quit();
});
