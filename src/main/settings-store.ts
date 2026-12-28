import { app } from 'electron';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppSettings, BuilderSettings, PublicSettings } from '../shared/types';
import { hasStoredServerPassword, isSecureVaultAvailable } from './vault';

const DEFAULT_BUILDER: BuilderSettings = {
  enabled: false,
  dryRun: true,
  mode: 'dig',
  width: 5,
  height: 4,
  floorMode: 'replace',
  railings: true,
  mineAboveRailings: true,
  useThmSpeed: true,
  highwaySpeed: 6,
  blocksPerTick: 9,
  placeRange: 5.4,
  packetPlacement: false,
  diggingMaterials: ['minecraft:netherrack', 'minecraft:basalt', 'minecraft:blackstone', 'minecraft:soul_soil'],
  pavingMaterials: ['minecraft:netherrack', 'minecraft:basalt', 'minecraft:blackstone', 'minecraft:soul_soil'],
  foodRestock: true,
  foodItems: ['minecraft:enchanted_golden_apple'],
  kitbotRestock: true,
  enderChestRestockAmount: 1,
  pickaxeRestockAmount: 3,
  restockSourceOrder: 'kitbot-first',
};

export const DEFAULT_SETTINGS: AppSettings = {
  host: '',
  port: 25565,
  version: '26.3',
  username: 'VortexsPaver',
  authMode: 'offline',
  autoServerLogin: true,
  builder: DEFAULT_BUILDER,
};

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json');
}

function ensureUserData(): void {
  mkdirSync(app.getPath('userData'), { recursive: true, mode: 0o700 });
}

function normalizeSettings(value: Partial<AppSettings> | undefined): AppSettings {
  const incoming = value ?? {};
  const builder = incoming.builder ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...incoming,
    host: typeof incoming.host === 'string' ? incoming.host.trim() : DEFAULT_SETTINGS.host,
    port: Number.isInteger(incoming.port) && incoming.port! > 0 && incoming.port! <= 65535 ? incoming.port! : DEFAULT_SETTINGS.port,
    version: typeof incoming.version === 'string' && incoming.version.trim() ? incoming.version.trim() : DEFAULT_SETTINGS.version,
    username: typeof incoming.username === 'string' ? incoming.username.trim() : DEFAULT_SETTINGS.username,
    authMode: incoming.authMode === 'microsoft' ? 'microsoft' : 'offline',
    autoServerLogin: incoming.autoServerLogin !== false,
    builder: { ...DEFAULT_BUILDER, ...builder },
  };
}

export function loadSettings(): AppSettings {
  ensureUserData();
  try {
    const parsed = JSON.parse(readFileSync(settingsPath(), 'utf8')) as Partial<AppSettings>;
    return normalizeSettings(parsed);
  } catch {
    return normalizeSettings(undefined);
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  ensureUserData();
  const normalized = normalizeSettings(settings);
  const path = settingsPath();
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, JSON.stringify(normalized, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 });
  renameSync(temporary, path);
  return normalized;
}

export function publicSettings(): PublicSettings {
  return {
    ...loadSettings(),
    hasSavedServerPassword: hasStoredServerPassword(),
    secureVaultAvailable: isSecureVaultAvailable(),
  };
}
