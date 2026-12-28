import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { join } from 'node:path';
import { BotSession } from './bot-session';
import { loadSettings, publicSettings, saveSettings } from './settings-store';
import { clearServerPassword, readServerPassword, saveServerPassword } from './vault';
import type { AppSettings } from '../shared/types';

const botSession = new BotSession();
let mainWindow: BrowserWindow | null = null;

function sendToRenderer(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload);
  }
}

botSession.on('status', (snapshot) => sendToRenderer('bot:status', snapshot));
botSession.on('log', (entry) => sendToRenderer('bot:log', entry));
botSession.on('device-code', (info) => sendToRenderer('auth:device-code', info));\nbotSession.on('builder-progress', (progress) => sendToRenderer('builder:progress', progress));

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 680,
    backgroundColor: '#0b111b',
    title: 'Mineflare Highway Builder',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }

  mainWindow.on('closed', () => { mainWindow = null; });
}

ipcMain.handle('app:load-settings', () => publicSettings());

ipcMain.handle('app:save-settings', (_event, settings: AppSettings, serverPassword?: string) => {
  saveSettings(settings);
  if (typeof serverPassword === 'string' && serverPassword.length > 0) {
    saveServerPassword(serverPassword);
  }
  return publicSettings();
});

ipcMain.handle('app:clear-server-password', () => {
  clearServerPassword();
  return publicSettings();
});

ipcMain.handle('bot:connect', async () => {
  const settings = loadSettings();
  await botSession.connect(settings, readServerPassword());
  return botSession.getSnapshot();
});

ipcMain.handle('bot:disconnect', () => botSession.disconnect());
ipcMain.handle('builder:preview', (_event, settings?: AppSettings) => botSession.previewSection(settings));\nipcMain.handle('builder:start', (_event, settings?: AppSettings) => botSession.startBuilder(settings));\nipcMain.handle('builder:stop', () => botSession.stopBuilder());

ipcMain.handle('shell:open-external', async (_event, url: string) => {
  const parsed = new URL(url);
  const allowedHosts = new Set(['www.microsoft.com', 'microsoft.com', 'login.microsoftonline.com']);
  if (parsed.protocol !== 'https:' || !allowedHosts.has(parsed.hostname)) {
    throw new Error('Only Microsoft sign-in links can be opened from this window.');
  }
  await shell.openExternal(parsed.toString());
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  botSession.disconnect();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
