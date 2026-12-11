import fs from 'node:fs';
import path from 'node:path';
import type { BrowserContext, CDPSession, Page } from 'playwright';
import { chromium } from 'playwright';
import type { WebSocket } from 'ws';
import {
  PROFILES_ROOT,
  addLog,
  db,
  getAllSettings,
  getProfileById,
  listProfileExtensions,
} from './db.ts';
import { detectInstalledChrome } from './chromeDetector.ts';
import { getDecryptedCredentialById } from './vault.ts';
import type { BrowserProfile, ProfileStatus } from '../shared/types.ts';

interface ActiveSession {
  profileId: string;
  context: BrowserContext;
  page: Page;
  cdp: CDPSession | null;
  status: ProfileStatus;
  intentionalClose: boolean;
  activeStartedAtMs: number | null;
  lastFrameBase64: string | null;
  lastFrameAt: number;
  pageTitle: string;
  currentUrl: string;
  subscribers: Set<WebSocket>;
}

const activeSessions = new Map<string, ActiveSession>();
let serverPort = 3000;

export function setManagerServerPort(port: number): void {
  serverPort = port;
}

export function resolveNavigableUrl(rawUrl: string, profileId: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('cpmp://home')) {
    const queryIdx = trimmed.indexOf('?');
    const extra = queryIdx >= 0 ? '&' + trimmed.slice(queryIdx + 1) : '';
    return `http://127.0.0.1:${serverPort}/api/mobile-home?profile=${encodeURIComponent(profileId)}${extra}`;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.includes('.') && !trimmed.includes(' ')) return `https://${trimmed}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
}

function broadcastToSubscribers(profileId: string, payload: Record<string, unknown>): void {
  const session = activeSessions.get(profileId);
  if (!session) return;
  const serialized = JSON.stringify(payload);
  for (const ws of session.subscribers) {
    if (ws.readyState === 1) {
      ws.send(serialized);
    } else {
      session.subscribers.delete(ws);
    }
  }
}

export function subscribeProfileSocket(profileId: string, ws: WebSocket): void {
  const session = activeSessions.get(profileId);
  if (!session) return;
  const profile = getProfileById(profileId);
  session.subscribers.add(ws);
  if (session.lastFrameBase64) {
    ws.send(
      JSON.stringify({
        type: 'frame',
        profileId,
        data: session.lastFrameBase64,
        url: session.currentUrl,
        title: session.pageTitle,
        status: session.status,
        is_locked: Boolean(profile?.is_locked),
        elapsed_seconds: getLiveElapsedSeconds(profileId),
      }),
    );
  }
}

export function unsubscribeSocket(ws: WebSocket): void {
  for (const session of activeSessions.values()) {
    session.subscribers.delete(ws);
  }
}

export function getRuntimeStates(): Map<string, { status: ProfileStatus; url: string; title: string }> {
  const map = new Map<string, { status: ProfileStatus; url: string; title: string }>();
  for (const [id, s] of activeSessions.entries()) {
    map.set(id, { status: s.status, url: s.currentUrl, title: s.pageTitle });
  }
  return map;
}

export function getLiveElapsedSeconds(profileId: string): number {
  const profile = getProfileById(profileId);
  const base = profile?.elapsed_seconds ?? 0;
  const session = activeSessions.get(profileId);
  if (session && session.status === 'running' && session.activeStartedAtMs !== null && !profile?.is_locked) {
    const delta = Math.max(0, Math.floor((Date.now() - session.activeStartedAtMs) / 1000));
    return base + delta;
  }
  return base;
}

function flushElapsedSeconds(profileId: string): number {
  const profile = getProfileById(profileId);
  const base = profile?.elapsed_seconds ?? 0;
  const session = activeSessions.get(profileId);
  if (session && session.activeStartedAtMs !== null) {
    const delta = Math.max(0, Math.floor((Date.now() - session.activeStartedAtMs) / 1000));
    const total = base + delta;
    session.activeStartedAtMs = null;
    db.prepare('UPDATE profiles SET elapsed_seconds = ?, updated_at = ? WHERE id = ?').run(
      total,
      new Date().toISOString(),
      profileId,
    );
    return total;
  }
  return base;
}

export function getActiveCounts(): { running: number; paused: number } {
  let running = 0;
  let paused = 0;
  for (const s of activeSessions.values()) {
    if (s.status === 'running' || s.status === 'starting') running++;
    else if (s.status === 'paused') paused++;
  }
  return { running, paused };
}

export function getLastFrame(profileId: string): string | null {
  return activeSessions.get(profileId)?.lastFrameBase64 ?? null;
}

async function startScreencastForSession(session: ActiveSession, profileWidth: number, profileHeight: number): Promise<void> {
  try {
    if (session.cdp) {
      await session.cdp.detach().catch(() => {});
    }
    const cdp = await session.context.newCDPSession(session.page);
    session.cdp = cdp;
    cdp.on('Page.screencastFrame', async (event) => {
      session.lastFrameBase64 = event.data;
      session.lastFrameAt = Date.now();
      broadcastToSubscribers(session.profileId, {
        type: 'frame',
        profileId: session.profileId,
        data: event.data,
        url: session.currentUrl,
        title: session.pageTitle,
        status: session.status,
      });
      await cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
    });

    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 75,
      maxWidth: Math.max(320, Math.min(900, Math.round(profileWidth * 1.4))),
      maxHeight: Math.max(480, Math.min(1200, Math.round(profileHeight * 1.4))),
      everyNthFrame: 1,
    });
  } catch (err) {
    addLog('warn', 'chromium', `Screencast fallback active for ${session.profileId}: ${(err as Error).message}`, session.profileId);
  }
}

export async function startProfile(profileId: string): Promise<void> {
  const profile = getProfileById(profileId);
  if (!profile) {
    throw new Error(`Profile not found: ${profileId}`);
  }
  if (profile.is_locked) {
    throw new Error(`Profile "${profile.name}" is locked. Unlock it to resume activity.`);
  }

  const existing = activeSessions.get(profileId);
  if (existing && (existing.status === 'running' || existing.status === 'starting')) {
    return;
  }
  if (existing && existing.status === 'paused') {
    await resumeProfile(profileId);
    return;
  }

  fs.mkdirSync(profile.user_data_dir, { recursive: true });
  db.prepare("UPDATE profiles SET status = 'starting', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    profileId,
  );

  const enabledExtensions = listProfileExtensions(profileId)
    .filter((ext) => ext.enabled)
    .map((ext) => path.dirname(ext.manifest_path))
    .filter((dir) => fs.existsSync(path.join(dir, 'manifest.json')));

  const args = [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
  ];

  if (enabledExtensions.length > 0) {
    const extList = enabledExtensions.join(',');
    args.push(`--disable-extensions-except=${extList}`);
    args.push(`--load-extension=${extList}`);
  }

  const chromeInfo = detectInstalledChrome();
  const launchOpts: Parameters<typeof chromium.launchPersistentContext>[1] = {
    headless: true,
    args,
    viewport: { width: profile.viewport_width, height: profile.viewport_height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: profile.user_agent,
    ignoreHTTPSErrors: true,
  };

  const defaultPwPath = chromium.executablePath();
  if (chromeInfo.found && chromeInfo.executablePath) {
    if (chromeInfo.source === 'custom-path' || !fs.existsSync(defaultPwPath)) {
      launchOpts.executablePath = chromeInfo.executablePath;
    } else if (enabledExtensions.length > 0) {
      launchOpts.channel = 'chromium';
    }
  }

  let context: BrowserContext;
  try {
    context = await chromium.launchPersistentContext(profile.user_data_dir, launchOpts);
  } catch (err) {
    // Fallback without extension flags if headless shell rejects --load-extension
    const msg = (err as Error).message;
    addLog('warn', 'chromium', `Retrying Chromium launch with standard headless args (${msg})`, profileId);
    delete launchOpts.channel;
    if (!fs.existsSync(defaultPwPath) && chromeInfo.executablePath) {
      launchOpts.executablePath = chromeInfo.executablePath;
    } else {
      delete launchOpts.executablePath;
    }
    launchOpts.args = [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
    ];
    context = await chromium.launchPersistentContext(profile.user_data_dir, launchOpts);
  }

  const page = context.pages()[0] || (await context.newPage());
  const session: ActiveSession = {
    profileId,
    context,
    page,
    cdp: null,
    status: 'running',
    intentionalClose: false,
    activeStartedAtMs: Date.now(),
    lastFrameBase64: null,
    lastFrameAt: 0,
    pageTitle: profile.name,
    currentUrl: profile.url,
    subscribers: new Set(),
  };

  activeSessions.set(profileId, session);

  page.on('framenavigated', async (frame) => {
    if (frame === page.mainFrame()) {
      const url = frame.url();
      session.currentUrl = url.includes('/api/mobile-home') ? profile.url.startsWith('cpmp://') ? profile.url : 'cpmp://home' : url;
      session.pageTitle = await page.title().catch(() => profile.name);
      if (!url.includes('/api/mobile-home') && url !== 'about:blank') {
        db.prepare('UPDATE profiles SET url = ?, updated_at = ? WHERE id = ?').run(
          session.currentUrl,
          new Date().toISOString(),
          profileId,
        );
      }
      broadcastToSubscribers(profileId, {
        type: 'meta',
        profileId,
        url: session.currentUrl,
        title: session.pageTitle,
        status: session.status,
      });
    }
  });

  context.on('close', () => {
    const active = activeSessions.get(profileId);
    if (!active) return;
    flushElapsedSeconds(profileId);
    activeSessions.delete(profileId);
    if (!active.intentionalClose) {
      db.prepare("UPDATE profiles SET status = 'crashed', crash_count = crash_count + 1, updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        profileId,
      );
      addLog('error', 'crash', `Profile "${profile.name}" Chromium process exited unexpectedly.`, profileId);
      const settings = getAllSettings();
      const latestProfile = getProfileById(profileId);
      if (settings.auto_restart && latestProfile?.auto_restart && !latestProfile.is_locked) {
        addLog('info', 'recovery', `Auto-restarting profile "${profile.name}" after unexpected exit...`, profileId);
        setTimeout(() => {
          startProfile(profileId).catch((e) => {
            addLog('error', 'recovery', `Auto-restart failed for "${profile.name}": ${(e as Error).message}`, profileId);
          });
        }, 1200);
      }
    } else {
      db.prepare("UPDATE profiles SET status = 'stopped', updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        profileId,
      );
    }
  });

  await startScreencastForSession(session, profile.viewport_width, profile.viewport_height);

  const targetUrl = resolveNavigableUrl(profile.url, profileId);
  await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch((err) => {
    addLog('warn', 'navigation', `Initial load warning for "${profile.name}": ${(err as Error).message}`, profileId);
  });

  // Ensure at least one initial frame is captured immediately
  try {
    const buf = await page.screenshot({ type: 'jpeg', quality: 75 });
    session.lastFrameBase64 = buf.toString('base64');
    session.lastFrameAt = Date.now();
  } catch {
    // ignore
  }

  db.prepare("UPDATE profiles SET status = 'running', last_started_at = ?, updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    new Date().toISOString(),
    profileId,
  );
  addLog(
    'info',
    'profile',
    `Launched isolated Chromium session for "${profile.name}" (${enabledExtensions.length} extension${enabledExtensions.length === 1 ? '' : 's'} active).`,
    profileId,
  );
}

export async function stopProfile(profileId: string): Promise<void> {
  const session = activeSessions.get(profileId);
  const existingProfile = getProfileById(profileId);
  if (!session) {
    db.prepare(
      existingProfile?.is_locked
        ? "UPDATE profiles SET status = 'stopped', updated_at = ? WHERE id = ?"
        : "UPDATE profiles SET status = 'stopped', elapsed_seconds = 0, updated_at = ? WHERE id = ?",
    ).run(new Date().toISOString(), profileId);
    return;
  }
  flushElapsedSeconds(profileId);
  session.intentionalClose = true;
  session.status = 'stopped';
  if (session.cdp) {
    await session.cdp.send('Page.stopScreencast').catch(() => {});
    await session.cdp.detach().catch(() => {});
  }
  await session.context.close().catch(() => {});
  activeSessions.delete(profileId);
  db.prepare(
    existingProfile?.is_locked
      ? "UPDATE profiles SET status = 'stopped', updated_at = ? WHERE id = ?"
      : "UPDATE profiles SET status = 'stopped', elapsed_seconds = 0, updated_at = ? WHERE id = ?",
  ).run(new Date().toISOString(), profileId);
  const profile = getProfileById(profileId);
  addLog('info', 'profile', `Stopped browser session for "${profile?.name || profileId}".`, profileId);
}

export async function pauseProfile(profileId: string): Promise<void> {
  const session = activeSessions.get(profileId);
  if (!session || session.status !== 'running') return;
  const elapsed = flushElapsedSeconds(profileId);
  session.status = 'paused';
  if (session.cdp) {
    await session.cdp.send('Page.stopScreencast').catch(() => {});
    await session.cdp.send('Emulation.setScriptExecutionDisabled', { value: true }).catch(() => {});
  }
  db.prepare("UPDATE profiles SET status = 'paused', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    profileId,
  );
  broadcastToSubscribers(profileId, { type: 'meta', profileId, status: 'paused', elapsed_seconds: elapsed });
  addLog('info', 'profile', `Paused browser session for profile ${profileId}.`, profileId);
}

export async function resumeProfile(profileId: string): Promise<void> {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error(`Profile not found: ${profileId}`);
  if (profile.is_locked) {
    throw new Error(`Profile "${profile.name}" is locked. Unlock it to resume activity.`);
  }
  const session = activeSessions.get(profileId);
  if (!session) {
    await startProfile(profileId);
    return;
  }
  session.status = 'running';
  session.activeStartedAtMs = Date.now();
  if (session.cdp) {
    await session.cdp.send('Emulation.setScriptExecutionDisabled', { value: false }).catch(() => {});
  }
  await startScreencastForSession(session, profile.viewport_width ?? 390, profile.viewport_height ?? 640);
  db.prepare("UPDATE profiles SET status = 'running', updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    profileId,
  );
  broadcastToSubscribers(profileId, {
    type: 'meta',
    profileId,
    status: 'running',
    is_locked: false,
    elapsed_seconds: profile.elapsed_seconds,
  });
  addLog('info', 'profile', `Resumed browser session for "${profile.name}".`, profileId);
}

export async function toggleProfileLock(profileId: string, desiredLocked?: boolean): Promise<BrowserProfile> {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error(`Profile not found: ${profileId}`);

  const nextLocked = typeof desiredLocked === 'boolean' ? desiredLocked : !profile.is_locked;
  const session = activeSessions.get(profileId);

  if (nextLocked) {
    // Lock this profile ONLY: freeze its timer and pause its browser activity while leaving all others running
    const savedElapsed = flushElapsedSeconds(profileId);
    if (session && (session.status === 'running' || session.status === 'starting')) {
      session.status = 'paused';
      if (session.cdp) {
        await session.cdp.send('Page.stopScreencast').catch(() => {});
        await session.cdp.send('Emulation.setScriptExecutionDisabled', { value: true }).catch(() => {});
      }
      db.prepare("UPDATE profiles SET is_locked = 1, status = 'paused', updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        profileId,
      );
      broadcastToSubscribers(profileId, {
        type: 'meta',
        profileId,
        status: 'paused',
        is_locked: true,
        elapsed_seconds: savedElapsed,
      });
    } else {
      db.prepare('UPDATE profiles SET is_locked = 1, updated_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        profileId,
      );
    }
    addLog('security', 'lock', `Locked "${profile.name}" — timer & activity paused at ${savedElapsed}s.`, profileId);
  } else {
    // Unlock this profile ONLY: resume timer and activity right from where it stopped
    db.prepare('UPDATE profiles SET is_locked = 0, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      profileId,
    );
    if (session && session.status === 'paused') {
      session.status = 'running';
      session.activeStartedAtMs = Date.now();
      if (session.cdp) {
        await session.cdp.send('Emulation.setScriptExecutionDisabled', { value: false }).catch(() => {});
      }
      await startScreencastForSession(session, profile.viewport_width ?? 390, profile.viewport_height ?? 640);
      db.prepare("UPDATE profiles SET status = 'running', updated_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        profileId,
      );
      broadcastToSubscribers(profileId, {
        type: 'meta',
        profileId,
        status: 'running',
        is_locked: false,
        elapsed_seconds: profile.elapsed_seconds,
      });
    }
    addLog(
      'security',
      'lock',
      `Unlocked "${profile.name}" — resumed from ${profile.elapsed_seconds}s.`,
      profileId,
    );
  }

  return getProfileById(profileId)!;
}

export async function restartProfile(profileId: string): Promise<void> {
  const profile = getProfileById(profileId);
  if (profile?.is_locked) {
    throw new Error(`Profile "${profile.name}" is locked. Unlock it before restarting.`);
  }
  await stopProfile(profileId);
  await startProfile(profileId);
}

export async function navigateProfile(profileId: string, url: string): Promise<string> {
  const profile = getProfileById(profileId);
  if (profile?.is_locked) {
    throw new Error(`Profile "${profile.name}" is locked. Unlock it to navigate.`);
  }
  const trimmed = url.trim();
  db.prepare('UPDATE profiles SET url = ?, updated_at = ? WHERE id = ?').run(
    trimmed || 'cpmp://home',
    new Date().toISOString(),
    profileId,
  );
  const session = activeSessions.get(profileId);
  if (!session) {
    await startProfile(profileId);
    return trimmed;
  }
  if (session.status === 'paused') {
    await resumeProfile(profileId);
  }
  const target = resolveNavigableUrl(trimmed, profileId);
  await session.page.goto(target, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch((err) => {
    addLog('warn', 'navigation', `Navigation error (${trimmed}): ${(err as Error).message}`, profileId);
  });
  session.currentUrl = trimmed.startsWith('cpmp://') ? trimmed : session.page.url();
  session.pageTitle = await session.page.title().catch(() => 'Page');
  try {
    const buf = await session.page.screenshot({ type: 'jpeg', quality: 75 });
    session.lastFrameBase64 = buf.toString('base64');
    broadcastToSubscribers(profileId, {
      type: 'frame',
      profileId,
      data: session.lastFrameBase64,
      url: session.currentUrl,
      title: session.pageTitle,
      status: session.status,
    });
  } catch {
    // ignore
  }
  return session.currentUrl;
}

export async function dispatchBrowserInput(
  profileId: string,
  action:
    | { type: 'click'; x: number; y: number }
    | { type: 'wheel'; deltaX: number; deltaY: number }
    | { type: 'type'; text: string }
    | { type: 'key'; key: string }
    | { type: 'back' }
    | { type: 'forward' }
    | { type: 'reload' },
): Promise<void> {
  const profile = getProfileById(profileId);
  if (profile?.is_locked) return;
  const session = activeSessions.get(profileId);
  if (!session || session.status !== 'running') return;
  const page = session.page;

  if (action.type === 'click') {
    await page.mouse.click(action.x, action.y);
  } else if (action.type === 'wheel') {
    await page.mouse.wheel(action.deltaX, action.deltaY);
  } else if (action.type === 'type') {
    await page.keyboard.type(action.text);
  } else if (action.type === 'key') {
    await page.keyboard.press(action.key);
  } else if (action.type === 'back') {
    await page.goBack({ timeout: 5000 }).catch(() => {});
  } else if (action.type === 'forward') {
    await page.goForward({ timeout: 5000 }).catch(() => {});
  } else if (action.type === 'reload') {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 10000 }).catch(() => {});
  }

  // Trigger quick frame update so UI feels ultra-responsive
  setTimeout(async () => {
    try {
      const buf = await page.screenshot({ type: 'jpeg', quality: 75 });
      session.lastFrameBase64 = buf.toString('base64');
      broadcastToSubscribers(profileId, {
        type: 'frame',
        profileId,
        data: session.lastFrameBase64,
        url: session.currentUrl,
        title: session.pageTitle,
        status: session.status,
      });
    } catch {
      // ignore if closed
    }
  }, 60);
}

export async function updateProfileViewport(profileId: string, width: number, height: number, zoom: number): Promise<void> {
  const w = Math.max(280, Math.min(1280, Math.round(width)));
  const h = Math.max(360, Math.min(1400, Math.round(height)));
  const z = Math.max(0.5, Math.min(2.0, Math.round(zoom * 100) / 100));

  db.prepare('UPDATE profiles SET viewport_width = ?, viewport_height = ?, zoom = ?, updated_at = ? WHERE id = ?').run(
    w,
    h,
    z,
    new Date().toISOString(),
    profileId,
  );

  const session = activeSessions.get(profileId);
  if (session && session.status === 'running') {
    await session.page.setViewportSize({ width: w, height: h }).catch(() => {});
    await session.page
      .evaluate((zoomVal) => {
        document.documentElement.style.zoom = String(zoomVal);
      }, z)
      .catch(() => {});
    await startScreencastForSession(session, w, h);
  }
}

export async function autoFillProfileCredential(
  profileId: string,
  credentialId: string,
  submitAfterFill = false,
): Promise<{ filledFields: number }> {
  const session = activeSessions.get(profileId);
  if (!session || session.status !== 'running') {
    throw new Error('Start the browser profile before auto-filling credentials.');
  }
  const cred = getDecryptedCredentialById(credentialId);
  if (!cred || cred.profile_id !== profileId) {
    throw new Error('Credential not found for this profile.');
  }

  const userValue = cred.username || cred.user_id || '';
  const result = await session.page.evaluate(
    ({ username, password, shouldSubmit }) => {
      let filled = 0;
      const userInput = document.querySelector<HTMLInputElement>(
        'input[type="email"], input[name*="user" i], input[name*="login" i], input[name*="id" i], input[type="text"]',
      );
      const passInput = document.querySelector<HTMLInputElement>('input[type="password"]');

      if (userInput && username) {
        userInput.focus();
        userInput.value = username;
        userInput.dispatchEvent(new Event('input', { bubbles: true }));
        userInput.dispatchEvent(new Event('change', { bubbles: true }));
        filled++;
      }
      if (passInput && password) {
        passInput.focus();
        passInput.value = password;
        passInput.dispatchEvent(new Event('input', { bubbles: true }));
        passInput.dispatchEvent(new Event('change', { bubbles: true }));
        filled++;
      }
      if (shouldSubmit && (passInput?.form || userInput?.form)) {
        const form = passInput?.form || userInput?.form;
        if (form) form.requestSubmit();
      }
      return filled;
    },
    { username: userValue, password: cred.password, shouldSubmit: submitAfterFill },
  );

  addLog(
    'security',
    'autofill',
    `User-confirmed auto-fill applied "${cred.label}" (${result} field${result === 1 ? '' : 's'}) in profile ${profileId}.`,
    profileId,
  );
  return { filledFields: result };
}

export async function clearProfileHistoryData(
  profileId: string,
  options: {
    history?: boolean;
    cache?: boolean;
    cookies?: boolean;
    downloads?: boolean;
    siteData?: boolean;
  },
): Promise<void> {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Profile not found.');

  const session = activeSessions.get(profileId);
  const wasRunning = Boolean(session && session.status === 'running');

  if (session && session.status !== 'stopped') {
    if (options.cookies) {
      await session.context.clearCookies().catch(() => {});
    }
    if (session.cdp) {
      if (options.cache) {
        await session.cdp.send('Network.clearBrowserCache').catch(() => {});
      }
      if (options.siteData) {
        const origin = await session.page.evaluate(() => window.location.origin).catch(() => '');
        if (origin && origin.startsWith('http')) {
          await session.cdp
            .send('Storage.clearDataForOrigin', {
              origin,
              storageTypes: 'all',
            })
            .catch(() => {});
        }
        await session.page
          .evaluate(() => {
            try {
              localStorage.clear();
              sessionStorage.clear();
            } catch {}
          })
          .catch(() => {});
      }
    }
  }

  // Also wipe on-disk Chromium History/Downloads/Cache files cleanly
  if (options.history || options.downloads || options.cache || options.cookies || options.siteData) {
    if (wasRunning) {
      await stopProfile(profileId);
    }
    const defaultDir = path.join(profile.user_data_dir, 'Default');
    const removeIfPresent = (relPath: string) => {
      const target = path.join(defaultDir, relPath);
      if (fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    };
    if (options.history) {
      removeIfPresent('History');
      removeIfPresent('History-journal');
      removeIfPresent('Visited Links');
    }
    if (options.downloads) {
      removeIfPresent('DownloadMetadata');
    }
    if (options.cookies) {
      removeIfPresent('Cookies');
      removeIfPresent('Cookies-journal');
    }
    if (options.cache) {
      removeIfPresent('Cache');
      removeIfPresent('Code Cache');
      removeIfPresent('GPUCache');
    }
    if (options.siteData) {
      removeIfPresent('Local Storage');
      removeIfPresent('Session Storage');
      removeIfPresent('IndexedDB');
      removeIfPresent('Service Worker');
    }
    if (wasRunning) {
      await startProfile(profileId);
    }
  }

  const clearedItems = Object.entries(options)
    .filter(([, v]) => Boolean(v))
    .map(([k]) => k)
    .join(', ');
  addLog(
    'info',
    'privacy',
    `Cleared (${clearedItems || 'selected data'}) for "${profile.name}". Saved passwords preserved.`,
    profileId,
  );
}

export async function stopAllProfiles(): Promise<void> {
  const ids = Array.from(activeSessions.keys());
  for (const id of ids) {
    await stopProfile(id);
  }
}

export function deleteProfileDataOnDisk(profileId: string): void {
  const dir = path.resolve(PROFILES_ROOT, profileId);
  if (dir.startsWith(PROFILES_ROOT + path.sep) && fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
