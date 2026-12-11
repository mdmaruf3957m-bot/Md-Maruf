import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  KeyRound,
  Lock,
  Maximize2,
  Play,
  Puzzle,
  RotateCw,
  Settings,
  Square,
  Trash2,
  Unlock,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { BrowserProfile } from '../../shared/types';
import { LiveMobileViewport } from './LiveMobileViewport';

function formatElapsed(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

interface ProfileCardProps {
  profile: BrowserProfile;
  panelHeight: number;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onStart: () => void;
  onStop: () => void;
  onResume: () => void;
  onRestart: () => void;
  onToggleLock: () => void;
  onNavigate: (url: string) => void;
  onZoomChange: (nextZoom: number) => void;
  onOpenClearHistory: () => void;
  onOpenExtensions: () => void;
  onOpenCredentials: () => void;
  onOpenSettings: () => void;
  onOpenFullscreen: () => void;
}

export const ProfileCard: React.FC<ProfileCardProps> = ({
  profile,
  panelHeight,
  collapsed,
  onToggleCollapse,
  onStart,
  onStop,
  onResume,
  onRestart,
  onToggleLock,
  onNavigate,
  onZoomChange,
  onOpenClearHistory,
  onOpenExtensions,
  onOpenCredentials,
  onOpenSettings,
  onOpenFullscreen,
}) => {
  const [displaySeconds, setDisplaySeconds] = useState<number>(profile.elapsed_seconds ?? 0);

  useEffect(() => {
    setDisplaySeconds(profile.elapsed_seconds ?? 0);
  }, [profile.elapsed_seconds, profile.status, profile.is_locked]);

  useEffect(() => {
    if (profile.status !== 'running' || profile.is_locked) return;
    const timer = setInterval(() => {
      setDisplaySeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [profile.status, profile.is_locked]);

  const statusConfig = profile.is_locked
    ? { label: 'Locked', text: 'text-amber-300', bg: 'bg-amber-500/20 border-amber-500/50' }
    : {
        running: { label: 'Running', text: 'text-emerald-400', bg: 'bg-emerald-500/15 border-emerald-500/40' },
        starting: { label: 'Starting', text: 'text-blue-400', bg: 'bg-blue-500/15 border-blue-500/40' },
        paused: { label: 'Paused', text: 'text-amber-400', bg: 'bg-amber-500/15 border-amber-500/40' },
        crashed: { label: 'Crashed', text: 'text-red-400', bg: 'bg-red-500/15 border-red-500/40' },
        stopped: { label: 'Stopped', text: 'text-slate-400', bg: 'bg-slate-800/80 border-slate-700' },
      }[profile.status];

  const isRunning = profile.status === 'running' || profile.status === 'starting';

  return (
    <article
      className={`flex flex-col rounded-xl bg-[#0b122b] border shadow-[0_0_24px_rgba(37,99,235,0.08)] overflow-hidden transition-colors ${
        profile.is_locked ? 'border-amber-500/55' : 'border-blue-500/35'
      }`}
    >
      {/* Card Header: PROFILE NAME | TIMER | RUNNING/LOCKED STATUS */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-[#0e1738] border-b border-slate-800/90">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 border border-white/20"
            style={{ backgroundColor: profile.color }}
            aria-hidden="true"
          >
            <span className="w-2 h-2 rounded-full bg-white" />
          </span>
          <h3 className="text-sm font-semibold text-white truncate">{profile.name}</h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            title={profile.is_locked ? 'Timer frozen (Locked)' : 'Active session timer'}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-mono tabular-nums whitespace-nowrap ${
              profile.is_locked
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : profile.status === 'running'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-slate-900/80 border-slate-700 text-slate-400'
            }`}
          >
            <Clock className="w-3 h-3 shrink-0" />
            {formatElapsed(displaySeconds)}
          </span>
          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${statusConfig.bg} ${statusConfig.text}`}>
            {statusConfig.label}
          </span>
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? 'Expand Viewport' : 'Collapse Viewport'}
            className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Action Row 1: [Clear History] [Extensions] [Saved] */}
      <div className="grid grid-cols-3 gap-1.5 px-2.5 pt-2">
        <button
          type="button"
          onClick={onOpenClearHistory}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-red-600/90 hover:bg-red-500 text-white text-[11px] font-semibold transition-colors whitespace-nowrap truncate"
        >
          <Trash2 className="w-3 h-3 shrink-0" />
          <span className="truncate">Clear History</span>
        </button>

        <button
          type="button"
          onClick={onOpenExtensions}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-purple-600/90 hover:bg-purple-500 text-white text-[11px] font-semibold transition-colors whitespace-nowrap truncate"
        >
          <Puzzle className="w-3 h-3 shrink-0" />
          <span className="truncate">Extensions ({profile.extension_count ?? 0})</span>
        </button>

        <button
          type="button"
          onClick={onOpenCredentials}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-emerald-600/90 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors whitespace-nowrap truncate"
        >
          <KeyRound className="w-3 h-3 shrink-0" />
          <span className="truncate">Saved ({profile.credential_count ?? 0})</span>
        </button>
      </div>

      {/* Action Row 2: [Start/Stop] [Lock/Unlock] [Restart] [Zoom -] [Zoom +] [Settings] [Full Screen] */}
      <div className="flex items-center gap-1 px-2.5 py-2">
        {isRunning ? (
          <button
            type="button"
            onClick={onStop}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
          >
            <Square className="w-3 h-3 fill-current" />
            Stop
          </button>
        ) : (
          <button
            type="button"
            disabled={profile.is_locked}
            onClick={profile.status === 'paused' ? onResume : onStart}
            title={profile.is_locked ? 'Unlock profile to start or resume' : 'Start Profile'}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
          >
            <Play className="w-3 h-3 fill-current" />
            Start
          </button>
        )}

        <button
          type="button"
          onClick={onToggleLock}
          aria-pressed={profile.is_locked}
          title={
            profile.is_locked
              ? 'Unlock profile & resume timer and browser activity'
              : 'Lock profile (pause timer & activity for this profile only)'
          }
          className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
            profile.is_locked
              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              : 'bg-slate-800 hover:bg-amber-500/20 hover:text-amber-300 text-slate-200 border border-slate-700/80'
          }`}
        >
          {profile.is_locked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
          {profile.is_locked ? 'Unlock' : 'Lock'}
        </button>

        <button
          type="button"
          disabled={profile.is_locked}
          onClick={onRestart}
          title={profile.is_locked ? 'Unlock profile before restarting' : 'Restart Profile'}
          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition-colors"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={profile.is_locked}
          onClick={() => onZoomChange(Math.max(0.5, Number((profile.zoom - 0.1).toFixed(2))))}
          title="Zoom Out"
          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition-colors"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={profile.is_locked}
          onClick={() => onZoomChange(Math.min(2.0, Number((profile.zoom + 0.1).toFixed(2))))}
          title="Zoom In"
          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 transition-colors"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="Profile Settings"
          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenFullscreen}
          title="Full Screen / Maximize"
          className="p-1.5 rounded-md bg-blue-600/80 hover:bg-blue-500 text-white transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Large Mobile Browser Viewport */}
      {!collapsed && (
        <div className="px-2.5 pb-2.5">
          <LiveMobileViewport
            profile={profile}
            panelHeight={panelHeight}
            onStart={onStart}
            onResume={onResume}
            onToggleLock={onToggleLock}
            onNavigate={onNavigate}
          />
        </div>
      )}
    </article>
  );
};
