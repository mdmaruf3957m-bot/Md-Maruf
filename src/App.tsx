import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Chrome,
  Clock,
  Cpu,
  Download,
  FileText,
  FolderInput,
  HardDrive,
  Info,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Minus,
  Monitor,
  Pause,
  Play,
  Plus,
  PlusSquare,
  Puzzle,
  RefreshCw,
  RotateCw,
  Search,
  Settings as SettingsIcon,
  Shield,
  Square,
  Star,
  Store,
  Trash2,
  Wifi,
} from 'lucide-react';
import type {
  ActivityLog,
  AppSettings,
  BrowserProfile,
  CatalogExtension,
  ChromeDetectionInfo,
  ChromeWebStoreItem,
  SystemTelemetry,
} from '../shared/types';
import { ProfileCard } from './components/ProfileCard';
import {
  ClearHistoryModal,
  CredentialVaultModal,
  DownloadsModal,
  ExtensionsModal,
  FullscreenProfileModal,
  ImportChromeModal,
  ProfileSettingsModal,
} from './components/Modals';

type NavTab =
  | 'dashboard'
  | 'profiles'
  | 'create'
  | 'series'
  | 'extensions'
  | 'settings'
  | 'logs'
  | 'about';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [profiles, setProfiles] = useState<BrowserProfile[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    columns: 4,
    panel_height: 410,
    panel_width: 390,
    auto_restart: true,
    max_running_warning: 8,
    chrome_executable_path: '',
    theme_accent: 'blue',
    startup_restore_sessions: false,
    auto_check_updates: true,
  });
  const [chromeInfo, setChromeInfo] = useState<ChromeDetectionInfo | null>(null);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [logFilter, setLogFilter] = useState<string>('all');
  const [catalog, setCatalog] = useState<CatalogExtension[]>([]);

  const [createCount, setCreateCount] = useState<number>(8);
  const [replaceOnBatch, setReplaceOnBatch] = useState<boolean>(false);
  const [selectedSeries, setSelectedSeries] = useState<number | 'all'>(1);
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [busyGlobal, setBusyGlobal] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const [clock, setClock] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  );

  // Modal States
  const [clearHistoryTarget, setClearHistoryTarget] = useState<{ profile: BrowserProfile | null; all: boolean } | null>(null);
  const [extensionsTarget, setExtensionsTarget] = useState<BrowserProfile | null>(null);
  const [credentialsTarget, setCredentialsTarget] = useState<BrowserProfile | null>(null);
  const [settingsTarget, setSettingsTarget] = useState<BrowserProfile | null>(null);
  const [fullscreenTargetId, setFullscreenTargetId] = useState<string | null>(null);
  const [showImportChrome, setShowImportChrome] = useState<boolean>(false);
  const [showDownloads, setShowDownloads] = useState<boolean>(false);

  // Create Single Profile Form
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileUrl, setNewProfileUrl] = useState('cpmp://home');
  const [newProfileColor, setNewProfileColor] = useState('#2563eb');
  const [newProfileWidth, setNewProfileWidth] = useState(390);
  const [newProfileHeight, setNewProfileHeight] = useState(640);

  // Custom Chrome Path Input
  const [customChromeInput, setCustomChromeInput] = useState('');

  // Chrome Web Store Search (Global Extensions Tab)
  const [webStoreQuery, setWebStoreQuery] = useState('');
  const [webStoreResults, setWebStoreResults] = useState<ChromeWebStoreItem[]>([]);
  const [webStoreSearching, setWebStoreSearching] = useState(false);
  const [webStoreInstallingId, setWebStoreInstallingId] = useState<string | null>(null);
  const [webStoreTargetProfileId, setWebStoreTargetProfileId] = useState<string>('');

  const showToast = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchProfiles = useCallback(async () => {
    try {
      const res = await fetch('/api/profiles').then((r) => r.json());
      if (Array.isArray(res.profiles)) setProfiles(res.profiles);
    } catch {
      // ignore transient poll failures
    }
  }, []);

  const fetchTelemetry = useCallback(async () => {
    try {
      const res = await fetch('/api/telemetry').then((r) => r.json());
      setTelemetry(res);
    } catch {
      // ignore
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch(`/api/logs?level=${encodeURIComponent(logFilter)}&limit=200`).then((r) => r.json());
      if (Array.isArray(res.logs)) setLogs(res.logs);
    } catch {
      // ignore
    }
  }, [logFilter]);

  useEffect(() => {
    fetchProfiles();
    fetchTelemetry();
    fetch('/api/settings')
      .then((r) => r.json())
      .then((d) => {
        if (d.settings) {
          setSettings(d.settings);
          setCustomChromeInput(d.settings.chrome_executable_path || '');
        }
      })
      .catch(() => {});
    fetch('/api/chrome/detect')
      .then((r) => r.json())
      .then(setChromeInfo)
      .catch(() => {});
    fetch('/api/extensions/catalog')
      .then((r) => r.json())
      .then((d) => setCatalog(d.catalog || []))
      .catch(() => {});
  }, [fetchProfiles, fetchTelemetry]);

  useEffect(() => {
    const profilePoll = setInterval(fetchProfiles, 2500);
    const telemetryPoll = setInterval(fetchTelemetry, 2000);
    const clockTick = setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    }, 1000);
    return () => {
      clearInterval(profilePoll);
      clearInterval(telemetryPoll);
      clearInterval(clockTick);
    };
  }, [fetchProfiles, fetchTelemetry]);

  useEffect(() => {
    if (activeTab === 'logs') fetchLogs();
  }, [activeTab, fetchLogs]);

  const seriesNumbers = useMemo(() => {
    const maxSeries = Math.max(1, ...profiles.map((p) => p.series_index));
    return Array.from({ length: maxSeries }, (_, i) => i + 1);
  }, [profiles]);

  // Keep selectedSeries valid if profiles shrink
  useEffect(() => {
    if (selectedSeries !== 'all' && selectedSeries > seriesNumbers.length) {
      setSelectedSeries(1);
    }
  }, [seriesNumbers.length, selectedSeries]);

  const visibleProfiles = useMemo(() => {
    let list = profiles;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((p) => p.name.toLowerCase().includes(q) || p.url.toLowerCase().includes(q));
    } else if (selectedSeries !== 'all') {
      list = list.filter((p) => p.series_index === selectedSeries);
    }
    return list;
  }, [profiles, selectedSeries, searchQuery]);

  const fullscreenProfile = useMemo(
    () => profiles.find((p) => p.id === fullscreenTargetId) || null,
    [profiles, fullscreenTargetId],
  );

  const handleCreateBatch = async () => {
    setBusyGlobal('creating');
    try {
      const res = await fetch('/api/profiles/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ count: createCount, replaceExisting: replaceOnBatch }),
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      await fetchProfiles();
      setSelectedSeries('all');
      showToast(`Created ${createCount} independent Chrome profiles (${Math.ceil(createCount / 4)} series).`);
    } catch (e) {
      showToast((e as Error).message, 'err');
    } finally {
      setBusyGlobal(null);
    }
  };

  const handleGlobalAction = async (
    action: 'start_all' | 'stop_all' | 'pause_all' | 'restart_all' | 'refresh_all' | 'clear_history_all',
  ) => {
    setBusyGlobal(action);
    try {
      const res = await fetch('/api/profiles/global', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      await fetchProfiles();
      await fetchTelemetry();
      showToast(`Completed "${action.replace(/_/g, ' ')}" across profiles.`);
    } catch (e) {
      showToast((e as Error).message, 'err');
    } finally {
      setBusyGlobal(null);
    }
  };

  const handleProfileAction = async (profileId: string, endpoint: string, body?: Record<string, unknown>) => {
    try {
      const res = await fetch(`/api/profiles/${profileId}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      }).then((r) => r.json());
      if (res.error) throw new Error(res.error);
      await fetchProfiles();
      await fetchTelemetry();
    } catch (e) {
      showToast((e as Error).message, 'err');
    }
  };

  const updateAppSetting = async (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
  };

  const gridColsClass =
    settings.columns === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : settings.columns === 3
        ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
        : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4';

  const runningCount = telemetry?.runningProfiles ?? profiles.filter((p) => p.status === 'running').length;

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#050816] text-slate-100 overflow-hidden">
      {/* Top Application Bar */}
      <header className="flex items-center justify-between gap-4 px-4 py-2.5 bg-[#090f26] border-b border-blue-500/30 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {/* Chrome-inspired emblem */}
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-purple-700 p-1.5 flex items-center justify-center shrink-0 border border-blue-400/40">
            <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
              <circle cx="12" cy="12" r="10" fill="#2563eb" />
              <path d="M12 2a10 10 0 0 1 8.66 5H12Z" fill="#ef4444" />
              <path d="M3.34 7A10 10 0 0 0 12 22l4.33-7.5A5 5 0 0 1 7.67 9.5Z" fill="#22c55e" />
              <path d="M20.66 7H12a5 5 0 0 1 4.33 7.5L12 22a10 10 0 0 0 8.66-15Z" fill="#eab308" />
              <circle cx="12" cy="12" r="4.2" fill="#ffffff" />
              <circle cx="12" cy="12" r="3" fill="#2563eb" />
            </svg>
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-white truncate">
              Chrome Profile Manager <span className="text-purple-400">Pro</span>
            </h1>
            <p className="text-[11px] text-slate-400 truncate">
              Create &bull; Manage &bull; Control Multiple Isolated Chrome Profiles
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-5 shrink-0">
          <div className="hidden lg:flex items-center gap-4 text-xs text-slate-300 font-mono tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {chromeInfo?.found ? `Chrome ${chromeInfo.version}` : 'Chrome Not Found'}
            </span>
            <span className="text-slate-600">|</span>
            <span className="inline-flex items-center gap-1.5">
              <Monitor className="w-3.5 h-3.5 text-blue-400" />
              Active: {runningCount} / {profiles.length}
            </span>
            <span className="text-slate-600">|</span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              {clock}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowDownloads(true)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white text-xs font-bold shadow-sm transition-all whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Windows App (.EXE)
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-16 right-5 z-50 px-4 py-2.5 rounded-lg border text-xs font-semibold shadow-xl ${
            toast.tone === 'err'
              ? 'bg-red-950/95 border-red-500/60 text-red-200'
              : 'bg-emerald-950/95 border-emerald-500/60 text-emerald-200'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Main Workspace: Sidebar + Content */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Navigation Sidebar (12 Required Items) */}
        <aside className="w-56 bg-[#080d22] border-r border-slate-800/90 flex flex-col justify-between shrink-0 overflow-y-auto">
          <nav className="p-2.5 space-y-1">
            {[
              { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, type: 'tab' as const },
              { id: 'profiles', label: 'Chrome Profiles', icon: Chrome, type: 'tab' as const },
              { id: 'create', label: 'Create Profile', icon: PlusSquare, type: 'tab' as const },
              { id: 'series', label: 'Manage Series', icon: Layers, type: 'tab' as const },
              { id: 'start_all', label: 'Start All', icon: Play, type: 'action' as const },
              { id: 'stop_all', label: 'Stop All', icon: Square, type: 'action' as const },
              { id: 'restart_all', label: 'Restart All', icon: RotateCw, type: 'action' as const },
              { id: 'clear_all', label: 'Clear History', icon: Trash2, type: 'action' as const },
              { id: 'extensions', label: 'Extensions', icon: Puzzle, type: 'tab' as const },
              { id: 'settings', label: 'Settings', icon: SettingsIcon, type: 'tab' as const },
              { id: 'logs', label: 'Logs', icon: FileText, type: 'tab' as const },
              { id: 'about', label: 'About', icon: Info, type: 'tab' as const },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = item.type === 'tab' && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.type === 'tab') {
                      setActiveTab(item.id as NavTab);
                    } else if (item.id === 'start_all') {
                      handleGlobalAction('start_all');
                    } else if (item.id === 'stop_all') {
                      handleGlobalAction('stop_all');
                    } else if (item.id === 'restart_all') {
                      handleGlobalAction('restart_all');
                    } else if (item.id === 'clear_all') {
                      setClearHistoryTarget({ profile: null, all: true });
                    }
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-gradient-to-r from-purple-600 to-blue-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Sidebar Bottom Windows Installer Card */}
          <div className="p-3 m-2.5 rounded-xl bg-[#0c1430] border border-blue-500/35 space-y-2">
            <div className="text-xs font-bold text-white">Windows Desktop Edition</div>
            <p className="text-[11px] text-slate-400 leading-snug">
              Install natively on Windows 10/11 with local chrome.exe integration and DPAPI vault.
            </p>
            <button
              type="button"
              onClick={() => setShowDownloads(true)}
              className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap"
            >
              Download Windows (.EXE)
            </button>
          </div>
        </aside>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Resource Warning Banner */}
          {telemetry?.resourceWarning && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{telemetry.resourceWarning}</span>
              </div>
              <button
                type="button"
                onClick={() => handleGlobalAction('pause_all')}
                className="px-3 py-1 rounded-md bg-amber-500 text-slate-950 font-semibold whitespace-nowrap"
              >
                Pause Idle Sessions
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <>
              {/* Dynamic Profile Creation + Global Action Toolbar */}
              <section className="p-3.5 rounded-xl bg-[#0a1026] border border-blue-500/35 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {/* Total Profiles to Create */}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="flex items-center gap-2 bg-[#060a18] border border-slate-800 rounded-lg px-3 py-1.5">
                      <span className="text-xs font-semibold text-slate-200 whitespace-nowrap">
                        Total Profiles to Create:
                      </span>
                      <button
                        type="button"
                        onClick={() => setCreateCount((c) => Math.max(1, c - 1))}
                        className="w-7 h-7 rounded-md bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center"
                        aria-label="Decrease profile count"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={createCount}
                        onChange={(e) => setCreateCount(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
                        className="w-12 text-center bg-transparent text-base font-bold text-white font-mono tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setCreateCount((c) => Math.min(50, c + 1))}
                        className="w-7 h-7 rounded-md bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center"
                        aria-label="Increase profile count"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={busyGlobal === 'creating'}
                      onClick={handleCreateBatch}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition-colors whitespace-nowrap"
                    >
                      <Check className="w-4 h-4" />
                      {busyGlobal === 'creating' ? 'Creating...' : 'Create Profiles'}
                    </button>

                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={replaceOnBatch}
                        onChange={(e) => setReplaceOnBatch(e.target.checked)}
                        className="rounded border-slate-600 bg-slate-900 text-blue-600"
                      />
                      Replace existing
                    </label>

                    {/* Quick Select: 4, 8, 12, 16, 20 */}
                    <div className="flex items-center gap-1.5 bg-[#060a18] border border-slate-800 rounded-lg px-2.5 py-1.5">
                      <span className="text-[11px] text-slate-400 mr-1 whitespace-nowrap">Quick Select:</span>
                      {[4, 8, 12, 16, 20].map((num) => (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setCreateCount(num)}
                          className={`w-7 h-7 rounded-full text-xs font-bold font-mono tabular-nums transition-colors ${
                            createCount === num
                              ? 'bg-blue-600 text-white'
                              : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {num}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Global Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busyGlobal)}
                      onClick={() => handleGlobalAction('start_all')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" /> Start All
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyGlobal)}
                      onClick={() => handleGlobalAction('pause_all')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap"
                    >
                      <Pause className="w-3.5 h-3.5 fill-current" /> Pause All
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyGlobal)}
                      onClick={() => handleGlobalAction('restart_all')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap"
                    >
                      <RotateCw className="w-3.5 h-3.5" /> Restart All
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyGlobal)}
                      onClick={() => handleGlobalAction('stop_all')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" /> Stop All
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyGlobal)}
                      onClick={() => handleGlobalAction('refresh_all')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 text-xs font-semibold whitespace-nowrap"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh All
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busyGlobal)}
                      onClick={() => setClearHistoryTarget({ profile: null, all: true })}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-red-700 disabled:opacity-50 text-slate-200 text-xs font-semibold whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear History All
                    </button>
                  </div>
                </div>

                {/* Series Pagination, Column Count, Adjustable Panel Size & Chrome Profile Import */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-800/90">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-400">Series (4 per row):</span>
                    <button
                      type="button"
                      onClick={() => setSelectedSeries('all')}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                        selectedSeries === 'all'
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      All ({profiles.length})
                    </button>
                    {seriesNumbers.map((sNum) => (
                      <button
                        key={sNum}
                        type="button"
                        onClick={() => setSelectedSeries(sNum)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold font-mono tabular-nums transition-colors ${
                          selectedSeries === sNum
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        Series {sNum}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter profiles..."
                        className="pl-8 pr-3 py-1.5 rounded-lg bg-[#060a18] border border-slate-800 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 w-40"
                      />
                    </div>

                    <div className="flex items-center gap-1 bg-[#060a18] border border-slate-800 rounded-lg p-0.5">
                      <LayoutGrid className="w-3.5 h-3.5 text-slate-400 mx-1.5" />
                      {[2, 3, 4].map((cols) => (
                        <button
                          key={cols}
                          type="button"
                          onClick={() => updateAppSetting({ columns: cols })}
                          className={`px-2 py-1 rounded text-xs font-mono font-semibold ${
                            settings.columns === cols ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {cols} Col
                        </button>
                      ))}
                    </div>

                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <span className="whitespace-nowrap">Screen Size:</span>
                      <input
                        type="range"
                        min={300}
                        max={640}
                        step={10}
                        value={settings.panel_height}
                        onChange={(e) => updateAppSetting({ panel_height: Number(e.target.value) })}
                        className="w-24"
                      />
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">{settings.panel_height}px</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => setShowImportChrome(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white whitespace-nowrap"
                    >
                      <FolderInput className="w-3.5 h-3.5 text-emerald-400" />
                      Import Existing Chrome Profiles
                    </button>
                  </div>
                </div>
              </section>

              {/* Profile Series Grid */}
              {visibleProfiles.length === 0 ? (
                <div className="p-12 rounded-xl bg-[#0a1026] border border-slate-800 text-center space-y-3">
                  <div className="text-base font-semibold text-white">No profiles match your filter</div>
                  <p className="text-xs text-slate-400">
                    Adjust your search filter or create new profiles above using Quick Select (4, 8, 12, 16, 20).
                  </p>
                </div>
              ) : (
                <div className={`grid ${gridColsClass} gap-3.5`}>
                  {visibleProfiles.map((profile) => (
                    <ProfileCard
                      key={profile.id}
                      profile={profile}
                      panelHeight={settings.panel_height}
                      collapsed={Boolean(collapsedMap[profile.id])}
                      onToggleCollapse={() =>
                        setCollapsedMap((prev) => ({ ...prev, [profile.id]: !prev[profile.id] }))
                      }
                      onStart={() => handleProfileAction(profile.id, 'start')}
                      onStop={() => handleProfileAction(profile.id, 'stop')}
                      onResume={() => handleProfileAction(profile.id, 'resume')}
                      onRestart={() => handleProfileAction(profile.id, 'restart')}
                      onToggleLock={() => handleProfileAction(profile.id, 'lock')}
                      onNavigate={(url) => handleProfileAction(profile.id, 'navigate', { url })}
                      onZoomChange={(zoom) =>
                        handleProfileAction(profile.id, 'viewport', {
                          width: profile.viewport_width,
                          height: profile.viewport_height,
                          zoom,
                        })
                      }
                      onOpenClearHistory={() => setClearHistoryTarget({ profile, all: false })}
                      onOpenExtensions={() => setExtensionsTarget(profile)}
                      onOpenCredentials={() => setCredentialsTarget(profile)}
                      onOpenSettings={() => setSettingsTarget(profile)}
                      onOpenFullscreen={() => setFullscreenTargetId(profile.id)}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {/* Chrome Profiles Table Management Tab */}
          {activeTab === 'profiles' && (
            <section className="rounded-xl bg-[#0a1026] border border-slate-800 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-white">Chrome Profiles Directory ({profiles.length})</h2>
                  <p className="text-xs text-slate-400">
                    Each profile stores isolated cookies, history, extensions, and localStorage on disk.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImportChrome(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                  >
                    <FolderInput className="w-3.5 h-3.5 text-emerald-400" />
                    Import Existing Chrome Profiles
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('create')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                  >
                    <Plus className="w-3.5 h-3.5" /> New Profile
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#070b1d] text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Profile</th>
                      <th className="py-3 px-4 font-semibold">Series</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold">Viewport</th>
                      <th className="py-3 px-4 font-semibold">Data Directory</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {profiles.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-4 font-semibold text-white flex items-center gap-2">
                          <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                          {p.name}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">Series {p.series_index}</td>
                        <td className="py-3 px-4 font-mono uppercase text-slate-300">
                          {p.is_locked ? 'LOCKED' : p.status}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-400">
                          {p.viewport_width}×{p.viewport_height} ({Math.round(p.zoom * 100)}%)
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-400 max-w-xs truncate">{p.user_data_dir}</td>
                        <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={p.is_locked}
                            onClick={() => handleProfileAction(p.id, p.status === 'running' ? 'stop' : 'start')}
                            className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-semibold"
                          >
                            {p.status === 'running' ? 'Stop' : 'Start'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleProfileAction(p.id, 'lock')}
                            className={`px-2.5 py-1 rounded font-semibold ${
                              p.is_locked
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-slate-800 text-slate-200 hover:bg-amber-500/20'
                            }`}
                          >
                            {p.is_locked ? 'Unlock' : 'Lock'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCredentialsTarget(p)}
                            className="px-2.5 py-1 rounded bg-emerald-600/20 text-emerald-300 border border-emerald-500/30"
                          >
                            Vault ({p.credential_count ?? 0})
                          </button>
                          <button
                            type="button"
                            onClick={() => setSettingsTarget(p)}
                            className="px-2.5 py-1 rounded bg-slate-800 text-slate-200"
                          >
                            Manage
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Create Profile Tab */}
          {activeTab === 'create' && (
            <section className="max-w-2xl p-6 rounded-xl bg-[#0a1026] border border-slate-800 space-y-5">
              <div>
                <h2 className="text-base font-bold text-white">Create Custom Independent Chrome Profile</h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Creates a dedicated Chromium user-data folder, SQLite entry, and mobile viewport configuration.
                </p>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await fetch('/api/profiles', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      name: newProfileName || `Profile-${profiles.length + 1}`,
                      url: newProfileUrl,
                      color: newProfileColor,
                      viewport_width: newProfileWidth,
                      viewport_height: newProfileHeight,
                    }),
                  }).then((r) => r.json());
                  if (res.error) {
                    showToast(res.error, 'err');
                  } else {
                    setNewProfileName('');
                    await fetchProfiles();
                    showToast(`Created profile "${res.profile.name}".`);
                    setActiveTab('dashboard');
                  }
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Profile Name</label>
                    <input
                      type="text"
                      required
                      value={newProfileName}
                      onChange={(e) => setNewProfileName(e.target.value)}
                      placeholder={`Profile-${profiles.length + 1}`}
                      className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Initial URL</label>
                    <input
                      type="text"
                      value={newProfileUrl}
                      onChange={(e) => setNewProfileUrl(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Viewport Width</label>
                    <input
                      type="number"
                      value={newProfileWidth}
                      onChange={(e) => setNewProfileWidth(Number(e.target.value) || 390)}
                      className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Viewport Height</label>
                    <input
                      type="number"
                      value={newProfileHeight}
                      onChange={(e) => setNewProfileHeight(Number(e.target.value) || 640)}
                      className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-sm text-white font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Accent Color</label>
                  <div className="flex gap-2">
                    {['#2563eb', '#7c3aed', '#16a34a', '#0ea5e9', '#ec4899', '#f59e0b'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewProfileColor(c)}
                        style={{ backgroundColor: c }}
                        className={`w-7 h-7 rounded-full border-2 ${newProfileColor === c ? 'border-white' : 'border-transparent opacity-70'}`}
                      />
                    ))}
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                >
                  Create Independent Profile
                </button>
              </form>
            </section>
          )}

          {/* Manage Series Tab */}
          {activeTab === 'series' && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">Profile Series (4 Profiles per Series)</h2>
                  <p className="text-xs text-slate-400">
                    Launch, pause, or inspect groups of 4 profiles cleanly without overcrowding your monitor.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {seriesNumbers.map((sNum) => {
                  const group = profiles.filter((p) => p.series_index === sNum);
                  const activeInGroup = group.filter((p) => p.status === 'running').length;
                  return (
                    <div key={sNum} className="p-4 rounded-xl bg-[#0a1026] border border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h3 className="text-sm font-bold text-white">Series {sNum}</h3>
                          <div className="text-xs text-slate-400 font-mono">
                            {group.length} profiles · {activeInGroup} running
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await Promise.all(group.map((p) => handleProfileAction(p.id, 'start')));
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                          >
                            Start Series
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await Promise.all(group.map((p) => handleProfileAction(p.id, 'stop')));
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-red-600 hover:bg-red-500 text-white text-xs font-semibold"
                          >
                            Stop Series
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSeries(sNum);
                              setActiveTab('dashboard');
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                          >
                            Open Grid
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {group.map((p) => (
                          <div key={p.id} className="px-3 py-2 rounded-lg bg-[#060a18] border border-slate-800 flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-200 truncate">{p.name}</span>
                            <span className="font-mono text-[11px] text-slate-400 uppercase">{p.status}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Global Extensions Overview & Chrome Web Store Search Tab */}
          {activeTab === 'extensions' && (
            <section className="space-y-4">
              {/* Live Chrome Web Store Search & Install */}
              <div className="p-5 rounded-xl bg-[#0a1026] border border-blue-500/35 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Store className="w-4 h-4 text-blue-400" />
                      Chrome Web Store — Search &amp; Direct Install
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Search live extensions on the Chrome Web Store or paste an Extension ID / Store URL to download, unpack, and attach to any profile.
                    </p>
                  </div>
                  {profiles.length > 0 && (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-400 whitespace-nowrap">Install to:</span>
                      <select
                        value={webStoreTargetProfileId || profiles[0]?.id || ''}
                        onChange={(e) => setWebStoreTargetProfileId(e.target.value)}
                        className="px-3 py-1.5 rounded-lg bg-[#050816] border border-slate-700 text-white font-semibold"
                      >
                        {profiles.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const q = webStoreQuery.trim();
                    if (!q) return;
                    setWebStoreSearching(true);
                    try {
                      const res = await fetch(`/api/extensions/webstore/search?q=${encodeURIComponent(q)}`).then((r) => r.json());
                      if (res.error) throw new Error(res.error);
                      setWebStoreResults(res.results || []);
                      if ((res.results || []).length === 0) {
                        showToast(`No Chrome Web Store extensions found for "${q}".`, 'err');
                      }
                    } catch (err) {
                      showToast((err as Error).message, 'err');
                    } finally {
                      setWebStoreSearching(false);
                    }
                  }}
                  className="flex flex-col sm:flex-row gap-2"
                >
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={webStoreQuery}
                      onChange={(e) => setWebStoreQuery(e.target.value)}
                      placeholder="Search Chrome Web Store (e.g. Dark Reader, Bitwarden, JSON Formatter) or paste Extension ID / URL..."
                      className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={webStoreSearching || !webStoreQuery.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {webStoreSearching ? 'Searching...' : 'Search Chrome Web Store'}
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-400 mr-1">Popular:</span>
                  {['Dark Reader', 'uBlock Origin Lite', 'Bitwarden', 'JSON Formatter', 'React Developer Tools'].map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={async () => {
                        setWebStoreQuery(term);
                        setWebStoreSearching(true);
                        try {
                          const res = await fetch(`/api/extensions/webstore/search?q=${encodeURIComponent(term)}`).then((r) => r.json());
                          setWebStoreResults(res.results || []);
                        } catch (err) {
                          showToast((err as Error).message, 'err');
                        } finally {
                          setWebStoreSearching(false);
                        }
                      }}
                      className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                    >
                      {term}
                    </button>
                  ))}
                </div>

                {webStoreResults.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    {webStoreResults.map((item) => {
                      const targetId = webStoreTargetProfileId || profiles[0]?.id;
                      const isBusy = webStoreInstallingId === item.id;
                      return (
                        <div key={item.id} className="p-3.5 rounded-xl bg-[#060a18] border border-slate-800 flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            {item.iconUrl ? (
                              <img
                                src={item.iconUrl}
                                alt={item.name}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-lg object-cover bg-slate-900 border border-slate-700 shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0">
                                <Store className="w-4 h-4 text-blue-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-white truncate">{item.name}</span>
                                {item.rating && (
                                  <span className="inline-flex items-center gap-1 text-xs text-amber-300 font-mono tabular-nums">
                                    <Star className="w-3 h-3 fill-current" />
                                    {item.rating}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-400 mt-1 line-clamp-2">{item.description}</p>
                              <div className="text-[11px] font-mono text-slate-500 mt-1 truncate">
                                {item.publisher} · {item.id}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!targetId || isBusy || Boolean(webStoreInstallingId)}
                            onClick={async () => {
                              if (!targetId) return;
                              setWebStoreInstallingId(item.id);
                              try {
                                const res = await fetch(`/api/profiles/${targetId}/extensions/install-webstore`, {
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
                                await fetchProfiles();
                                const targetProf = profiles.find((p) => p.id === targetId);
                                showToast(`Installed "${res.extension?.name || item.name}" onto ${targetProf?.name || 'profile'}.`);
                              } catch (err) {
                                showToast((err as Error).message, 'err');
                              } finally {
                                setWebStoreInstallingId(null);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {isBusy ? 'Installing...' : 'Install'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="p-5 rounded-xl bg-[#0a1026] border border-slate-800 space-y-3">
                <h2 className="text-base font-bold text-white">Trusted Extension Catalog</h2>
                <p className="text-xs text-slate-400">
                  Install verified Manifest V3 Chromium extensions onto any individual profile or open a profile&rsquo;s Extensions Manager.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {catalog.map((ext) => (
                    <div key={ext.id} className="p-4 rounded-xl bg-[#060a18] border border-slate-800 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-white">{ext.name}</span>
                        <span className="text-xs font-mono text-slate-400">v{ext.version}</span>
                      </div>
                      <p className="text-xs text-slate-400">{ext.description}</p>
                      <div className="text-[11px] font-mono text-slate-500">Permissions: {ext.permissions.join(', ')}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-5 rounded-xl bg-[#0a1026] border border-slate-800 space-y-3">
                <h3 className="text-sm font-bold text-white">Manage Extensions by Profile</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {profiles.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setExtensionsTarget(p)}
                      className="p-3 rounded-lg bg-[#060a18] border border-slate-800 hover:border-purple-500/50 text-left transition-colors"
                    >
                      <div className="text-xs font-bold text-white">{p.name}</div>
                      <div className="text-[11px] text-purple-300 mt-1">{p.extension_count ?? 0} active extensions</div>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Application Settings & Chrome Integration Tab */}
          {activeTab === 'settings' && (
            <section className="max-w-3xl space-y-4">
              {/* Google Chrome Integration */}
              <div className="p-5 rounded-xl bg-[#0a1026] border border-blue-500/35 space-y-3">
                <h2 className="text-base font-bold text-white">Google Chrome &amp; Chromium Integration</h2>
                <div className="p-3 rounded-lg bg-[#060a18] border border-slate-800 text-xs space-y-1">
                  <div>
                    <span className="text-slate-400">Detection Status:</span>{' '}
                    <span className="text-emerald-400 font-semibold">
                      {chromeInfo?.found ? `Detected (${chromeInfo.source})` : 'Not Detected'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400">Version:</span>{' '}
                    <span className="font-mono text-white">{chromeInfo?.version || '—'}</span>
                  </div>
                  <div className="break-all">
                    <span className="text-slate-400">Executable Path:</span>{' '}
                    <span className="font-mono text-blue-300">{chromeInfo?.executablePath || 'None'}</span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customChromeInput}
                    onChange={(e) => setCustomChromeInput(e.target.value)}
                    placeholder="Custom chrome.exe or chromium binary path (leave blank for auto-detect)"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch('/api/chrome/set-path', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ executablePath: customChromeInput }),
                      }).then((r) => r.json());
                      if (res.error) showToast(res.error, 'err');
                      else {
                        setChromeInfo(res);
                        showToast('Updated Chrome executable configuration.');
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                  >
                    Apply Path
                  </button>
                </div>
              </div>

              {/* Runtime & Performance Settings */}
              <div className="p-5 rounded-xl bg-[#0a1026] border border-slate-800 space-y-4">
                <h2 className="text-base font-bold text-white">Runtime, Recovery &amp; Resource Controls</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block text-slate-300 mb-1">Resource Warning Threshold (Running Profiles)</label>
                    <input
                      type="number"
                      min={2}
                      max={32}
                      value={settings.max_running_warning}
                      onChange={(e) => updateAppSetting({ max_running_warning: Number(e.target.value) || 8 })}
                      className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 mb-1">Default Columns</label>
                    <select
                      value={settings.columns}
                      onChange={(e) => updateAppSetting({ columns: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-lg bg-[#050816] border border-slate-700 text-white"
                    >
                      <option value={2}>2 Columns</option>
                      <option value={3}>3 Columns</option>
                      <option value={4}>4 Columns (Series of 4)</option>
                    </select>
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.auto_restart}
                    onChange={(e) => updateAppSetting({ auto_restart: e.target.checked })}
                    className="rounded border-slate-600 bg-slate-900 text-blue-600"
                  />
                  Auto-restart Chromium sessions after unexpected process crashes
                </label>

                <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.auto_check_updates}
                    onChange={(e) => updateAppSetting({ auto_check_updates: e.target.checked })}
                    className="rounded border-slate-600 bg-slate-900 text-blue-600"
                  />
                  Preserve user profiles and SQLite vault automatically during application updates
                </label>
              </div>

              {/* Backup & Restore */}
              <div className="p-5 rounded-xl bg-[#0a1026] border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Backup &amp; Windows Desktop Package</h3>
                  <p className="text-xs text-slate-400">Download full backups or Windows .EXE installers.</p>
                </div>
                <div className="flex gap-2">
                  <a
                    href="/api/downloads/backup.zip"
                    download
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
                  >
                    <Archive className="w-3.5 h-3.5" /> Backup (.zip)
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowDownloads(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" /> Windows Installers (.EXE)
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Activity & Error Logs Tab */}
          {activeTab === 'logs' && (
            <section className="rounded-xl bg-[#0a1026] border border-slate-800 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800">
                <div>
                  <h2 className="text-base font-bold text-white">Profile Activity, Security &amp; Error Logs</h2>
                  <p className="text-xs text-slate-400">Real-time SQLite audit trail of launches, crashes, vault events, and history clears.</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={logFilter}
                    onChange={(e) => setLogFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-[#050816] border border-slate-700 text-xs text-white"
                  >
                    <option value="all">All Levels</option>
                    <option value="info">Info</option>
                    <option value="security">Security</option>
                    <option value="warn">Warnings</option>
                    <option value="error">Errors</option>
                  </select>
                  <button
                    type="button"
                    onClick={fetchLogs}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                  >
                    Refresh
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch('/api/logs', { method: 'DELETE' });
                      await fetchLogs();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/35 text-red-300 text-xs"
                  >
                    Clear Logs
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-800/70 max-h-[65vh] overflow-y-auto font-mono text-xs">
                {logs.map((log) => (
                  <div key={log.id} className="px-4 py-2.5 flex items-start gap-3 hover:bg-slate-900/40">
                    <span className="text-slate-500 shrink-0 tabular-nums">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </span>
                    <span
                      className={`uppercase font-bold w-16 shrink-0 ${
                        log.level === 'error'
                          ? 'text-red-400'
                          : log.level === 'warn'
                            ? 'text-amber-400'
                            : log.level === 'security'
                              ? 'text-purple-400'
                              : 'text-emerald-400'
                      }`}
                    >
                      {log.level}
                    </span>
                    <span className="text-blue-400 w-24 shrink-0 truncate">[{log.category}]</span>
                    <span className="text-slate-200 flex-1">{log.message}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* About & Documentation Tab */}
          {activeTab === 'about' && (
            <section className="max-w-3xl p-6 rounded-xl bg-[#0a1026] border border-slate-800 space-y-4 text-xs text-slate-300 leading-relaxed">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-white">Chrome Profile Manager Pro — Documentation</h2>
                <button
                  type="button"
                  onClick={() => setShowDownloads(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Download Windows App (.EXE)
                </button>
              </div>
              <p>
                Chrome Profile Manager Pro manages isolated Chromium and Google Chrome browser profiles simultaneously with mobile-proportioned live screens, per-profile persistent user-data directories, Manifest V3 extension management, and an AES-256-GCM encrypted credential vault.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-[#060a18] border border-slate-800">
                  <div className="font-bold text-white mb-1">Session &amp; Storage Isolation</div>
                  <p className="text-slate-400">
                    Every profile uses a dedicated disk path under <span className="font-mono">data/profiles/&lt;id&gt;</span>, guaranteeing separate cookies, cache, history, extensions, and localStorage.
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#060a18] border border-slate-800">
                  <div className="font-bold text-white mb-1">Encrypted Credential Vault</div>
                  <p className="text-slate-400">
                    Passwords are encrypted using AES-256-GCM derived from your Master Password (and Windows DPAPI in the native desktop build). Auto-fill requires explicit user confirmation.
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#060a18] border border-slate-800">
                  <div className="font-bold text-white mb-1">CAPTCHA &amp; Manual Verification</div>
                  <p className="text-slate-400">
                    Use Zoom In/Out or Full Screen on any profile card to view verification prompts clearly and interact manually with mouse and keyboard. No automated bypasses are used.
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-[#060a18] border border-slate-800">
                  <div className="font-bold text-white mb-1">Windows 10 &amp; 11 Installer</div>
                  <p className="text-slate-400">
                    Download the Windows Installer (.exe) or Portable (.exe) from the Download center to run locally on your Windows PC with native <span className="font-mono">chrome.exe</span> detection.
                  </p>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Bottom Real System Monitoring Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 bg-[#080d22] border-t border-blue-500/30 text-xs shrink-0">
        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-blue-400" />
            CPU: {telemetry ? `${telemetry.cpuPercent}%` : '—'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <HardDrive className="w-3.5 h-3.5 text-purple-400" />
            RAM: {telemetry ? `${telemetry.ramPercent}% (${telemetry.ramUsedMb}/${telemetry.ramTotalMb} MB)` : '—'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Wifi className="w-3.5 h-3.5 text-sky-400" />
            Network: {telemetry ? `${telemetry.networkMbps} Mbps` : '—'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            Chrome Procs: {telemetry ? `${telemetry.chromeProcessCount} (${telemetry.chromeTotalRamMb} MB)` : '0'}
          </span>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-emerald-400 font-medium hidden sm:inline">
            {runningCount > 0 ? `${runningCount} Profile${runningCount === 1 ? '' : 's'} Active` : 'All Profiles Ready'}
          </span>

          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
            <span>Auto Restart:</span>
            <button
              type="button"
              role="switch"
              aria-checked={settings.auto_restart}
              onClick={() => updateAppSetting({ auto_restart: !settings.auto_restart })}
              className={`w-9 h-5 rounded-full transition-colors p-0.5 ${
                settings.auto_restart ? 'bg-emerald-600' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                  settings.auto_restart ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </label>

          <button
            type="button"
            onClick={() => setActiveTab('logs')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            View Logs
          </button>
        </div>
      </footer>

      {/* Modals */}
      {clearHistoryTarget && (
        <ClearHistoryModal
          profile={clearHistoryTarget.profile}
          allProfilesMode={clearHistoryTarget.all}
          onClose={() => setClearHistoryTarget(null)}
          onConfirm={async (opts) => {
            if (clearHistoryTarget.all) {
              await handleGlobalAction('clear_history_all');
            } else if (clearHistoryTarget.profile) {
              await handleProfileAction(clearHistoryTarget.profile.id, 'clear-history', opts);
              showToast(`Cleared selected browser data for ${clearHistoryTarget.profile.name}.`);
            }
          }}
        />
      )}

      {extensionsTarget && (
        <ExtensionsModal
          profile={extensionsTarget}
          onClose={() => setExtensionsTarget(null)}
          onChanged={fetchProfiles}
        />
      )}

      {credentialsTarget && (
        <CredentialVaultModal
          profile={credentialsTarget}
          onClose={() => setCredentialsTarget(null)}
          onChanged={fetchProfiles}
        />
      )}

      {settingsTarget && (
        <ProfileSettingsModal
          profile={settingsTarget}
          onClose={() => setSettingsTarget(null)}
          onSaved={fetchProfiles}
          onDuplicate={async () => {
            await fetch(`/api/profiles/${settingsTarget.id}/duplicate`, { method: 'POST' });
            await fetchProfiles();
            showToast(`Duplicated ${settingsTarget.name}.`);
          }}
          onDelete={async () => {
            await fetch(`/api/profiles/${settingsTarget.id}`, { method: 'DELETE' });
            await fetchProfiles();
            showToast(`Deleted ${settingsTarget.name}.`);
          }}
        />
      )}

      {fullscreenProfile && (
        <FullscreenProfileModal
          profile={fullscreenProfile}
          onClose={() => setFullscreenTargetId(null)}
          onStart={() => handleProfileAction(fullscreenProfile.id, 'start')}
          onResume={() => handleProfileAction(fullscreenProfile.id, 'resume')}
          onRestart={() => handleProfileAction(fullscreenProfile.id, 'restart')}
          onToggleLock={() => handleProfileAction(fullscreenProfile.id, 'lock')}
          onNavigate={(url) => handleProfileAction(fullscreenProfile.id, 'navigate', { url })}
          onZoomChange={(zoom) =>
            handleProfileAction(fullscreenProfile.id, 'viewport', {
              width: fullscreenProfile.viewport_width,
              height: fullscreenProfile.viewport_height,
              zoom,
            })
          }
          onOpenCredentials={() => setCredentialsTarget(fullscreenProfile)}
          onOpenClearHistory={() => setClearHistoryTarget({ profile: fullscreenProfile, all: false })}
        />
      )}

      {showImportChrome && (
        <ImportChromeModal
          onClose={() => setShowImportChrome(false)}
          onImported={() => {
            fetchProfiles();
            showToast('Imported selected Chrome profiles cleanly.');
          }}
        />
      )}

      {showDownloads && <DownloadsModal onClose={() => setShowDownloads(false)} />}
    </div>
  );
}
