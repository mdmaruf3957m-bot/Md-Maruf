export type ProfileStatus = 'stopped' | 'starting' | 'running' | 'paused' | 'crashed';

export interface BrowserProfile {
  id: string;
  name: string;
  series_index: number;
  sort_order: number;
  color: string;
  status: ProfileStatus;
  url: string;
  viewport_width: number;
  viewport_height: number;
  zoom: number;
  user_agent: string;
  user_data_dir: string;
  auto_restart: boolean;
  last_started_at: string | null;
  crash_count: number;
  is_locked: boolean;
  elapsed_seconds: number;
  created_at: string;
  updated_at: string;
  credential_count?: number;
  extension_count?: number;
  pid?: number | null;
  memory_mb?: number;
}

export interface StoredCredential {
  id: string;
  profile_id: string;
  label: string;
  site_url: string;
  username?: string;
  user_id?: string;
  password?: string;
  auto_login: boolean;
  locked: boolean;
  created_at: string;
  updated_at: string;
}

export interface ProfileExtension {
  id: string;
  profile_id: string;
  catalog_id: string;
  name: string;
  version: string;
  description: string;
  enabled: boolean;
  source: 'trusted-catalog' | 'chrome-web-store' | 'local-unpacked';
  permissions: string[];
  manifest_path: string;
  icon_url?: string;
  store_url?: string;
  installed_at: string;
}

export interface ActivityLog {
  id: number;
  profile_id: string | null;
  profile_name?: string | null;
  level: 'info' | 'warn' | 'error' | 'security';
  category: string;
  message: string;
  created_at: string;
}

export interface AppSettings {
  columns: number;
  panel_height: number;
  panel_width: number;
  auto_restart: boolean;
  max_running_warning: number;
  chrome_executable_path: string;
  theme_accent: 'blue' | 'purple' | 'emerald';
  startup_restore_sessions: boolean;
  auto_check_updates: boolean;
}

export interface ChromeDetectionInfo {
  found: boolean;
  executablePath: string;
  source: 'system-chrome' | 'custom-path' | 'playwright-chromium' | 'not-found';
  version: string;
  candidates: Array<{
    label: string;
    path: string;
    version: string;
    exists: boolean;
  }>;
  userDataRoot: string | null;
}

export interface DetectedSystemChromeProfile {
  directoryName: string;
  displayName: string;
  email: string;
  avatarIcon: string;
  fullPath: string;
  sizeMb: number;
  lastUsed: string | null;
}

export interface SystemTelemetry {
  cpuPercent: number;
  ramUsedMb: number;
  ramTotalMb: number;
  ramPercent: number;
  networkMbps: number;
  totalProfiles: number;
  runningProfiles: number;
  pausedProfiles: number;
  stoppedProfiles: number;
  chromeProcessCount: number;
  chromeTotalRamMb: number;
  resourceWarning: string | null;
  timestamp: string;
}

export interface CatalogExtension {
  id: string;
  name: string;
  version: string;
  description: string;
  publisher: string;
  verified: boolean;
  permissions: string[];
}

export interface ChromeWebStoreItem {
  id: string;
  name: string;
  description: string;
  publisher: string;
  rating: string;
  iconUrl: string;
  detailUrl: string;
  featured?: boolean;
}
