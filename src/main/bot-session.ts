import { app } from 'electron';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import mineflayer from '@wp2508/mineflayer';
import type { AppSettings, BuilderProgress, DeviceCodeInfo, LogEntry, PreviewReport, RuntimeSnapshot } from '../shared/types';
import { createHighwayPreview } from './highway/preview';
import { HighwayEngine } from './highway/engine';

type BotLike = {
  on(event: string, listener: (...args: any[]) => void): BotLike;
  chat(message: string): void;
  quit(reason?: string): void;
  end(reason?: string): void;
  entity?: { position?: { x: number; y: number; z: number }; yaw?: number };
  blockAt?(position: { x: number; y: number; z: number }): { name: string; boundingBox?: string } | null;
};

export class BotSession extends EventEmitter {
  private readonly builder = new HighwayEngine((progress) => this.emit('builder-progress', progress));
  private bot: BotLike | null = null;
  private settings: AppSettings | null = null;
  private serverPassword = '';
  private loginAttempted = false;
  private lastPositionUpdateAt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private intentionalDisconnect = false;
  private static readonly MAX_RECONNECT_ATTEMPTS = 5;
  private snapshot: RuntimeSnapshot = {
    connection: 'disconnected', serverAuth: 'not-checked', username: '', host: '',
    position: null, lastError: null, updatedAt: Date.now(),
  };

  getSnapshot(): RuntimeSnapshot {
    return { ...this.snapshot, position: this.snapshot.position ? { ...this.snapshot.position } : null };
  }

  private update(patch: Partial<RuntimeSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch, updatedAt: Date.now() };
    this.emit('status', this.getSnapshot());
  }

  private log(level: LogEntry['level'], message: string): void {
    this.emit('log', { at: Date.now(), level, message } satisfies LogEntry);
  }

  async connect(settings: AppSettings, password: string): Promise<RuntimeSnapshot> {
    if (this.bot) throw new Error('A Minecraft connection is already active.');
    if (!settings.host.trim()) throw new Error('Enter a server address first.');
    if (!settings.username.trim()) throw new Error('Enter a Minecraft username or Microsoft email first.');
    if (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535) throw new Error('Server port must be between 1 and 65535.');

    this.cancelReconnect();
    this.intentionalDisconnect = false;
    this.settings = settings;
    if (password) this.serverPassword = password;
    this.loginAttempted = false;
    this.lastPositionUpdateAt = 0;
    this.update({ connection: 'connecting', serverAuth: 'not-checked', username: settings.username, host: settings.host, position: null, lastError: null });
    this.log('info', `Connecting to ${settings.host}:${settings.port} (${settings.version}).`);

    try {
      const options: Record<string, unknown> = {
        host: settings.host, port: settings.port, username: settings.username,
        version: settings.version, auth: settings.authMode === 'microsoft' ? 'microsoft' : 'offline',
        hideErrors: true,
      };
      if (settings.authMode === 'microsoft') {
        options.profilesFolder = this.microsoftProfileFolder();
        options.onMsaCode = (data: any) => {
          const info: DeviceCodeInfo = {
            userCode: String(data?.user_code ?? data?.userCode ?? ''),
            verificationUri: String(data?.verification_uri ?? data?.verificationUri ?? 'https://www.microsoft.com/link'),
            expiresInSeconds: Number.isFinite(data?.expires_in) ? Number(data.expires_in) : undefined,
          };
          this.emit('device-code', info);
          this.log('info', 'Microsoft sign-in code created. Complete it in your browser.');
        };
      }
      this.bot = mineflayer.createBot(options as any) as unknown as BotLike;
      this.attachEvents(this.bot);
      return this.getSnapshot();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to start the Minecraft client.';
      this.update({ connection: 'error', lastError: this.redact(message) });
      this.log('error', this.redact(message));
      this.bot = null;
      throw new Error(this.redact(message));
    }
  }

  private microsoftProfileFolder(): string {
    // Mineflayer's Microsoft token cache stays under Electron userData, never in the renderer or repository.
    const path = join(app.getPath('userData'), 'minecraft-auth');
    mkdirSync(path, { recursive: true, mode: 0o700 });
    return path;
  }

  previewSection(settingsOverride?: AppSettings): PreviewReport {
    const bot = this.bot;
    const settings = settingsOverride ?? this.settings;
    const position = bot?.entity?.position;
    if (!bot || !settings || !position || typeof bot.blockAt !== 'function') {
      throw new Error('Connect the bot and wait until the player spawns before scanning a highway section.');
    }
    const yaw = Number.isFinite(bot.entity?.yaw) ? Number(bot.entity?.yaw) : 0;
    return createHighwayPreview(
      settings,
      { x: position.x, y: position.y, z: position.z },
      yaw,
      (x, y, z) => bot.blockAt?.({ x, y, z }) ?? null,
      6,
    );
  }

  async startBuilder(settings?: AppSettings): Promise<BuilderProgress> {
    if (!this.bot || this.snapshot.connection !== 'connected') throw new Error('Connect the bot and wait for spawn before starting the builder.');
    if (settings) this.settings = settings;
    if (!this.settings) throw new Error('Builder settings are unavailable.');
    if (['prompt-detected', 'password-required', 'submitted'].includes(this.snapshot.serverAuth)) {
      throw new Error('Complete the server /login authentication before starting the builder.');
    }
    if (this.settings.builder.dryRun) throw new Error('Dry-run is enabled. Turn it off in the builder settings to allow block changes.');
    const preview = this.previewSection(this.settings);
    return this.builder.start(this.bot as any, this.settings, preview);
  }

  stopBuilder(): BuilderProgress {
    return this.builder.stop('Stopped by user.');
  }

  private attachEvents(bot: BotLike): void {
    bot.on('login', () => {
      this.update({ connection: 'connected', serverAuth: 'waiting-for-prompt' });
      this.log('info', 'Minecraft protocol login completed. Waiting for the server world/authentication prompt.');
    });
    bot.on('spawn', () => {
      const p = bot.entity?.position;
      this.reconnectAttempts = 0;
      this.update({ connection: 'connected', position: p ? { x: p.x, y: p.y, z: p.z } : null });
      this.log('info', 'Player entity spawned. Builder remains stopped until the highway engine is enabled.');
    });
    bot.on('move', () => {
      const now = Date.now();
      if (now - this.lastPositionUpdateAt < 250) return;
      this.lastPositionUpdateAt = now;
      const p = bot.entity?.position;
      if (p) this.update({ position: { x: p.x, y: p.y, z: p.z } });
    });
    bot.on('messagestr', (raw: string) => this.handleServerMessage(String(raw ?? '')));
    bot.on('kicked', (reason: unknown) => {
      this.builder.stop('Server kicked the bot.');
      const message = this.redact(this.safeReason(reason));
      this.update({ connection: 'error', lastError: `Server kicked the client: ${message}` });
      this.log('warn', `Server kicked the client: ${message}`);
    });
    bot.on('error', (error: unknown) => {
      this.builder.stop('Bot connection error.');
      const message = this.redact(this.safeReason(error));
      this.update({ connection: 'error', lastError: message });
      this.log('error', message);
    });
    bot.on('end', () => {
      this.builder.stop('Minecraft connection ended.');
      this.update({ connection: 'disconnected', position: null });
      this.log('warn', 'Minecraft connection ended.');
      this.bot = null;
      this.loginAttempted = false;
      if (!this.intentionalDisconnect && this.settings?.builder.reconnectOnDisconnect) {
        this.scheduleReconnect();
      } else {
        this.serverPassword = '';
      }
    });
  }

  private handleServerMessage(raw: string): void {
    const text = raw.replace(/§[0-9a-fk-or]/gi, '').replace(/\s+/g, ' ').trim();
    const lower = text.toLowerCase();
    const loginPrompt = lower.includes('/login') && (lower.includes('<password>') || lower.includes('password') || lower.includes('to continue'));
    if (loginPrompt && this.snapshot.serverAuth !== 'confirmed') {
      if (!this.settings?.autoServerLogin) {
        this.update({ serverAuth: 'prompt-detected' });
        this.log('info', 'Server requested /login. Automatic server login is switched off.');
        return;
      }
      if (!this.serverPassword) {
        this.update({ serverAuth: 'password-required' });
        this.log('warn', 'Server requested /login, but no server password is saved in this app.');
        return;
      }
      if (!this.loginAttempted && this.bot) {
        this.loginAttempted = true;
        try {
          this.bot.chat(`/login ${this.serverPassword}`);
          this.update({ serverAuth: 'submitted' });
          this.log('info', 'Sent the configured server login command after the server prompt. The password was not logged.');
        } catch {
          this.update({ serverAuth: 'password-required' });
          this.log('error', 'Could not send the server login command.');
        }
      }
      return;
    }
    if (/(successfully logged in|logged in successfully|you are now logged in|authentication successful|already logged in)/i.test(lower)) {
      this.update({ serverAuth: 'confirmed' });
      this.log('info', 'Server authentication appears to be confirmed.');
    }
  }

  private safeReason(value: unknown): string {
    if (typeof value === 'string') return value.slice(0, 220);
    if (value instanceof Error) return value.message.slice(0, 220);
    try { return JSON.stringify(value).slice(0, 220); } catch { return 'Unknown connection error.'; }
  }

  private redact(value: string): string {
    return this.serverPassword ? value.split(this.serverPassword).join('[redacted]') : value;
  }

  private cancelReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.intentionalDisconnect || !this.settings) return;
    if (this.reconnectAttempts >= BotSession.MAX_RECONNECT_ATTEMPTS) {
      this.serverPassword = '';
      this.update({ connection: 'error', lastError: 'Reconnect limit reached. Check the server and reconnect manually.' });
      this.log('error', 'Automatic reconnect stopped after five attempts.');
      return;
    }
    this.reconnectAttempts += 1;
    const delayMs = Math.min(30_000, 2_000 * (2 ** (this.reconnectAttempts - 1)));
    const attempt = this.reconnectAttempts;
    this.update({ connection: 'connecting', position: null, lastError: null });
    this.log('warn', `Connection lost. Reconnecting in ${Math.round(delayMs / 1000)}s (attempt ${attempt}/${BotSession.MAX_RECONNECT_ATTEMPTS}).`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      const settings = this.settings;
      if (!settings || this.intentionalDisconnect || this.bot) return;
      void this.connect(settings, this.serverPassword).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Reconnect failed.';
        this.log('warn', `Reconnect attempt ${attempt} failed: ${this.redact(message)}`);
        this.scheduleReconnect();
      });
    }, delayMs);
  }

  disconnect(): RuntimeSnapshot {
    this.intentionalDisconnect = true;
    this.cancelReconnect();
    const current = this.bot;
    this.bot = null;
    this.serverPassword = '';
    this.loginAttempted = false;
    this.reconnectAttempts = 0;
    if (current) {
      try { current.quit('Disconnected from Mineflare'); } catch {
        try { current.end('Disconnected from Mineflare'); } catch { /* already closed */ }
      }
    }
    this.update({ connection: 'disconnected', serverAuth: 'not-checked', position: null, lastError: null });
    this.log('info', 'Disconnected.');
    return this.getSnapshot();
  }
}
