import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('cpmpDesktop', {
  detectChrome: () => ipcRenderer.invoke('chrome:detect'),
  browseChromeExecutable: () => ipcRenderer.invoke('chrome:browse'),
  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  createBatch: (count: number) => ipcRenderer.invoke('profiles:createBatch', count),
  launchChromeExternal: (profileId: string) => ipcRenderer.invoke('profiles:launchChromeExternal', profileId),
  stopChromeExternal: (profileId: string) => ipcRenderer.invoke('profiles:stopChromeExternal', profileId),
  mountEmbedded: (opts: { profileId: string; url: string; bounds: { x: number; y: number; width: number; height: number } }) =>
    ipcRenderer.invoke('profiles:mountEmbedded', opts),
  clearHistory: (profileId: string) => ipcRenderer.invoke('profiles:clearHistory', profileId),
  saveCredential: (input: { profileId: string; label: string; siteUrl: string; username: string; userId: string; password: string }) =>
    ipcRenderer.invoke('vault:saveCredential', input),
  listCredentials: (profileId: string) => ipcRenderer.invoke('vault:listCredentials', profileId),
  getTelemetry: () => ipcRenderer.invoke('system:telemetry'),
});
