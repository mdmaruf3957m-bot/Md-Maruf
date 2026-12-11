# Chrome Profile Manager Pro — Windows 10 & 11 Desktop Edition

## Features Included
- **Real Google Chrome Integration**: Auto-detects `chrome.exe` from Windows Registry and `Program Files` / `%LOCALAPPDATA%`, or lets you browse manually.
- **Independent Profile Isolation**: Every profile uses its own `--user-data-dir` and Electron `persist:<profileId>` partition with isolated cookies, history, cache, extensions, and localStorage.
- **Windows DPAPI Credential Vault**: Encrypts saved usernames, user IDs, and passwords natively using Electron `safeStorage` (Windows DPAPI).
- **SQLite Persistence**: Stores profiles, series grouping, credentials, and settings in `%APPDATA%\Chrome Profile Manager Pro\cpmp-desktop.db` (preserved across application updates).

## Building the Windows Installer (.exe) & Portable (.exe)
1. Install **Node.js 20 LTS** or newer on Windows 10/11.
2. Extract this `electron-app` folder anywhere on your PC.
3. Double-click **`BUILD_WINDOWS_EXE.bat`** (or run `npm install && npm run dist:win` in PowerShell).
4. Generated Windows binaries appear in `dist-installer/`:
   - `Chrome Profile Manager Pro Setup 1.0.0.exe` (Full NSIS Windows Installer with Desktop & Start Menu shortcuts)
   - `Chrome-Profile-Manager-Pro-1.0.0-Portable.exe` (Standalone Portable EXE)
