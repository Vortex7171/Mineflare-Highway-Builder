import { contextBridge, ipcRenderer } from 'electron';
import type { AppSettings, DeviceCodeInfo, BuilderProgress, LogEntry, MineflareApi, PreviewReport, PublicSettings, RuntimeSnapshot } from '../shared/types';

const api: MineflareApi = {
  loadSettings: () => ipcRenderer.invoke('app:load-settings') as Promise<PublicSettings>,
  saveSettings: (settings: AppSettings, serverPassword?: string) =>
    ipcRenderer.invoke('app:save-settings', settings, serverPassword) as Promise<PublicSettings>,
  clearServerPassword: () => ipcRenderer.invoke('app:clear-server-password') as Promise<PublicSettings>,
  connect: () => ipcRenderer.invoke('bot:connect') as Promise<RuntimeSnapshot>,
  disconnect: () => ipcRenderer.invoke('bot:disconnect') as Promise<RuntimeSnapshot>,
  previewSection: (settings?: AppSettings) => ipcRenderer.invoke('builder:preview', settings) as Promise<PreviewReport>,
  startBuilder: (settings: AppSettings) => ipcRenderer.invoke('builder:start', settings) as Promise<BuilderProgress>,
  stopBuilder: () => ipcRenderer.invoke('builder:stop') as Promise<BuilderProgress>,
  onBuilderProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, value: BuilderProgress) => callback(value);
    ipcRenderer.on('builder:progress', listener);
    return () => ipcRenderer.removeListener('builder:progress', listener);
  },
  openExternal: (url: string) => ipcRenderer.invoke('shell:open-external', url) as Promise<void>,
  onStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, value: RuntimeSnapshot) => callback(value);
    ipcRenderer.on('bot:status', listener);
    return () => ipcRenderer.removeListener('bot:status', listener);
  },
  onLog: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, value: LogEntry) => callback(value);
    ipcRenderer.on('bot:log', listener);
    return () => ipcRenderer.removeListener('bot:log', listener);
  },
  onDeviceCode: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, value: DeviceCodeInfo) => callback(value);
    ipcRenderer.on('auth:device-code', listener);
    return () => ipcRenderer.removeListener('auth:device-code', listener);
  },
};

contextBridge.exposeInMainWorld('mineflare', api);
