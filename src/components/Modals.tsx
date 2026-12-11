import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  HardDrive,
  KeyRound,
  Lock,
  Monitor,
  Play,
  Plus,
  Puzzle,
  RotateCw,
  Search,
  Shield,
  ShieldCheck,
  Star,
  Store,
  Trash2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BrowserProfile,
  CatalogExtension,
  ChromeWebStoreItem,
  DetectedSystemChromeProfile,
  ProfileExtension,
  StoredCredential,
} from '../../shared/types';
import { LiveMobileViewport } from './LiveMobileViewport';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-2xl',
  children,
}) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
    <div
      className={`w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-xl bg-[#0b122b] border border-blue-500/40 shadow-2xl overflow-hidden`}
    >
      <div className="flex items-center justify-between gap-4 px-5 py-3.5 bg-[#0e1738] border-b border-slate-800">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-white truncate">{title}</h2>
          {subtitle && <p className="text-xs text-slate-400 truncate mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5 overflow-y-auto flex-1">{children}</div>
    </div>
  </div>
);

/* 1. Clear History Confirmation Modal */
export const ClearHistoryModal: React.FC<{
  profile: BrowserProfile | null;
  allProfilesMode?: boolean;
  onClose: () => void;
  onConfirm: (opts: {
    history: boolean;
    cache: boolean;
    cookies: boolean;
    downloads: boolean;
    siteData: boolean;
  }) => Promise<void>;
}> = ({ profile, allProfilesMode = false, onClose, onConfirm }) => {
  const [opts, setOpts] = useState({
    history: true,
    cache: true,
    cookies: true,
    downloads: true,
    siteData: true,
  });
  const [busy, setBusy] = useState(false);

  const items = [
    { key: 'history' as const, label: 'Browsing History', desc: 'Visited URLs and navigation history database' },
    { key: 'cache' as const, label: 'Cached Images & Files', desc: 'Temporary disk and network cache' },
    { key: 'cookies' as const, label: 'Cookies & Active Logins', desc: 'Session and persistent site cookies' },
    { key: 'downloads' as const, label: 'Download History', desc: 'Download metadata records' },
    { key: 'siteData' as const, label: 'Site Data (localStorage / IndexedDB)', desc: 'Client-side web app storage and service workers' },
  ];

  return (
    <ModalShell
      title={allProfilesMode ? 'Clear History — All Profiles' : `Clear History — ${profile?.name}`}
      subtitle="Select browser data categories to remove. Saved encrypted passwords are never deleted."
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <div className="space-y-2.5 mb-5">
        {items.map((item) => (
          <label
            key={item.key}
            className="flex items-start gap-3 p-3 rounded-lg bg-[#070c1f] border border-slate-800 hover:border-slate-700 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={opts[item.key]}
              onChange={(e) => setOpts((prev) => ({ ...prev, [item.key]: e.target.checked }))}
              className="mt-0.5 rounded border-slate-600 bg-slate-900 text-red-600 focus:ring-red-500"
            />
            <div>
              <div className="text-sm font-medium text-white">{item.label}</div>
              <div className="text-xs text-slate-400">{item.desc}</div>
            </div>
          </label>
        ))}
      </div>

      <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 mb-5">
        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
        <span>
          This action permanently wipes selected browser session data {allProfilesMode ? 'across all profiles' : `for ${profile?.name}`}. Saved vault credentials remain intact.
        </span>
      </div>

      <div className="flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || !Object.values(opts).some(Boolean)}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm(opts);
              onClose();
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          {busy ? 'Clearing...' : 'Confirm Clear Selected Data'}
        </button>
      </div>
    </ModalShell>
  );
};

/* 2. Extensions Manager Modal */
export const ExtensionsModal: React.FC<{
  profile: BrowserProfile;
  onClose: () => void;
  onChanged: () => void;
}> = ({ profile, onClose, onChanged }) => {
  const [tab, setTab] = useState<'installed' | 'webstore' | 'catalog' | 'custom'>('installed');
  const [installed, setInstalled] = useState<ProfileExtension[]>([]);
  const [catalog, setCatalog] = useState<CatalogExtension[]>([]);
  const [storeQuery, setStoreQuery] = useState('');
  const [storeResults, setStoreResults] = useState<ChromeWebStoreItem[]>([]);
  const [storeLoading, setStoreLoading] = useState(false);
  const [storeError, setStoreError] = useState('');
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [customName, setCustomName] = useState('');
  const [customVersion, setCustomVersion] = useState('1.0.0');
  const [customDesc, setCustomDesc] = useState('');
  const [customPerms, setCustomPerms] = useState('activeTab, storage');
  const [customScript, setCustomScript] = useState('// Runs on page load inside this profile\nconsole.log("Custom extension loaded");');
  const [statusMsg, setStatusMsg] = useState('');

  const loadData = async () => {
    const [extRes, catRes] = await Promise.all([
      fetch(`/api/profiles/${profile.id}/extensions`).then((r) => r.json()),
      fetch('/api/extensions/catalog').then((r) => r.json()),
    ]);
    setInstalled(extRes.extensions || []);
    setCatalog(catRes.catalog || []);
  };

  useEffect(() => {
    loadData();
  }, [profile.id]);

  const runWebStoreSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? storeQuery).trim();
    if (!q) return;
    if (queryOverride !== undefined) setStoreQuery(queryOverride);
    setStoreLoading(true);
    setStoreError('');
    try {
      const res = await fetch(`/api/extensions/webstore/search?q=${encodeURIComponent(q)}`).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      setStoreResults(res.results || []);
      if ((res.results || []).length === 0) {
        setStoreError(`No extensions found on Chrome Web Store matching "${q}".`);
      }
    } catch (err) {
      setStoreError((err as Error).message);
    } finally {
      setStoreLoading(false);
    }
  };

  const handleInstallWebStore = async (item: ChromeWebStoreItem) => {
    setInstallingId(item.id);
    setStoreError('');
    try {
      const res = await fetch(`/api/profiles/${profile.id}/extensions/install-webstore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extensionId: item.id,
          name: item.name,
          description: item.description,
          iconUrl: item.iconUrl,
          detailUrl: item.detailUrl,
        }),
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      setStatusMsg(`Installed "${res.extension?.name || item.name}" from Chrome Web Store into ${profile.name}.`);
      await loadData();
      onChanged();
    } catch (err) {
      setStoreError((err as Error).message);
    } finally {
      setInstallingId(null);
    }
  };

  return (
    <ModalShell
      title={`Extensions Manager — ${profile.name}`}
      subtitle="Search & install Chrome Web Store extensions, curated MV3 tools, or unpacked local extensions per profile."
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3 mb-4">
        <button
          type="button"
          onClick={() => setTab('installed')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tab === 'installed' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          Installed ({installed.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('webstore')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tab === 'webstore' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          <Store className="w-3.5 h-3.5" />
          Chrome Web Store
        </button>
        <button
          type="button"
          onClick={() => setTab('catalog')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tab === 'catalog' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          Trusted Catalog
        </button>
        <button
          type="button"
          onClick={() => setTab('custom')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tab === 'custom' ? 'bg-purple-600 text-white' : 'bg-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          Install Unpacked MV3
        </button>
      </div>

      {statusMsg && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      {tab === 'installed' && (
        <div className="space-y-3">
          {installed.length === 0 ? (
            <div className="text-center py-8 text-sm text-slate-400">
              No extensions installed in {profile.name}. Switch to Chrome Web Store or Trusted Catalog to add one.
            </div>
          ) : (
            installed.map((ext) => (
              <div
                key={ext.id}
                className="p-3.5 rounded-lg bg-[#070c1f] border border-slate-800 flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {ext.icon_url ? (
                    <img
                      src={ext.icon_url}
                      alt={ext.name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-lg object-cover bg-slate-900 border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-lg bg-purple-600/20 border border-purple-500/30 flex items-center justify-center shrink-0">
                      <Puzzle className="w-4 h-4 text-purple-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">{ext.name}</span>
                      <span className="text-xs font-mono text-slate-400 tabular-nums">v{ext.version}</span>
                      <span className="text-[11px] text-slate-400">
                        · {ext.source === 'chrome-web-store' ? 'Chrome Web Store' : ext.source === 'trusted-catalog' ? 'Trusted Catalog' : 'Unpacked MV3'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{ext.description}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 mt-2 font-mono">
                      <span>Permissions: {ext.permissions.length > 0 ? ext.permissions.join(', ') : 'None'}</span>
                      {ext.store_url && (
                        <a
                          href={ext.store_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-400 hover:underline font-sans"
                        >
                          Store Page <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/extensions/${ext.id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ enabled: !ext.enabled }),
                      });
                      await loadData();
                      onChanged();
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      ext.enabled
                        ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-slate-800 text-slate-400 border border-slate-700'
                    }`}
                  >
                    {ext.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/extensions/${ext.id}`, { method: 'DELETE' });
                      setStatusMsg(`Removed "${ext.name}".`);
                      await loadData();
                      onChanged();
                    }}
                    className="p-1.5 rounded-md bg-red-600/20 hover:bg-red-600/40 text-red-400 transition-colors"
                    title="Remove Extension"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'webstore' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runWebStoreSearch();
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={storeQuery}
                onChange={(e) => setStoreQuery(e.target.value)}
                placeholder="Search Chrome Web Store (e.g. Dark Reader, Bitwarden) or paste Extension ID / URL..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              disabled={storeLoading || !storeQuery.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              {storeLoading ? 'Searching...' : 'Search Store'}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-400 mr-1">Popular searches:</span>
            {['Dark Reader', 'uBlock Origin Lite', 'Bitwarden', 'JSON Formatter', 'React Developer Tools'].map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => runWebStoreSearch(term)}
                className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors whitespace-nowrap"
              >
                {term}
              </button>
            ))}
          </div>

          {storeError && (
            <div className="px-3 py-2 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-300">
              {storeError}
            </div>
          )}

          {storeLoading ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Searching Chrome Web Store catalog...
            </div>
          ) : storeResults.length === 0 ? (
            <div className="p-6 rounded-lg bg-[#070c1f] border border-slate-800 text-center text-xs text-slate-400">
              Enter an extension name, Chrome Web Store URL, or 32-character Extension ID above to search and install directly as an unpacked Chromium extension.
            </div>
          ) : (
            <div className="space-y-2.5">
              {storeResults.map((item) => {
                const isInstalled = installed.some((i) => i.catalog_id === item.id);
                const isBusy = installingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-lg bg-[#070c1f] border border-slate-800 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {item.iconUrl ? (
                        <img
                          src={item.iconUrl}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-lg object-cover bg-slate-900 border border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0">
                          <Store className="w-5 h-5 text-blue-400" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white">{item.name}</span>
                          {item.rating && (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-300 font-mono tabular-nums">
                              <Star className="w-3 h-3 fill-current" />
                              {item.rating}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400">· {item.publisher}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">{item.description}</p>
                        <div className="flex flex-wrap items-center gap-3 mt-1.5 text-[11px] text-slate-500 font-mono">
                          <span>ID: {item.id}</span>
                          <a
                            href={item.detailUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-400 hover:underline font-sans"
                          >
                            View in Store <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isInstalled || isBusy || Boolean(installingId)}
                      onClick={() => handleInstallWebStore(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-400 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      {isBusy ? 'Installing...' : isInstalled ? 'Installed' : 'Install'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'catalog' && (
        <div className="space-y-3">
          {catalog.map((item) => {
            const isInstalled = installed.some((i) => i.catalog_id === item.id);
            return (
              <div
                key={item.id}
                className="p-3.5 rounded-lg bg-[#070c1f] border border-slate-800 flex items-start justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span className="text-sm font-semibold text-white">{item.name}</span>
                    <span className="text-xs font-mono text-slate-400">v{item.version}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{item.description}</p>
                  <div className="text-[11px] text-slate-400 mt-2">
                    Publisher: {item.publisher} · Permissions: {item.permissions.join(', ')}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isInstalled}
                  onClick={async () => {
                    await fetch(`/api/profiles/${profile.id}/extensions/install`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ catalogId: item.id }),
                    });
                    setStatusMsg(`Installed "${item.name}" into ${profile.name}.`);
                    await loadData();
                    onChanged();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  {isInstalled ? 'Installed' : 'Install'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'custom' && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!customName.trim()) return;
            await fetch(`/api/profiles/${profile.id}/extensions/install-custom`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name: customName,
                version: customVersion,
                description: customDesc,
                permissions: customPerms.split(',').map((s) => s.trim()).filter(Boolean),
                scriptCode: customScript,
              }),
            });
            setCustomName('');
            setStatusMsg('Installed custom unpacked MV3 extension.');
            setTab('installed');
            await loadData();
            onChanged();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Extension Name</label>
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="My Helper Extension"
                className="w-full px-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-sm text-white focus:outline-none focus:border-purple-500"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Version</label>
              <input
                type="text"
                value={customVersion}
                onChange={(e) => setCustomVersion(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-sm text-white font-mono focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Description</label>
            <input
              type="text"
              value={customDesc}
              onChange={(e) => setCustomDesc(e.target.value)}
              placeholder="What this extension does"
              className="w-full px-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-sm text-white focus:outline-none focus:border-purple-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Permissions (comma separated)</label>
            <input
              type="text"
              value={customPerms}
              onChange={(e) => setCustomPerms(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-purple-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Content Script (content.js)</label>
            <textarea
              rows={4}
              value={customScript}
              onChange={(e) => setCustomScript(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-xs text-slate-200 font-mono focus:outline-none focus:border-purple-500"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Package &amp; Install Extension
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
};

/* 3. Encrypted Credential Vault Modal */
export const CredentialVaultModal: React.FC<{
  profile: BrowserProfile;
  onClose: () => void;
  onChanged: () => void;
}> = ({ profile, onClose, onChanged }) => {
  const [vault, setVault] = useState<{ hasMasterPassword: boolean; unlocked: boolean }>({
    hasMasterPassword: false,
    unlocked: false,
  });
  const [credentials, setCredentials] = useState<StoredCredential[]>([]);
  const [masterInput, setMasterInput] = useState('');
  const [masterConfirm, setMasterConfirm] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmAutoFill, setConfirmAutoFill] = useState<{ cred: StoredCredential; submit: boolean } | null>(null);

  const [form, setForm] = useState({
    label: '',
    site_url: 'cpmp://home',
    username: '',
    user_id: '',
    password: '',
    auto_login: false,
  });

  const loadVault = async () => {
    const res = await fetch(`/api/profiles/${profile.id}/credentials`).then((r) => r.json());
    setCredentials(res.credentials || []);
    setVault(res.vault || { hasMasterPassword: false, unlocked: false });
  };

  useEffect(() => {
    loadVault();
  }, [profile.id]);

  const handleSetupMaster = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (masterInput.length < 6) {
      setError('Master password must be at least 6 characters.');
      return;
    }
    if (masterInput !== masterConfirm) {
      setError('Passwords do not match.');
      return;
    }
    const r = await fetch('/api/vault/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterPassword: masterInput }),
    });
    const data = await r.json();
    if (!r.ok) {
      setError(data.error || 'Failed to set master password.');
      return;
    }
    setMasterInput('');
    setMasterConfirm('');
    setNotice('Master Password created. Vault encrypted with AES-256-GCM.');
    await loadVault();
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const r = await fetch('/api/vault/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterPassword: masterInput }),
    });
    const data = await r.json();
    if (!r.ok) {
      setError(data.error || 'Invalid Master Password.');
      return;
    }
    setMasterInput('');
    await loadVault();
  };

  const handleSaveCred = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const endpoint = editingId ? `/api/credentials/${editingId}` : `/api/profiles/${profile.id}/credentials`;
    const method = editingId ? 'PATCH' : 'POST';
    const r = await fetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const data = await r.json();
    if (!r.ok) {
      setError(data.error || 'Failed to save credential.');
      return;
    }
    setForm({ label: '', site_url: 'cpmp://home', username: '', user_id: '', password: '', auto_login: false });
    setEditingId(null);
    setNotice('Encrypted credential saved.');
    await loadVault();
    onChanged();
  };

  return (
    <ModalShell
      title={`Saved Logins & Encrypted Vault — ${profile.name}`}
      subtitle="Credentials are encrypted with AES-256-GCM using a key derived from your Master Password."
      onClose={onClose}
      maxWidth="max-w-3xl"
    >
      {error && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-red-500/15 border border-red-500/35 text-xs text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-3 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      {!vault.hasMasterPassword ? (
        <form onSubmit={handleSetupMaster} className="p-4 rounded-xl bg-[#070c1f] border border-blue-500/40 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="w-4 h-4 text-blue-400" />
            Set Up Master Password (Required for Encrypted Vault)
          </div>
          <p className="text-xs text-slate-400">
            Create a Master Password to encrypt usernames, user IDs, and passwords locally. Credentials are never stored in plain text or transmitted externally.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="password"
              required
              minLength={6}
              value={masterInput}
              onChange={(e) => setMasterInput(e.target.value)}
              placeholder="New Master Password (min 6 chars)"
              className="px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
            />
            <input
              type="password"
              required
              minLength={6}
              value={masterConfirm}
              onChange={(e) => setMasterConfirm(e.target.value)}
              placeholder="Confirm Master Password"
              className="px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
            Create Master Password &amp; Unlock Vault
          </button>
        </form>
      ) : !vault.unlocked ? (
        <form onSubmit={handleUnlock} className="p-4 rounded-xl bg-[#070c1f] border border-amber-500/40 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Lock className="w-4 h-4 text-amber-400" />
            Credential Vault Locked ({credentials.length} encrypted entr{credentials.length === 1 ? 'y' : 'ies'})
          </div>
          <p className="text-xs text-slate-400">
            Enter your Master Password to decrypt and manage saved credentials for {profile.name}.
          </p>
          <div className="flex gap-2">
            <input
              type="password"
              required
              value={masterInput}
              onChange={(e) => setMasterInput(e.target.value)}
              placeholder="Enter Master Password"
              className="flex-1 px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              <Unlock className="w-3.5 h-3.5" />
              Unlock
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
              Vault Unlocked (AES-256-GCM)
            </span>
            <button
              type="button"
              onClick={async () => {
                await fetch('/api/vault/lock', { method: 'POST' });
                await loadVault();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              Lock Vault
            </button>
          </div>

          {/* Explicit Confirmation Overlay for Auto-Fill */}
          {confirmAutoFill && (
            <div className="p-4 rounded-xl bg-blue-950/70 border border-blue-500/60 space-y-3">
              <div className="text-sm font-semibold text-white">
                Confirm Auto-Fill for &ldquo;{confirmAutoFill.cred.label}&rdquo;
              </div>
              <p className="text-xs text-slate-300">
                Approve filling username ({confirmAutoFill.cred.username || confirmAutoFill.cred.user_id}) and password into {profile.name}&rsquo;s currently open webpage?
                {confirmAutoFill.submit ? ' This will also submit the login form.' : ''}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmAutoFill(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await fetch(`/api/profiles/${profile.id}/autofill`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        credentialId: confirmAutoFill.cred.id,
                        submit: confirmAutoFill.submit,
                        confirmed: true,
                      }),
                    });
                    const d = await r.json();
                    setConfirmAutoFill(null);
                    if (!r.ok) {
                      setError(d.error || 'Auto-fill failed.');
                    } else {
                      setNotice(`Filled ${d.filledFields} form field(s) in ${profile.name}.`);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
                >
                  Confirm &amp; Fill Now
                </button>
              </div>
            </div>
          )}

          {/* Add / Edit Credential Form */}
          <form onSubmit={handleSaveCred} className="p-4 rounded-xl bg-[#070c1f] border border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-200">
              {editingId ? 'Edit Saved Credential' : 'Add New Encrypted Login'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                placeholder="Account Label (e.g. Work Portal)"
                className="px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={form.site_url}
                onChange={(e) => setForm({ ...form, site_url: e.target.value })}
                placeholder="Site URL (https://...)"
                className="px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="Username / Email"
                className="px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
              />
              <input
                type="text"
                value={form.user_id}
                onChange={(e) => setForm({ ...form, user_id: e.target.value })}
                placeholder="User ID (Optional)"
                className="px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <input
                type="password"
                required={!editingId}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={editingId ? 'Leave blank to keep existing password' : 'Password'}
                className="flex-1 px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
              />
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.auto_login}
                  onChange={(e) => setForm({ ...form, auto_login: e.target.checked })}
                  className="rounded border-slate-600 bg-slate-900 text-blue-600"
                />
                Enable Auto-Login option
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold whitespace-nowrap"
              >
                {editingId ? 'Update Credential' : 'Save Encrypted'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setForm({ label: '', site_url: 'cpmp://home', username: '', user_id: '', password: '', auto_login: false });
                  }}
                  className="px-3 py-2 rounded-lg bg-slate-800 text-xs text-slate-300"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>

          {/* Saved Credentials List */}
          <div className="space-y-2.5">
            {credentials.length === 0 ? (
              <div className="text-center py-6 text-xs text-slate-400">
                No saved credentials for {profile.name} yet.
              </div>
            ) : (
              credentials.map((cred) => {
                const shown = Boolean(revealedIds[cred.id]);
                return (
                  <div
                    key={cred.id}
                    className="p-3.5 rounded-lg bg-[#070c1f] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-sm font-semibold text-white">{cred.label}</span>
                        <span className="text-xs font-mono text-slate-400 truncate">{cred.site_url}</span>
                      </div>
                      <div className="text-xs text-slate-300 font-mono">
                        User: {cred.username || '—'} · ID: {cred.user_id || '—'} · Pass:{' '}
                        <span>{shown ? cred.password : '••••••••••••'}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      <button
                        type="button"
                        onClick={() => setRevealedIds((p) => ({ ...p, [cred.id]: !p[cred.id] }))}
                        className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300"
                        title={shown ? 'Hide Password' : 'Show Password'}
                      >
                        {shown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmAutoFill({ cred, submit: false })}
                        className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold"
                      >
                        Auto-Fill
                      </button>
                      {cred.auto_login && (
                        <button
                          type="button"
                          onClick={() => setConfirmAutoFill({ cred, submit: true })}
                          className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold"
                        >
                          Auto-Login
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(cred.id);
                          setForm({
                            label: cred.label,
                            site_url: cred.site_url,
                            username: cred.username || '',
                            user_id: cred.user_id || '',
                            password: '',
                            auto_login: cred.auto_login,
                          });
                        }}
                        className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/credentials/${cred.id}`, { method: 'DELETE' });
                          await loadVault();
                          onChanged();
                        }}
                        className="p-1.5 rounded-md bg-red-600/20 hover:bg-red-600/40 text-red-400"
                        title="Delete Credential"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
};

/* 4. Profile Settings Modal */
export const ProfileSettingsModal: React.FC<{
  profile: BrowserProfile;
  onClose: () => void;
  onSaved: () => void;
  onDelete: () => Promise<void>;
  onDuplicate: () => Promise<void>;
}> = ({ profile, onClose, onSaved, onDelete, onDuplicate }) => {
  const [name, setName] = useState(profile.name);
  const [color, setColor] = useState(profile.color);
  const [url, setUrl] = useState(profile.url);
  const [width, setWidth] = useState(profile.viewport_width);
  const [height, setHeight] = useState(profile.viewport_height);
  const [zoom, setZoom] = useState(profile.zoom);
  const [autoRestart, setAutoRestart] = useState(profile.auto_restart);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const presets = [
    { label: 'Mobile Compact (360×640)', w: 360, h: 640 },
    { label: 'Pixel 8 (390×640)', w: 390, h: 640 },
    { label: 'Large Phone (430×844)', w: 430, h: 844 },
    { label: 'Tablet Portrait (768×1024)', w: 768, h: 1024 },
  ];

  const colors = ['#2563eb', '#7c3aed', '#16a34a', '#0ea5e9', '#ec4899', '#f59e0b'];

  return (
    <ModalShell
      title={`Profile Settings — ${profile.name}`}
      subtitle={`Isolated folder: ${profile.user_data_dir}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Profile Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Startup URL</label>
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1.5">Profile Accent Color</label>
          <div className="flex items-center gap-2">
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                style={{ backgroundColor: c }}
                className={`w-7 h-7 rounded-full border-2 transition-transform ${
                  color === c ? 'border-white scale-110' : 'border-transparent opacity-70 hover:opacity-100'
                }`}
              />
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1.5">Viewport Dimensions Preset</label>
          <div className="flex flex-wrap gap-2 mb-3">
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setWidth(p.w);
                  setHeight(p.h);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                  width === p.w && height === p.h
                    ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                    : 'bg-[#070c1f] border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Width (px)</label>
              <input
                type="number"
                min={280}
                max={1280}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value) || 390)}
                className="w-full px-3 py-1.5 rounded-lg bg-[#070c1f] border border-slate-700 text-xs text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Height (px)</label>
              <input
                type="number"
                min={360}
                max={1400}
                value={height}
                onChange={(e) => setHeight(Number(e.target.value) || 640)}
                className="w-full px-3 py-1.5 rounded-lg bg-[#070c1f] border border-slate-700 text-xs text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Zoom ({Math.round(zoom * 100)}%)</label>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full mt-2"
              />
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={autoRestart}
            onChange={(e) => setAutoRestart(e.target.checked)}
            className="rounded border-slate-600 bg-slate-900 text-blue-600"
          />
          Auto-restart this browser profile if Chromium exits unexpectedly
        </label>

        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                await onDuplicate();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplicate
            </button>
            <a
              href={`/api/profiles/${profile.id}/export`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
            >
              <Archive className="w-3.5 h-3.5" />
              Export Backup (.zip)
            </a>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600/20 hover:bg-red-600/35 text-red-400 text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await onDelete();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
              >
                Confirm Delete Profile
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await fetch(`/api/profiles/${profile.id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    name,
                    color,
                    url,
                    viewport_width: width,
                    viewport_height: height,
                    zoom,
                    auto_restart: autoRestart,
                  }),
                });
                await fetch(`/api/profiles/${profile.id}/viewport`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ width, height, zoom }),
                });
                onSaved();
                onClose();
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

/* 5. Full Screen / Maximized Profile Modal (Clear CAPTCHA & Form Interaction) */
export const FullscreenProfileModal: React.FC<{
  profile: BrowserProfile;
  onClose: () => void;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onToggleLock: () => void;
  onNavigate: (url: string) => void;
  onZoomChange: (zoom: number) => void;
  onOpenCredentials: () => void;
  onOpenClearHistory: () => void;
}> = ({
  profile,
  onClose,
  onStart,
  onResume,
  onRestart,
  onToggleLock,
  onNavigate,
  onZoomChange,
  onOpenCredentials,
  onOpenClearHistory,
}) => (
  <div className="fixed inset-0 z-50 flex flex-col bg-[#040713]">
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#0c142e] border-b border-blue-500/40">
      <div className="flex items-center gap-3">
        <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: profile.color }} />
        <h2 className="text-sm font-bold text-white">{profile.name} — Full Screen Browser View</h2>
        <span className="text-xs text-slate-400 font-mono">
          {profile.viewport_width}×{profile.viewport_height} · Zoom {Math.round(profile.zoom * 100)}%
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleLock}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            profile.is_locked
              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              : 'bg-slate-800 hover:bg-amber-500/20 text-slate-200'
          }`}
        >
          {profile.is_locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
          {profile.is_locked ? 'Unlock' : 'Lock'}
        </button>
        <button
          type="button"
          disabled={profile.is_locked}
          onClick={() => onZoomChange(Math.max(0.5, Number((profile.zoom - 0.15).toFixed(2))))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200"
        >
          <ZoomOut className="w-3.5 h-3.5" /> Zoom Out
        </button>
        <button
          type="button"
          disabled={profile.is_locked}
          onClick={() => onZoomChange(Math.min(2.0, Number((profile.zoom + 0.15).toFixed(2))))}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200"
        >
          <ZoomIn className="w-3.5 h-3.5" /> Zoom In
        </button>
        <button
          type="button"
          onClick={onOpenCredentials}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
        >
          <KeyRound className="w-3.5 h-3.5" /> Saved Logins
        </button>
        <button
          type="button"
          onClick={onOpenClearHistory}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white"
        >
          <Trash2 className="w-3.5 h-3.5" /> Clear History
        </button>
        <button
          type="button"
          disabled={profile.is_locked}
          onClick={onRestart}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs text-slate-200"
        >
          <RotateCw className="w-3.5 h-3.5" /> Restart
        </button>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
        >
          <X className="w-3.5 h-3.5" /> Exit Full Screen
        </button>
      </div>
    </div>

    <div className="flex-1 flex items-center justify-center p-4 overflow-auto">
      <div className="w-full max-w-[680px]">
        <LiveMobileViewport
          profile={profile}
          panelHeight={640}
          isMaximized
          onStart={onStart}
          onResume={onResume}
          onToggleLock={onToggleLock}
          onNavigate={onNavigate}
        />
      </div>
    </div>
  </div>
);

/* 6. Import Existing Chrome Profiles Modal */
export const ImportChromeModal: React.FC<{
  onClose: () => void;
  onImported: () => void;
}> = ({ onClose, onImported }) => {
  const [userDataDir, setUserDataDir] = useState('');
  const [detectedDir, setDetectedDir] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<DetectedSystemChromeProfile[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [resultMsg, setResultMsg] = useState('');
  const [error, setError] = useState('');

  const scan = async (dir?: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/chrome/scan-profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userDataDir: dir || undefined }),
      }).then((r) => r.json());
      setDetectedDir(res.userDataDir || null);
      setProfiles(res.profiles || []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    scan();
  }, []);

  const selectedItems = profiles.filter((p) => selected[p.directoryName]);

  return (
    <ModalShell
      title="Import Existing Chrome Profiles"
      subtitle="Safely detect and clone existing Google Chrome profiles without altering originals or extracting OS passwords."
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <input
            type="text"
            value={userDataDir}
            onChange={(e) => setUserDataDir(e.target.value)}
            placeholder={detectedDir || 'Chrome User Data directory path (auto-detected)'}
            className="flex-1 px-3 py-2 rounded-lg bg-[#070c1f] border border-slate-700 text-xs text-white font-mono focus:outline-none focus:border-blue-500"
          />
          <button
            type="button"
            onClick={() => scan(userDataDir)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Scan Path
          </button>
        </div>

        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>
            Non-destructive import: creates a pre-import backup automatically and copies only bookmarks, preferences, and icons into an isolated manager profile. Original Chrome profiles remain untouched.
          </span>
        </div>

        {error && <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/30 text-xs text-red-300">{error}</div>}
        {resultMsg && (
          <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
            {resultMsg}
          </div>
        )}

        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400">Scanning Chrome User Data directory...</div>
        ) : profiles.length === 0 ? (
          <div className="p-6 rounded-xl bg-[#070c1f] border border-slate-800 text-center space-y-2">
            <div className="text-sm font-medium text-slate-200">No existing desktop Chrome profiles detected in this path</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Checked: <span className="font-mono">{detectedDir || 'Default OS Chrome User Data paths'}</span>. On your Windows PC, Chrome profiles at{' '}
              <span className="font-mono">%LOCALAPPDATA%\Google\Chrome\User Data</span> are detected automatically by the Windows desktop app or by specifying the folder above.
            </p>
          </div>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {profiles.map((p) => (
              <label
                key={p.directoryName}
                className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#070c1f] border border-slate-800 hover:border-blue-500/40 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={Boolean(selected[p.directoryName])}
                    onChange={(e) => setSelected((prev) => ({ ...prev, [p.directoryName]: e.target.checked }))}
                    className="rounded border-slate-600 bg-slate-900 text-blue-600"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{p.displayName}</div>
                    <div className="text-xs text-slate-400 font-mono truncate">
                      {p.directoryName} {p.email ? `· ${p.email}` : ''} · {p.sizeMb} MB
                    </div>
                  </div>
                </div>
              </label>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-800 text-xs font-semibold text-slate-300">
            Close
          </button>
          <button
            type="button"
            disabled={importing || selectedItems.length === 0}
            onClick={async () => {
              setImporting(true);
              setError('');
              try {
                const res = await fetch('/api/chrome/import-profiles', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    profiles: selectedItems,
                    userDataDir: userDataDir || undefined,
                  }),
                }).then((r) => r.json());
                if (res.error) throw new Error(res.error);
                setResultMsg(`Imported ${res.imported?.length || 0} profile(s). Backup saved.`);
                onImported();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setImporting(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-semibold"
          >
            <Check className="w-3.5 h-3.5" />
            {importing ? 'Importing...' : `Import Selected (${selectedItems.length})`}
          </button>
        </div>
      </div>
    </ModalShell>
  );
};

/* 7. Download Windows App (.EXE) & Backup Modal */
export const DownloadsModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [status, setStatus] = useState<{
    installer: { available: boolean; filename: string; sizeBytes: number; url: string };
    portable: { available: boolean; filename: string; sizeBytes: number; url: string };
    sourceZip: { available: boolean; filename: string; url: string };
    backupZip: { available: boolean; filename: string; url: string };
    buildState?: { building: boolean; lastError: string | null; lastLine: string };
  } | null>(null);

  const loadStatus = () => {
    fetch('/api/downloads/status')
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => {});
  };

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    if (!status?.buildState?.building) return;
    const t = setInterval(loadStatus, 2000);
    return () => clearInterval(t);
  }, [status?.buildState?.building]);

  const triggerBuild = async () => {
    await fetch('/api/downloads/build-windows', { method: 'POST' });
    loadStatus();
  };

  const [downloadingKey, setDownloadingKey] = useState<'installer' | 'portable' | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const downloadChunkedExe = async (
    key: 'installer' | 'portable',
    filename: string,
    totalBytes: number,
  ) => {
    setDownloadingKey(key);
    setDownloadProgress(0);
    setDownloadError(null);
    try {
      const chunkSize = 4 * 1024 * 1024; // 4 MB chunks stay safely under proxy 32 MB response caps
      const parts: BlobPart[] = [];
      let offset = 0;
      while (offset < totalBytes) {
        const len = Math.min(chunkSize, totalBytes - offset);
        const res = await fetch(`/api/downloads/chunk?file=${key}&offset=${offset}&length=${len}`);
        if (!res.ok) {
          const msg = await res.text();
          throw new Error(`Chunk failed (${res.status}): ${msg}`);
        }
        const buf = await res.arrayBuffer();
        if (buf.byteLength === 0) break;
        parts.push(buf);
        offset += buf.byteLength;
        setDownloadProgress(Math.min(100, Math.round((offset / totalBytes) * 100)));
      }
      const blob = new Blob(parts, { type: 'application/vnd.microsoft.portable-executable' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch (err) {
      setDownloadError((err as Error).message);
    } finally {
      setDownloadingKey(null);
    }
  };

  const formatMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  return (
    <ModalShell
      title="Download Windows App (.EXE) & Project Archives"
      subtitle="Install Chrome Profile Manager Pro natively on Windows 10 and Windows 11."
      onClose={onClose}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {status?.buildState?.building && (
          <div className="p-3 rounded-lg bg-blue-500/15 border border-blue-500/40 text-xs text-blue-200 flex items-center gap-2.5">
            <div className="w-4 h-4 rounded-full border-2 border-blue-400 border-t-transparent animate-spin shrink-0" />
            <span className="truncate font-mono">{status.buildState.lastLine}</span>
          </div>
        )}
        {(status?.buildState?.lastError || downloadError) && (
          <div className="p-3 rounded-lg bg-red-500/15 border border-red-500/40 text-xs text-red-200">
            {downloadError || `Build error: ${status?.buildState?.lastError}`}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Windows Installer EXE */}
          <div className="p-4 rounded-xl bg-[#070c1f] border border-blue-500/40 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Monitor className="w-4 h-4 text-blue-400" />
                Windows Installer (.exe)
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Full Windows 10/11 setup wizard. Creates Desktop &amp; Start Menu shortcuts and preserves profiles on updates.
              </p>
              <div className="text-[11px] font-mono text-slate-400 mt-2">
                {status?.installer.available
                  ? `${status.installer.filename} · ${formatMb(status.installer.sizeBytes)}`
                  : 'Installer not yet packaged'}
              </div>
            </div>
            {status?.installer.available ? (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={downloadingKey !== null}
                  onClick={() =>
                    downloadChunkedExe(
                      'installer',
                      status.installer.filename,
                      status.installer.sizeBytes,
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  {downloadingKey === 'installer'
                    ? `Downloading... ${downloadProgress}%`
                    : 'Download Windows Installer (.exe)'}
                </button>
                <a
                  href={status.installer.url}
                  download={status.installer.filename}
                  className="block text-center text-[11px] text-slate-400 hover:text-blue-300 underline"
                >
                  Direct stream link
                </a>
              </div>
            ) : (
              <button
                type="button"
                disabled={Boolean(status?.buildState?.building)}
                onClick={triggerBuild}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <RotateCw className="w-4 h-4" />
                {status?.buildState?.building ? 'Building Installer...' : 'Build Windows Installer (.exe)'}
              </button>
            )}
          </div>

          {/* Portable Version EXE */}
          <div className="p-4 rounded-xl bg-[#070c1f] border border-purple-500/40 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <HardDrive className="w-4 h-4 text-purple-400" />
                Portable Version (.exe)
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Self-extracting Windows executable. Run directly without installation wizard.
              </p>
              <div className="text-[11px] font-mono text-slate-400 mt-2">
                {status?.portable.available
                  ? `${status.portable.filename} · ${formatMb(status.portable.sizeBytes)}`
                  : 'Portable EXE not yet packaged'}
              </div>
            </div>
            {status?.portable.available ? (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={downloadingKey !== null}
                  onClick={() =>
                    downloadChunkedExe(
                      'portable',
                      status.portable.filename,
                      status.portable.sizeBytes,
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  {downloadingKey === 'portable'
                    ? `Downloading... ${downloadProgress}%`
                    : 'Download Portable Version (.exe)'}
                </button>
                <a
                  href={status.portable.url}
                  download={status.portable.filename}
                  className="block text-center text-[11px] text-slate-400 hover:text-purple-300 underline"
                >
                  Direct stream link
                </a>
              </div>
            ) : (
              <button
                type="button"
                disabled={Boolean(status?.buildState?.building)}
                onClick={triggerBuild}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
              >
                <RotateCw className="w-4 h-4" />
                {status?.buildState?.building ? 'Building Portable...' : 'Build Portable Version (.exe)'}
              </button>
            )}
          </div>

          {/* Complete Source Code ZIP */}
          <div className="p-4 rounded-xl bg-[#070c1f] border border-slate-800 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Archive className="w-4 h-4 text-emerald-400" />
                Complete Source Code (.zip)
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Includes full React + TypeScript frontend, Express + Playwright backend, and standalone Electron Windows project (`electron-app/`).
              </p>
            </div>
            <a
              href="/api/downloads/source.zip"
              download
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
            >
              <Download className="w-4 h-4" />
              Download Complete Source Code (.zip)
            </a>
          </div>

          {/* Project Backup ZIP */}
          <div className="p-4 rounded-xl bg-[#070c1f] border border-slate-800 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <CheckCircle2 className="w-4 h-4 text-sky-400" />
                Project &amp; Profiles Backup (.zip)
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Backs up your SQLite database, encrypted credential vault, profile configurations, and extension settings.
              </p>
            </div>
            <a
              href="/api/downloads/backup.zip"
              download
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold transition-colors"
            >
              <Download className="w-4 h-4" />
              Download Project Backup (.zip)
            </a>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#070c1f] border border-slate-800 space-y-1.5 text-xs text-slate-300">
          <div className="font-semibold text-white">Windows 10 &amp; 11 Installation Notes</div>
          <p>1. Run <span className="font-mono text-blue-300">Chrome-Profile-Manager-Pro-Setup-1.0.0.exe</span> (if SmartScreen prompts for an unsigned local installer, click &ldquo;More info&rdquo; &rarr; &ldquo;Run anyway&rdquo;).</p>
          <p>2. The installer creates Desktop and Start Menu shortcuts and keeps your profile data in <span className="font-mono">%APPDATA%\Chrome Profile Manager Pro</span> across updates.</p>
          <p>3. On launch, the desktop app automatically detects your installed Google Chrome (<span className="font-mono">chrome.exe</span>) or lets you browse to a custom path.</p>
        </div>
      </div>
    </ModalShell>
  );
};
