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

function boundedNumber(value: unknown, fallback: number, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(minimum, Math.min(maximum, value));
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function stringList(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  const valid = value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(item))
    .slice(0, 24);
  return valid.length ? [...new Set(valid)] : [...fallback];
}

function normalizeSettings(value: Partial<AppSettings> | undefined): AppSettings {
  const incoming = value ?? {};
  const rawBuilder = incoming.builder && typeof incoming.builder === 'object' ? incoming.builder : {};
  const builder = rawBuilder as Partial<BuilderSettings>;
  return {
    host: typeof incoming.host === 'string' ? incoming.host.trim().slice(0, 253) : DEFAULT_SETTINGS.host,
    port: Math.round(boundedNumber(incoming.port, DEFAULT_SETTINGS.port, 1, 65535)),
    version: typeof incoming.version === 'string' && incoming.version.trim() ? incoming.version.trim().slice(0, 32) : DEFAULT_SETTINGS.version,
    username: typeof incoming.username === 'string' ? incoming.username.trim().slice(0, 64) : DEFAULT_SETTINGS.username,
    authMode: incoming.authMode === 'microsoft' ? 'microsoft' : 'offline',
    autoServerLogin: booleanValue(incoming.autoServerLogin, DEFAULT_SETTINGS.autoServerLogin),
    builder: {
      enabled: booleanValue(builder.enabled, DEFAULT_BUILDER.enabled),
      dryRun: true,
      mode: builder.mode === 'pave' ? 'pave' : 'dig',
      width: Math.round(boundedNumber(builder.width, DEFAULT_BUILDER.width, 1, 7)),
      height: Math.round(boundedNumber(builder.height, DEFAULT_BUILDER.height, 2, 5)),
      floorMode: builder.floorMode === 'place-missing' ? 'place-missing' : 'replace',
      railings: booleanValue(builder.railings, DEFAULT_BUILDER.railings),
      mineAboveRailings: booleanValue(builder.mineAboveRailings, DEFAULT_BUILDER.mineAboveRailings),
      useThmSpeed: booleanValue(builder.useThmSpeed, DEFAULT_BUILDER.useThmSpeed),
      highwaySpeed: boundedNumber(builder.highwaySpeed, DEFAULT_BUILDER.highwaySpeed, 0.1, 10),
      blocksPerTick: boundedNumber(builder.blocksPerTick, DEFAULT_BUILDER.blocksPerTick, 1, 30),
      placeRange: boundedNumber(builder.placeRange, DEFAULT_BUILDER.placeRange, 1, 6),
      packetPlacement: false,
      diggingMaterials: stringList(builder.diggingMaterials, DEFAULT_BUILDER.diggingMaterials),
      pavingMaterials: stringList(builder.pavingMaterials, DEFAULT_BUILDER.pavingMaterials),
      foodRestock: booleanValue(builder.foodRestock, DEFAULT_BUILDER.foodRestock),
      foodItems: stringList(builder.foodItems, DEFAULT_BUILDER.foodItems),
      kitbotRestock: booleanValue(builder.kitbotRestock, DEFAULT_BUILDER.kitbotRestock),
      enderChestRestockAmount: Math.round(boundedNumber(builder.enderChestRestockAmount, DEFAULT_BUILDER.enderChestRestockAmount, 0, 64)),
      pickaxeRestockAmount: Math.round(boundedNumber(builder.pickaxeRestockAmount, DEFAULT_BUILDER.pickaxeRestockAmount, 0, 64)),
      restockSourceOrder: builder.restockSourceOrder === 'ender-chest-first' ? 'ender-chest-first' : 'kitbot-first',
    },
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
