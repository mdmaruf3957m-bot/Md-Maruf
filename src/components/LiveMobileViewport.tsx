import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Globe, Lock, Play, RotateCw, Unlock, Wifi } from 'lucide-react';
import type { BrowserProfile } from '../../shared/types';

interface LiveMobileViewportProps {
  profile: BrowserProfile;
  panelHeight: number;
  isMaximized?: boolean;
  onStart: () => void;
  onResume: () => void;
  onToggleLock?: () => void;
  onNavigate: (url: string) => void;
}

export const LiveMobileViewport: React.FC<LiveMobileViewportProps> = ({
  profile,
  panelHeight,
  isMaximized = false,
  onStart,
  onResume,
  onToggleLock,
  onNavigate,
}) => {
  const [frameSrc, setFrameSrc] = useState<string | null>(null);
  const [addressValue, setAddressValue] = useState(profile.url);
  const [liveTime, setLiveTime] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  );
  const [isFocused, setIsFocused] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAddressValue(profile.url);
  }, [profile.url]);

  useEffect(() => {
    const timer = setInterval(() => {
      setLiveTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (profile.status !== 'running' && profile.status !== 'starting' && profile.status !== 'paused') {
      setFrameSrc(null);
      return;
    }

    let cancelled = false;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws/browser`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!cancelled) {
        ws.send(JSON.stringify({ type: 'subscribe', profileId: profile.id }));
      }
    };

    ws.onmessage = (evt) => {
      if (cancelled) return;
      try {
        const msg = JSON.parse(evt.data);
        if (msg.profileId !== profile.id) return;
        if (msg.type === 'frame' && msg.data) {
          setFrameSrc(`data:image/jpeg;base64,${msg.data}`);
          if (msg.url) setAddressValue(msg.url);
        } else if (msg.type === 'meta' && msg.url) {
          setAddressValue(msg.url);
        }
      } catch {
        // ignore
      }
    };

    // Fetch initial frame via HTTP fallback in case WS subscribes slightly after initial render
    fetch(`/api/profiles/${profile.id}/frame`)
      .then((r) => (r.status === 200 ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.data) {
          setFrameSrc(`data:image/jpeg;base64,${d.data}`);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      ws.close();
      wsRef.current = null;
    };
  }, [profile.id, profile.status]);

  const sendInput = async (action: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'input', profileId: profile.id, action }));
    } else {
      await fetch(`/api/profiles/${profile.id}/input`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action),
      }).catch(() => {});
    }
  };

  const handleViewportClick = (e: React.MouseEvent<HTMLImageElement>) => {
    if (profile.is_locked || profile.status !== 'running') return;
    containerRef.current?.focus();
    setIsFocused(true);
    const img = imgRef.current;
    if (!img) return;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    const targetX = Math.round(relX * profile.viewport_width);
    const targetY = Math.round(relY * profile.viewport_height);
    sendInput({ type: 'click', x: targetX, y: targetY });
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (profile.is_locked || profile.status !== 'running') return;
    e.stopPropagation();
    sendInput({ type: 'wheel', deltaX: Math.round(e.deltaX), deltaY: Math.round(e.deltaY) });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (profile.is_locked || profile.status !== 'running') return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    e.preventDefault();
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      sendInput({ type: 'type', text: e.key });
    } else {
      const keyMap: Record<string, string> = {
        Enter: 'Enter',
        Backspace: 'Backspace',
        Tab: 'Tab',
        Escape: 'Escape',
        ArrowUp: 'ArrowUp',
        ArrowDown: 'ArrowDown',
        ArrowLeft: 'ArrowLeft',
        ArrowRight: 'ArrowRight',
        Delete: 'Delete',
        ' ': 'Space',
      };
      const mapped = keyMap[e.key];
      if (mapped) {
        sendInput({ type: 'key', key: mapped });
      }
    }
  };

  const effectiveHeight = isMaximized ? Math.max(540, Math.round(window.innerHeight * 0.74)) : panelHeight;

  return (
    <div className="flex flex-col rounded-xl border border-slate-700/80 bg-[#050a18] overflow-hidden">
      {/* Compact Browser Navigation Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!profile.is_locked) onNavigate(addressValue);
        }}
        className="flex items-center gap-1.5 px-2 py-1.5 bg-[#0b132b] border-b border-slate-800"
      >
        <button
          type="button"
          onClick={() => sendInput({ type: 'back' })}
          disabled={profile.is_locked || profile.status !== 'running'}
          title="Back"
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => sendInput({ type: 'forward' })}
          disabled={profile.is_locked || profile.status !== 'running'}
          title="Forward"
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition-colors"
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => sendInput({ type: 'reload' })}
          disabled={profile.is_locked || profile.status !== 'running'}
          title="Reload"
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-35 transition-colors"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>

        <div className="flex-1 flex items-center gap-1.5 bg-[#050816] border border-slate-700/80 rounded-md px-2 py-1">
          <Lock className={`w-3 h-3 shrink-0 ${profile.is_locked ? 'text-amber-400' : 'text-emerald-400'}`} />
          <input
            type="text"
            value={addressValue}
            disabled={profile.is_locked}
            onChange={(e) => setAddressValue(e.target.value)}
            placeholder="Enter URL or search..."
            aria-label={`URL for ${profile.name}`}
            className="w-full bg-transparent text-xs text-slate-200 placeholder-slate-500 focus:outline-none font-mono disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          disabled={profile.is_locked}
          className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
        >
          Go
        </button>
      </form>

      {/* Mobile Phone Status Bar */}
      <div className="flex items-center justify-between px-3 py-1 bg-black text-[11px] text-slate-300 font-mono tabular-nums border-b border-slate-800/80">
        <span>{liveTime}</span>
        <span className="text-slate-400 truncate max-w-[140px]">
          {profile.viewport_width}×{profile.viewport_height} · {Math.round(profile.zoom * 100)}%
        </span>
        <div className="flex items-center gap-1.5">
          <Wifi className="w-3 h-3 text-slate-300" />
          <span>92%</span>
        </div>
      </div>

      {/* Live Mobile Browser Screen */}
      <div
        ref={containerRef}
        tabIndex={0}
        onWheel={handleWheel}
        onKeyDown={handleKeyDown}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={{ height: `${effectiveHeight}px` }}
        className={`relative w-full bg-[#090e1f] overflow-auto flex items-start justify-center focus:outline-none ${
          isFocused && profile.status === 'running' ? 'ring-2 ring-blue-500/70 ring-inset' : ''
        }`}
      >
        {profile.is_locked ? (
          <div className="flex flex-col items-center justify-center h-full px-6 text-center gap-3 bg-slate-950/95 w-full">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center">
              <Lock className="w-6 h-6 text-amber-400" />
            </div>
            <div className="text-sm font-semibold text-amber-300">Profile Locked</div>
            <p className="text-xs text-slate-400 max-w-[240px] leading-relaxed">
              Timer and browser activity are paused for this profile only. Other profiles keep running.
            </p>
            {onToggleLock && (
              <button
                type="button"
                onClick={onToggleLock}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors"
              >
                <Unlock className="w-3.5 h-3.5" />
                Unlock &amp; Resume
              </button>
            )}
          </div>
        ) : profile.status === 'running' && frameSrc ? (
          <div
            style={{
              transform: `scale(${profile.zoom})`,
              transformOrigin: 'top center',
            }}
            className="w-full flex justify-center transition-transform duration-150"
          >
            <img
              ref={imgRef}
              src={frameSrc}
              alt={`${profile.name} live Chromium viewport`}
              onClick={handleViewportClick}
              draggable={false}
              className="w-full max-w-full h-auto cursor-pointer select-none block bg-white"
            />
          </div>
        ) : profile.status === 'starting' ? (
          <div className="flex flex-col items-center justify-center h-full px-6 text-center gap-3">
            <div className="w-8 h-8 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
            <div className="text-sm font-medium text-slate-200">Launching Isolated Chromium...</div>
            <div className="text-xs text-slate-400">Loading cookies, extensions &amp; mobile viewport</div>
          </div>
        ) : profile.status === 'paused' ? (
          <div className="flex flex-col items-center justify-center h-full px-6 text-center gap-3 bg-slate-950/90 w-full">
            <div className="text-sm font-semibold text-amber-300">Session Paused</div>
            <p className="text-xs text-slate-400 max-w-[230px]">
              Script execution and screen streaming are paused to save CPU &amp; memory.
            </p>
            <button
              type="button"
              onClick={onResume}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              Resume Session
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full w-full px-5 text-center gap-3 bg-gradient-to-b from-[#0c142d] to-[#060a17]">
            <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center">
              <Globe className="w-6 h-6 text-blue-400" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-100">{profile.name}</div>
              <div className="text-xs text-slate-400 mt-1 font-mono truncate max-w-[240px]">
                {profile.url}
              </div>
            </div>
            <div className="text-[11px] text-slate-400 max-w-[240px] leading-relaxed">
              Independent user data folder, cookies, history, and extensions ready.
            </div>
            <button
              type="button"
              onClick={onStart}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors shadow-sm"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Launch Chromium Screen
            </button>
          </div>
        )}
      </div>

      {profile.status === 'running' && (
        <div className="flex items-center justify-between px-2.5 py-1 bg-[#080f24] border-t border-slate-800/80 text-[11px] text-slate-400">
          <span>{isFocused ? 'Keyboard & mouse active in browser' : 'Click screen to type or interact'}</span>
          <span className="font-mono text-emerald-400">LIVE CDP</span>
        </div>
      )}
    </div>
  );
};
