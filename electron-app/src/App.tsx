import React, { useEffect, useState } from 'react';
import {
  Chrome,
  Cpu,
  FolderOpen,
  HardDrive,
  KeyRound,
  Maximize2,
  Minus,
  Play,
  Plus,
  RotateCw,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';

interface DesktopProfile {
  id: string;
  name: string;
  series_index: number;
  url: string;
  viewport_width: number;
  viewport_height: number;
}

interface ChromeInfo {
  found: boolean;
  executablePath: string;
  version: string;
  userDataRoot: string | null;
}

interface CredentialItem {
  id: string;
  label: string;
  site_url: string;
  username: string;
  userId: string;
  password: string;
}

declare global {
  interface Window {
    cpmpDesktop?: {
      detectChrome: () => Promise<ChromeInfo>;
      browseChromeExecutable: () => Promise<ChromeInfo | null>;
      listProfiles: () => Promise<DesktopProfile[]>;
      createBatch: (count: number) => Promise<DesktopProfile[]>;
      launchChromeExternal: (profileId: string) => Promise<{ pid?: number }>;
      stopChromeExternal: (profileId: string) => Promise<void>;
      mountEmbedded: (opts: { profileId: string; url: string; bounds: { x: number; y: number; width: number; height: number } }) => Promise<void>;
      clearHistory: (profileId: string) => Promise<{ cleared: boolean }>;
      saveCredential: (input: { profileId: string; label: string; siteUrl: string; username: string; userId: string; password: string }) => Promise<{ id: string }>;
      listCredentials: (profileId: string) => Promise<CredentialItem[]>;
      getTelemetry: () => Promise<{ ramPercent: number; ramUsedMb: number; ramTotalMb: number; runningExternalChrome: number; embeddedViews: number }>;
    };
  }
}

export default function App() {
  const [chromeInfo, setChromeInfo] = useState<ChromeInfo | null>(null);
  const [profiles, setProfiles] = useState<DesktopProfile[]>([]);
  const [createCount, setCreateCount] = useState(8);
  const [selectedSeries, setSelectedSeries] = useState<number>(1);
  const [runningIds, setRunningIds] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState('Ready — Isolated Chrome Profiles');
  const [telemetry, setTelemetry] = useState<{ ramPercent: number; ramUsedMb: number; ramTotalMb: number; runningExternalChrome: number } | null>(null);
  const [vaultProfile, setVaultProfile] = useState<DesktopProfile | null>(null);
  const [creds, setCreds] = useState<CredentialItem[]>([]);
  const [credForm, setCredForm] = useState({ label: '', siteUrl: 'https://www.google.com', username: '', userId: '', password: '' });

  const refresh = async () => {
    if (!window.cpmpDesktop) return;
    const [c, p, t] = await Promise.all([
      window.cpmpDesktop.detectChrome(),
      window.cpmpDesktop.listProfiles(),
      window.cpmpDesktop.getTelemetry(),
    ]);
    setChromeInfo(c);
    setProfiles(p);
    setTelemetry(t);
  };

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      window.cpmpDesktop?.getTelemetry().then(setTelemetry).catch(() => {});
    }, 2500);
    return () => clearInterval(timer);
  }, []);

  const maxSeries = Math.max(1, ...profiles.map((p) => p.series_index));
  const visible = profiles.filter((p) => p.series_index === selectedSeries);

  const openVault = async (p: DesktopProfile) => {
    setVaultProfile(p);
    const list = (await window.cpmpDesktop?.listCredentials(p.id)) || [];
    setCreds(list);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#050816', color: '#f1f5f9', fontFamily: 'system-ui, sans-serif' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 20px', background: '#090f26', borderBottom: '1px solid #1e3a8a' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Chrome size={26} color="#3b82f6" />
          <div>
            <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Chrome Profile Manager Pro</h1>
            <div style={{ fontSize: 12, color: chromeInfo?.found ? '#4ade80' : '#f87171', marginTop: 2 }}>
              {chromeInfo?.found ? `Google Chrome ${chromeInfo.version} — ${chromeInfo.executablePath}` : 'Chrome not found — Browse chrome.exe'}
            </div>
          </div>
        </div>
        <button
          onClick={async () => {
            const res = await window.cpmpDesktop?.browseChromeExecutable();
            if (res) setChromeInfo(res);
          }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#2563eb', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 14px', cursor: 'pointer', fontWeight: 600, fontSize: 12 }}
        >
          <FolderOpen size={14} /> Browse chrome.exe
        </button>
      </header>

      <div style={{ padding: 16, flex: 1 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', padding: 12, background: '#0a1026', border: '1px solid #1e3a8a', borderRadius: 12, marginBottom: 16 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Total Profiles to Create:</span>
          <button onClick={() => setCreateCount((c) => Math.max(1, c - 1))} style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, width: 28, height: 28, cursor: 'pointer' }}><Minus size={14} /></button>
          <input
            type="number"
            min={1}
            max={50}
            value={createCount}
            onChange={(e) => setCreateCount(Number(e.target.value) || 1)}
            style={{ width: 60, textAlign: 'center', padding: '5px', borderRadius: 6, border: '1px solid #334155', background: '#050816', color: '#fff', fontWeight: 700 }}
          />
          <button onClick={() => setCreateCount((c) => Math.min(50, c + 1))} style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, width: 28, height: 28, cursor: 'pointer' }}><Plus size={14} /></button>
          <button
            onClick={async () => {
              await window.cpmpDesktop?.createBatch(createCount);
              setStatusMsg(`Created ${createCount} isolated Chrome profiles`);
              await refresh();
            }}
            style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: 8, padding: '8px 14px', cursor: 'pointer', fontWeight: 700, fontSize: 12 }}
          >
            Create Profiles
          </button>

          <div style={{ display: 'flex', gap: 6, marginLeft: 8 }}>
            {[4, 8, 12, 16, 20].map((n) => (
              <button
                key={n}
                onClick={() => setCreateCount(n)}
                style={{ width: 28, height: 28, borderRadius: '50%', border: 'none', background: createCount === n ? '#2563eb' : '#1e293b', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}
              >
                {n}
              </button>
            ))}
          </div>

          <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
            {Array.from({ length: maxSeries }, (_, i) => i + 1).map((s) => (
              <button
                key={s}
                onClick={() => setSelectedSeries(s)}
                style={{ padding: '6px 10px', borderRadius: 6, border: 'none', background: selectedSeries === s ? '#7c3aed' : '#1e293b', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
              >
                Series {s}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
          {visible.map((p) => {
            const active = Boolean(runningIds[p.id]);
            return (
              <div key={p.id} style={{ background: '#0b122b', border: '1px solid #2563eb55', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 14 }}>{p.name}</strong>
                  <span style={{ fontSize: 11, color: active ? '#4ade80' : '#94a3b8' }}>{active ? 'Running' : 'Stopped'}</span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    onClick={async () => {
                      await window.cpmpDesktop?.clearHistory(p.id);
                      setStatusMsg(`Cleared history & cookies for ${p.name}`);
                    }}
                    style={{ flex: 1, background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 8px', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                  >
                    <Trash2 size={11} /> Clear
                  </button>
                  <button
                    onClick={() => openVault(p)}
                    style={{ flex: 1, background: '#16a34a', color: '#fff', border: 'none', borderRadius: 6, padding: '6px 8px', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                  >
                    <KeyRound size={11} /> Vault
                  </button>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {!active ? (
                    <button
                      onClick={async () => {
                        try {
                          const r = await window.cpmpDesktop?.launchChromeExternal(p.id);
                          setRunningIds((prev) => ({ ...prev, [p.id]: true }));
                          setStatusMsg(`Launched ${p.name} in Google Chrome (PID ${r?.pid})`);
                        } catch (err) {
                          setStatusMsg((err as Error).message);
                        }
                      }}
                      style={{ flex: 1, background: '#16a34a', color: '#fff', border: 'none', borderRadius: 6, padding: '7px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                    >
                      <Play size={12} /> Start Chrome
                    </button>
                  ) : (
                    <button
                      onClick={async () => {
                        await window.cpmpDesktop?.stopChromeExternal(p.id);
                        setRunningIds((prev) => ({ ...prev, [p.id]: false }));
                        setStatusMsg(`Stopped ${p.name}`);
                      }}
                      style={{ flex: 1, background: '#e11d48', color: '#fff', border: 'none', borderRadius: 6, padding: '7px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}
                    >
                      <Square size={12} /> Stop
                    </button>
                  )}
                  <button
                    onClick={async () => {
                      await window.cpmpDesktop?.stopChromeExternal(p.id);
                      await window.cpmpDesktop?.launchChromeExternal(p.id);
                      setRunningIds((prev) => ({ ...prev, [p.id]: true }));
                    }}
                    style={{ background: '#1e293b', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 10px', cursor: 'pointer' }}
                  >
                    <RotateCw size={12} />
                  </button>
                </div>
                <div style={{ background: '#050816', border: '1px solid #1e293b', borderRadius: 8, padding: 12, fontSize: 11, color: '#94a3b8', minHeight: 160, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
                  <Maximize2 size={20} color="#3b82f6" style={{ marginBottom: 8 }} />
                  <div>Mobile Viewport ({p.viewport_width}x{p.viewport_height})</div>
                  <div style={{ marginTop: 4 }}>{p.url}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {vaultProfile && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div style={{ width: '100%', maxWidth: 520, background: '#0b122b', border: '1px solid #2563eb', borderRadius: 12, padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}><ShieldCheck size={16} color="#4ade80" /> DPAPI Encrypted Vault — {vaultProfile.name}</strong>
              <button onClick={() => setVaultProfile(null)} style={{ background: '#1e293b', color: '#fff', border: 'none', borderRadius: 6, padding: '4px 10px', cursor: 'pointer' }}>Close</button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await window.cpmpDesktop?.saveCredential({ profileId: vaultProfile.id, ...credForm });
                setCredForm({ label: '', siteUrl: 'https://www.google.com', username: '', userId: '', password: '' });
                await openVault(vaultProfile);
              }}
              style={{ display: 'grid', gap: 8, marginBottom: 14 }}
            >
              <input placeholder="Label" required value={credForm.label} onChange={(e) => setCredForm({ ...credForm, label: e.target.value })} style={{ padding: 8, borderRadius: 6, border: '1px solid #334155', background: '#050816', color: '#fff' }} />
              <input placeholder="Username" value={credForm.username} onChange={(e) => setCredForm({ ...credForm, username: e.target.value })} style={{ padding: 8, borderRadius: 6, border: '1px solid #334155', background: '#050816', color: '#fff' }} />
              <input placeholder="Password" type="password" required value={credForm.password} onChange={(e) => setCredForm({ ...credForm, password: e.target.value })} style={{ padding: 8, borderRadius: 6, border: '1px solid #334155', background: '#050816', color: '#fff' }} />
              <button type="submit" style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: 6, padding: 8, fontWeight: 700, cursor: 'pointer' }}>Save Encrypted with Windows DPAPI</button>
            </form>
            <div style={{ display: 'grid', gap: 6, maxHeight: 180, overflowY: 'auto' }}>
              {creds.map((c) => (
                <div key={c.id} style={{ padding: 8, background: '#050816', borderRadius: 6, fontSize: 12 }}>
                  <strong>{c.label}</strong> — {c.username}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <footer style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 20px', background: '#080d22', borderTop: '1px solid #1e3a8a', fontSize: 12, color: '#cbd5e1' }}>
        <div style={{ display: 'flex', gap: 16 }}>
          <span><HardDrive size={12} /> RAM: {telemetry ? `${telemetry.ramPercent}%` : '—'}</span>
          <span><Cpu size={12} /> Running Chrome Windows: {telemetry?.runningExternalChrome ?? 0}</span>
        </div>
        <span>{statusMsg}</span>
      </footer>
    </div>
  );
}
