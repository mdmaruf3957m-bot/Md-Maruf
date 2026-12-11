import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { addLog } from './db.ts';

export const DIST_WINDOWS_DIR = path.resolve(process.cwd(), 'dist-windows');
export const INSTALLER_EXE_PATH = path.join(DIST_WINDOWS_DIR, 'Chrome-Profile-Manager-Pro-Setup-1.0.0.exe');
export const PORTABLE_EXE_PATH = path.join(DIST_WINDOWS_DIR, 'Chrome-Profile-Manager-Pro-1.0.0-Portable.exe');

export interface WindowsBuildState {
  building: boolean;
  lastError: string | null;
  lastLine: string;
  startedAt: string | null;
  completedAt: string | null;
}

const state: WindowsBuildState = {
  building: false,
  lastError: null,
  lastLine: 'Idle',
  startedAt: null,
  completedAt: null,
};

export function getWindowsBuildState(): WindowsBuildState {
  return { ...state };
}

export function startWindowsExeBuild(): WindowsBuildState {
  if (state.building) return getWindowsBuildState();

  state.building = true;
  state.lastError = null;
  state.lastLine = 'Starting Windows .EXE build...';
  state.startedAt = new Date().toISOString();
  state.completedAt = null;

  const scriptPath = path.resolve(process.cwd(), 'scripts', 'build-windows-exe.mjs');
  const child = spawn(process.execPath, [scriptPath], {
    cwd: process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const onChunk = (buf: Buffer) => {
    const lines = buf.toString('utf8').split(/\r?\n/).filter(Boolean);
    if (lines.length > 0) {
      state.lastLine = lines[lines.length - 1].slice(0, 180);
    }
  };

  child.stdout.on('data', onChunk);
  child.stderr.on('data', onChunk);

  child.on('exit', (code) => {
    state.building = false;
    state.completedAt = new Date().toISOString();
    if (code === 0 && fs.existsSync(INSTALLER_EXE_PATH)) {
      state.lastError = null;
      state.lastLine = 'Windows .EXE installers ready for download.';
      addLog('info', 'build', 'Successfully built Windows Installer (.exe) and Portable (.exe).');
    } else {
      state.lastError = `Build exited with code ${code}`;
      addLog('error', 'build', `Windows .EXE build failed: ${state.lastError}`);
    }
  });

  child.on('error', (err) => {
    state.building = false;
    state.lastError = err.message;
    state.completedAt = new Date().toISOString();
    addLog('error', 'build', `Windows .EXE build error: ${err.message}`);
  });

  return getWindowsBuildState();
}
