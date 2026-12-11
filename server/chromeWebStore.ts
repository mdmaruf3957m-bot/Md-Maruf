import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import AdmZip from 'adm-zip';
import {
  PROFILES_ROOT,
  addLog,
  db,
  getProfileById,
  listProfileExtensions,
} from './db.ts';
import type { ChromeWebStoreItem, ProfileExtension } from '../shared/types.ts';

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
const EXT_ID_REGEX = /^[a-p]{32}$/;
const MAX_CRX_BYTES = 50 * 1024 * 1024; // 50 MB safety cap

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .trim();
}

export function extractChromeExtensionId(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) return null;
  if (EXT_ID_REGEX.test(trimmed)) return trimmed;

  const urlMatch = trimmed.match(/(?:chromewebstore\.google\.com|chrome\.google\.com\/webstore)\/detail\/(?:[^/?#]+\/)?([a-p]{32})/i);
  if (urlMatch && EXT_ID_REGEX.test(urlMatch[1].toLowerCase())) {
    return urlMatch[1].toLowerCase();
  }
  return null;
}

export async function fetchChromeWebStoreDetail(extensionId: string): Promise<ChromeWebStoreItem> {
  const cleanId = extensionId.toLowerCase();
  if (!EXT_ID_REGEX.test(cleanId)) {
    throw new Error('Invalid Chrome Web Store extension ID.');
  }

  const detailUrl = `https://chromewebstore.google.com/detail/_/${cleanId}?hl=en`;
  const res = await fetch(detailUrl, {
    headers: { 'User-Agent': CHROME_UA, 'Accept-Language': 'en-US,en;q=0.9' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`Chrome Web Store lookup returned HTTP ${res.status}.`);
  }
  const html = await res.text();
  const rawTitle = html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] || '';
  const rawDesc = html.match(/<meta property="og:description" content="([^"]*)"/)?.[1] || '';
  const rawIcon = html.match(/<meta property="og:image" content="([^"]*)"/)?.[1] || '';
  const canonicalUrl = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1] || `https://chromewebstore.google.com/detail/${cleanId}`;
  const rating = html.match(/<span class="Vq0ZA">([^<]+)<\/span>/)?.[1] || '';
  const publisher = html.match(/<span class="cJI8ee[^"]*">([^<]+)<\/span>/)?.[1] || 'Chrome Web Store';

  const cleanName = decodeHtmlEntities(rawTitle.replace(/\s*-\s*Chrome Web Store\s*$/i, '')) || cleanId;
  const cleanDesc = decodeHtmlEntities(rawDesc) || 'Extension installed from the Chrome Web Store.';

  return {
    id: cleanId,
    name: cleanName,
    description: cleanDesc,
    publisher: decodeHtmlEntities(publisher).replace(/\/$/, ''),
    rating: decodeHtmlEntities(rating),
    iconUrl: rawIcon,
    detailUrl: canonicalUrl,
  };
}

export async function searchChromeWebStore(query: string): Promise<ChromeWebStoreItem[]> {
  const trimmed = (query || '').trim();
  if (!trimmed) return [];

  const directId = extractChromeExtensionId(trimmed);
  if (directId) {
    const item = await fetchChromeWebStoreDetail(directId);
    return [item];
  }

  const searchUrl = `https://chromewebstore.google.com/search/${encodeURIComponent(trimmed)}?hl=en`;
  const res = await fetch(searchUrl, {
    headers: { 'User-Agent': CHROME_UA, 'Accept-Language': 'en-US,en;q=0.9' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`Chrome Web Store search returned HTTP ${res.status}.`);
  }
  const html = await res.text();

  const items: ChromeWebStoreItem[] = [];
  const seen = new Set<string>();
  const marker = 'data-item-id="';
  let cursor = 0;

  while (items.length < 24) {
    const start = html.indexOf(marker, cursor);
    if (start === -1) break;
    const idStart = start + marker.length;
    const idEnd = html.indexOf('"', idStart);
    if (idEnd === -1) break;

    const id = html.slice(idStart, idEnd).toLowerCase();
    const nextStart = html.indexOf(marker, idEnd);
    const cardHtml = html.slice(start, nextStart === -1 ? start + 7000 : Math.min(nextStart, start + 7000));
    cursor = idEnd + 1;

    if (!EXT_ID_REGEX.test(id) || seen.has(id)) continue;
    seen.add(id);

    const hrefMatch = cardHtml.match(/href="\.\/detail\/([^/"]+)\/([a-p]{32})"/i);
    const slug = hrefMatch?.[1] || '_';
    const nameMatch = cardHtml.match(/<h2 class="CiI2if">([\s\S]*?)<\/h2>/);
    const iconMatch = cardHtml.match(/<div class="KB5Wr">\s*<img[^>]*src="([^"]+)"/i);
    const pubMatch = cardHtml.match(/<span class="cJI8ee[^"]*">([\s\S]*?)<\/span>/);
    const ratingMatch = cardHtml.match(/<span class="Vq0ZA">([\s\S]*?)<\/span>/);
    const descMatch = cardHtml.match(/<p class="g3IrHd"[^>]*>([\s\S]*?)<\/p>/);
    const featured = cardHtml.includes('aria-label="Featured badge"') || cardHtml.includes('>Featured<');

    const name = decodeHtmlEntities((nameMatch?.[1] || '').replace(/<[^>]+>/g, ''));
    if (!name) continue;

    items.push({
      id,
      name,
      description: decodeHtmlEntities((descMatch?.[1] || '').replace(/<[^>]+>/g, '')) || 'Chrome Web Store extension',
      publisher: decodeHtmlEntities((pubMatch?.[1] || 'Chrome Web Store').replace(/<[^>]+>/g, '')).replace(/\/$/, ''),
      rating: decodeHtmlEntities(ratingMatch?.[1] || ''),
      iconUrl: iconMatch?.[1] || '',
      detailUrl: `https://chromewebstore.google.com/detail/${slug}/${id}`,
      featured,
    });
  }

  return items;
}

function extractZipPayloadFromCrx(crxBuffer: Buffer): Buffer {
  if (crxBuffer.length < 16) {
    throw new Error('Downloaded extension archive is empty or truncated.');
  }
  const magic = crxBuffer.subarray(0, 4).toString('utf8');
  if (magic === 'Cr24') {
    const version = crxBuffer.readUInt32LE(4);
    let zipOffset = 0;
    if (version === 3) {
      const headerSize = crxBuffer.readUInt32LE(8);
      zipOffset = 12 + headerSize;
    } else if (version === 2) {
      const pubKeyLen = crxBuffer.readUInt32LE(8);
      const sigLen = crxBuffer.readUInt32LE(12);
      zipOffset = 16 + pubKeyLen + sigLen;
    } else {
      throw new Error(`Unsupported CRX format version (${version}).`);
    }
    if (zipOffset <= 0 || zipOffset >= crxBuffer.length) {
      throw new Error('Corrupted CRX header offset.');
    }
    return crxBuffer.subarray(zipOffset);
  }
  // Fallback if server returned raw ZIP bytes
  if (crxBuffer[0] === 0x50 && crxBuffer[1] === 0x4b) {
    return crxBuffer;
  }
  throw new Error('Downloaded payload is not a valid CRX or ZIP archive.');
}

function resolveManifestLocalizedString(
  rawValue: string | undefined,
  extDir: string,
  defaultLocale?: string,
): string {
  if (!rawValue) return '';
  const match = rawValue.match(/^__MSG_([a-zA-Z0-9_@]+)__$/);
  if (!match) return rawValue;
  const key = match[1];
  const candidateLocales = Array.from(new Set([defaultLocale, 'en', 'en_US', 'en_GB'].filter(Boolean) as string[]));
  for (const loc of candidateLocales) {
    const msgPath = path.join(extDir, '_locales', loc, 'messages.json');
    if (fs.existsSync(msgPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(msgPath, 'utf8')) as Record<string, { message?: string }>;
        const entry = parsed[key] || parsed[key.toLowerCase()];
        if (entry?.message) return entry.message;
      } catch {
        // ignore malformed locale json
      }
    }
  }
  return rawValue;
}

export async function installChromeWebStoreExtension(
  profileId: string,
  extensionIdOrUrl: string,
  metadata?: Partial<ChromeWebStoreItem>,
): Promise<ProfileExtension> {
  const profile = getProfileById(profileId);
  if (!profile) throw new Error('Profile not found.');

  const extId = extractChromeExtensionId(extensionIdOrUrl);
  if (!extId) {
    throw new Error('Provide a valid 32-character Chrome Web Store Extension ID or URL.');
  }

  const existing = db
    .prepare('SELECT id FROM extensions WHERE profile_id = ? AND catalog_id = ?')
    .get(profileId, extId) as { id: string } | undefined;
  if (existing) {
    return listProfileExtensions(profileId).find((e) => e.id === existing.id)!;
  }

  // Download genuine CRX package from Chrome Web Store update endpoint
  const crxUrl = `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=134.0.0.0&acceptformat=crx2,crx3&x=id%3D${extId}%26uc`;
  const crxRes = await fetch(crxUrl, {
    headers: { 'User-Agent': CHROME_UA },
    signal: AbortSignal.timeout(25000),
  });

  if (crxRes.status === 204) {
    throw new Error('Extension package is unavailable from Chrome Web Store (may be deprecated or Manifest V2-only).');
  }
  if (!crxRes.ok) {
    throw new Error(`Failed to download Chrome Web Store package (HTTP ${crxRes.status}).`);
  }

  const arrayBuf = await crxRes.arrayBuffer();
  if (arrayBuf.byteLength === 0) {
    throw new Error('Chrome Web Store returned an empty CRX package.');
  }
  if (arrayBuf.byteLength > MAX_CRX_BYTES) {
    throw new Error('Extension package exceeds the 50 MB safety limit.');
  }

  const zipBuffer = extractZipPayloadFromCrx(Buffer.from(arrayBuf));
  const zip = new AdmZip(zipBuffer);

  const safeSlug = `cws_${extId}`;
  const extDir = path.resolve(PROFILES_ROOT, profileId, 'extensions', safeSlug);
  const profileExtRoot = path.resolve(PROFILES_ROOT, profileId, 'extensions');
  if (!extDir.startsWith(profileExtRoot + path.sep)) {
    throw new Error('Invalid extension storage path.');
  }

  if (fs.existsSync(extDir)) {
    fs.rmSync(extDir, { recursive: true, force: true });
  }
  fs.mkdirSync(extDir, { recursive: true });

  // Safe Zip-Slip-protected extraction
  for (const entry of zip.getEntries()) {
    const cleanEntryName = entry.entryName.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanEntryName || cleanEntryName.includes('..')) continue;
    const targetPath = path.resolve(extDir, cleanEntryName);
    if (!targetPath.startsWith(extDir + path.sep)) continue;

    if (entry.isDirectory) {
      fs.mkdirSync(targetPath, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, entry.getData());
    }
  }

  const manifestPath = path.join(extDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    fs.rmSync(extDir, { recursive: true, force: true });
    throw new Error('Unpacked CRX archive does not contain a valid manifest.json.');
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    name?: string;
    version?: string;
    description?: string;
    default_locale?: string;
    permissions?: unknown[];
    manifest_version?: number;
  };

  const resolvedName =
    resolveManifestLocalizedString(manifest.name, extDir, manifest.default_locale) ||
    metadata?.name ||
    extId;
  const resolvedDesc =
    resolveManifestLocalizedString(manifest.description, extDir, manifest.default_locale) ||
    metadata?.description ||
    'Installed directly from Chrome Web Store.';
  const version = String(manifest.version || '1.0.0');
  const permissions = Array.isArray(manifest.permissions)
    ? manifest.permissions.map(String)
    : [];

  const dbId = `ext_${crypto.randomBytes(6).toString('hex')}`;
  const storeUrl = metadata?.detailUrl || `https://chromewebstore.google.com/detail/${extId}`;
  const iconUrl = metadata?.iconUrl || '';
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO extensions (
      id, profile_id, catalog_id, name, version, description, enabled, source, permissions_json, manifest_path, icon_url, store_url, installed_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, 'chrome-web-store', ?, ?, ?, ?, ?)`,
  ).run(
    dbId,
    profileId,
    extId,
    resolvedName,
    version,
    resolvedDesc,
    JSON.stringify(permissions),
    manifestPath,
    iconUrl,
    storeUrl,
    now,
  );

  addLog(
    'info',
    'extensions',
    `Installed "${resolvedName}" v${version} (${extId}) from Chrome Web Store onto "${profile.name}".`,
    profileId,
  );

  return listProfileExtensions(profileId).find((e) => e.id === dbId)!;
}
