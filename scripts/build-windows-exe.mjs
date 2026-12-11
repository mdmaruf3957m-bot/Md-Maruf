import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

const ROOT_DIR = process.cwd();
const ELECTRON_SRC = path.join(ROOT_DIR, 'electron-app');
const BUILD_WORK_DIR = path.join(os.tmpdir(), 'cpmp-win-build');
const OUT_DIR = path.join(ROOT_DIR, 'dist-windows');
const NSIS_CACHE_BASE = path.join(os.homedir(), '.cache', 'electron-builder', 'nsis');

function findFileRecursive(dir, targetName) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isFile() && e.name === targetName) return full;
    if (e.isDirectory()) {
      const found = findFileRecursive(full, targetName);
      if (found) return found;
    }
  }
  return null;
}

function findNsisRoot() {
  const makensis = findFileRecursive(NSIS_CACHE_BASE, 'makensis');
  if (!makensis) return null;
  // .../nsis-3.0.4.1-xxxx/linux/makensis -> parent of linux is NSISDIR
  return {
    makensis,
    nsisDir: path.dirname(path.dirname(makensis)),
  };
}

async function ensureNsisBinary() {
  const existing = findNsisRoot();
  if (existing) return existing;

  console.log('[build-windows] Downloading native Linux NSIS compiler (nsis-3.0.4.1)...');
  const destDir = path.join(NSIS_CACHE_BASE, 'nsis-3.0.4.1', 'nsis-3.0.4.1-portable');
  fs.mkdirSync(destDir, { recursive: true });
  const archivePath = path.join(NSIS_CACHE_BASE, 'nsis-3.0.4.1.7z');
  const url = 'https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z';

  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download NSIS compiler: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(archivePath, buf);

  let sevenZip =
    findFileRecursive(path.join(os.homedir(), '.cache', 'electron-builder'), '7za') ||
    findFileRecursive(path.join(BUILD_WORK_DIR, 'node_modules'), '7za');
  if (!sevenZip) {
    const { pathToFileURL } = await import('node:url');
    const mod = await import(pathToFileURL(path.join(BUILD_WORK_DIR, 'node_modules', 'app-builder-lib', 'out', 'toolsets', '7zip.js')).href);
    sevenZip = await mod.getPath7za();
  }
  if (!sevenZip) {
    throw new Error('7za extractor binary not found.');
  }
  fs.chmodSync(sevenZip, 0o755);
  execFileSync(sevenZip, ['x', '-y', `-o${destDir}`, archivePath], { stdio: 'inherit' });

  const makensis = findFileRecursive(destDir, 'makensis');
  if (!makensis) throw new Error('makensis binary missing after extraction.');
  fs.chmodSync(makensis, 0o755);
  return { makensis, nsisDir: path.dirname(path.dirname(makensis)) };
}

async function main() {
  fs.mkdirSync(BUILD_WORK_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log('[build-windows] Syncing Electron desktop project...');
  const filesToCopy = ['package.json', 'electron-builder.yml', 'tsconfig.electron.json', 'vite.config.ts', 'index.html', 'BUILD_WINDOWS_EXE.bat', 'README_WINDOWS.md'];
  for (const f of filesToCopy) {
    const src = path.join(ELECTRON_SRC, f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(BUILD_WORK_DIR, f));
  }
  for (const d of ['src', 'electron', 'resources']) {
    const srcDir = path.join(ELECTRON_SRC, d);
    if (fs.existsSync(srcDir)) {
      fs.cpSync(srcDir, path.join(BUILD_WORK_DIR, d), { recursive: true, force: true });
    }
  }

  if (!fs.existsSync(path.join(BUILD_WORK_DIR, 'node_modules', '.bin', 'electron-builder'))) {
    console.log('[build-windows] Installing Electron & Windows dependencies...');
    execFileSync('npm', ['install', '--no-audit', '--no-fund'], {
      cwd: BUILD_WORK_DIR,
      stdio: 'inherit',
    });
  }

  console.log('[build-windows] Compiling React & Electron TypeScript...');
  execFileSync('npm', ['run', 'build'], {
    cwd: BUILD_WORK_DIR,
    stdio: 'inherit',
  });

  console.log('[build-windows] Packaging win32 x64 Electron bundle...');
  const ebBin = path.join(BUILD_WORK_DIR, 'node_modules', '.bin', 'electron-builder');
  execFileSync(
    ebBin,
    ['--win', 'dir', '--x64', '--projectDir', BUILD_WORK_DIR, '-c.win.signAndEditExecutable=false'],
    { cwd: BUILD_WORK_DIR, stdio: 'inherit' },
  );

  const winUnpacked = path.join(BUILD_WORK_DIR, 'dist-installer', 'win-unpacked');
  if (!fs.existsSync(path.join(winUnpacked, 'Chrome Profile Manager Pro.exe'))) {
    throw new Error('win-unpacked Electron executable was not generated.');
  }

  const nsis = await ensureNsisBinary();
  const installerOut = path.join(OUT_DIR, 'Chrome-Profile-Manager-Pro-Setup-1.0.0.exe');
  const portableOut = path.join(OUT_DIR, 'Chrome-Profile-Manager-Pro-1.0.0-Portable.exe');

  const installerNsi = `Unicode true
!include "MUI2.nsh"

Name "Chrome Profile Manager Pro"
OutFile "${installerOut}"
InstallDir "$LOCALAPPDATA\\Programs\\Chrome Profile Manager Pro"
InstallDirRegKey HKCU "Software\\ChromeProfileManagerPro" "InstallDir"
RequestExecutionLevel user
SetCompressor zlib

!define MUI_ABORTWARNING
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\\Chrome Profile Manager Pro.exe"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Install"
  SetOutPath "$INSTDIR"
  File /r "${winUnpacked}\\*.*"

  WriteRegStr HKCU "Software\\ChromeProfileManagerPro" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ChromeProfileManagerPro" "DisplayName" "Chrome Profile Manager Pro"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ChromeProfileManagerPro" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ChromeProfileManagerPro" "Publisher" "Chrome Profile Manager Pro"
  WriteRegStr HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ChromeProfileManagerPro" "UninstallString" '"$INSTDIR\\Uninstall.exe"'
  WriteUninstaller "$INSTDIR\\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\\Chrome Profile Manager Pro"
  CreateShortCut "$SMPROGRAMS\\Chrome Profile Manager Pro\\Chrome Profile Manager Pro.lnk" "$INSTDIR\\Chrome Profile Manager Pro.exe"
  CreateShortCut "$SMPROGRAMS\\Chrome Profile Manager Pro\\Uninstall.lnk" "$INSTDIR\\Uninstall.exe"
  CreateShortCut "$DESKTOP\\Chrome Profile Manager Pro.lnk" "$INSTDIR\\Chrome Profile Manager Pro.exe"
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\\Chrome Profile Manager Pro.lnk"
  Delete "$SMPROGRAMS\\Chrome Profile Manager Pro\\Chrome Profile Manager Pro.lnk"
  Delete "$SMPROGRAMS\\Chrome Profile Manager Pro\\Uninstall.lnk"
  RMDir "$SMPROGRAMS\\Chrome Profile Manager Pro"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\ChromeProfileManagerPro"
  DeleteRegKey HKCU "Software\\ChromeProfileManagerPro"
SectionEnd
`;

  const portableNsi = `Unicode true
Name "Chrome Profile Manager Pro Portable"
OutFile "${portableOut}"
RequestExecutionLevel user
SilentInstall silent
SetCompressor zlib

Section "RunPortable"
  InitPluginsDir
  SetOutPath "$PLUGINSDIR\\app"
  File /r "${winUnpacked}\\*.*"
  ExecWait '"$PLUGINSDIR\\app\\Chrome Profile Manager Pro.exe"'
SectionEnd
`;

  const installerNsiPath = path.join(BUILD_WORK_DIR, 'installer.nsi');
  const portableNsiPath = path.join(BUILD_WORK_DIR, 'portable.nsi');
  fs.writeFileSync(installerNsiPath, installerNsi);
  fs.writeFileSync(portableNsiPath, portableNsi);

  console.log('[build-windows] Compiling Windows Setup Installer (.exe)...');
  execFileSync(nsis.makensis, [installerNsiPath], {
    env: { ...process.env, NSISDIR: nsis.nsisDir },
    stdio: 'inherit',
  });

  console.log('[build-windows] Compiling Windows Portable (.exe)...');
  execFileSync(nsis.makensis, [portableNsiPath], {
    env: { ...process.env, NSISDIR: nsis.nsisDir },
    stdio: 'inherit',
  });

  fs.chmodSync(OUT_DIR, 0o755);
  fs.chmodSync(installerOut, 0o644);
  fs.chmodSync(portableOut, 0o644);

  console.log('[build-windows] Done! Generated:');
  console.log(' -', installerOut, fs.statSync(installerOut).size, 'bytes');
  console.log(' -', portableOut, fs.statSync(portableOut).size, 'bytes');
}

main().catch((err) => {
  console.error('[build-windows] FAILED:', err);
  process.exit(1);
});
