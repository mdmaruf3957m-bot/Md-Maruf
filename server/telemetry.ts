import os from 'node:os';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { getAllSettings, listProfiles } from './db.ts';
import type { SystemTelemetry } from '../shared/types.ts';

let prevCpuTimes = os.cpus().map((c) => c.times);
let prevNetBytes: { rx: number; tx: number; time: number } | null = null;

function readCpuPercent(): number {
  const current = os.cpus().map((c) => c.times);
  let idleDelta = 0;
  let totalDelta = 0;

  for (let i = 0; i < current.length; i++) {
    const prev = prevCpuTimes[i] || current[i];
    const curr = current[i];
    const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
    const currTotal = curr.user + curr.nice + curr.sys + curr.idle + curr.irq;
    idleDelta += curr.idle - prev.idle;
    totalDelta += currTotal - prevTotal;
  }
  prevCpuTimes = current;
  if (totalDelta <= 0) return 0;
  const usage = ((totalDelta - idleDelta) / totalDelta) * 100;
  return Math.max(0, Math.min(100, Math.round(usage * 10) / 10));
}

function readNetworkMbps(): number {
  try {
    if (process.platform === 'linux' && fs.existsSync('/proc/net/dev')) {
      const content = fs.readFileSync('/proc/net/dev', 'utf8');
      const lines = content.split('\n').slice(2);
      let rx = 0;
      let tx = 0;
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('lo:')) continue;
        const parts = trimmed.split(/[:\s]+/).filter(Boolean);
        if (parts.length >= 10) {
          rx += Number(parts[1]) || 0;
          tx += Number(parts[9]) || 0;
        }
      }
      const now = Date.now();
      if (prevNetBytes) {
        const dt = Math.max(0.2, (now - prevNetBytes.time) / 1000);
        const bytesDelta = Math.max(0, (rx - prevNetBytes.rx) + (tx - prevNetBytes.tx));
        prevNetBytes = { rx, tx, time: now };
        const mbps = (bytesDelta * 8) / (dt * 1_000_000);
        return Math.round(mbps * 100) / 100;
      }
      prevNetBytes = { rx, tx, time: now };
    }
  } catch {
    // ignore
  }
  return 0;
}

export function readChromeProcessStats(): { count: number; totalRamMb: number } {
  try {
    if (process.platform !== 'win32') {
      const out = execFileSync('ps', ['-eo', 'rss,comm'], {
        timeout: 1500,
        encoding: 'utf8',
      });
      let count = 0;
      let totalKb = 0;
      for (const line of out.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const match = trimmed.match(/^(\d+)\s+(.+)$/);
        if (!match) continue;
        const rssKb = Number(match[1]);
        const comm = match[2].toLowerCase();
        if (comm.includes('chrome') || comm.includes('chromium') || comm.includes('headless')) {
          count++;
          totalKb += rssKb;
        }
      }
      return {
        count,
        totalRamMb: Math.round(totalKb / 1024),
      };
    }
  } catch {
    // ignore
  }
  return { count: 0, totalRamMb: 0 };
}

export function collectSystemTelemetry(activeProfileCount: number, pausedProfileCount: number): SystemTelemetry {
  const cpuPercent = readCpuPercent();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const ramTotalMb = Math.round(totalMem / (1024 * 1024));
  const ramUsedMb = Math.round(usedMem / (1024 * 1024));
  const ramPercent = Math.round((usedMem / totalMem) * 1000) / 10;
  const networkMbps = readNetworkMbps();
  const chromeStats = readChromeProcessStats();

  const profiles = listProfiles();
  const settings = getAllSettings();
  const totalProfiles = profiles.length;
  const runningProfiles = activeProfileCount;
  const pausedProfiles = pausedProfileCount;
  const stoppedProfiles = Math.max(0, totalProfiles - runningProfiles - pausedProfiles);

  let resourceWarning: string | null = null;
  if (runningProfiles >= settings.max_running_warning) {
    resourceWarning = `High concurrency: ${runningProfiles} active Chromium sessions running (threshold ${settings.max_running_warning}).`;
  } else if (ramPercent >= 88) {
    resourceWarning = `System memory usage is high (${ramPercent}%). Consider pausing or stopping unused profiles.`;
  }

  return {
    cpuPercent,
    ramUsedMb,
    ramTotalMb,
    ramPercent,
    networkMbps,
    totalProfiles,
    runningProfiles,
    pausedProfiles,
    stoppedProfiles,
    chromeProcessCount: chromeStats.count,
    chromeTotalRamMb: chromeStats.totalRamMb,
    resourceWarning,
    timestamp: new Date().toISOString(),
  };
}
