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
  autoAlign: true,
  cornerSupportBlock: false,
  rotation: 'none',
  catchUpPacing: true,
  pauseOnLag: true,
  resumeTps: 15,
  checkBehind: true,
  mineLookahead: true,
  adaptiveMining: false,
  adaptivePlacements: false,
  instamineBypass: true,
  doubleMine: false,
  fastBreak: false,
  speedmine: false,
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
  foodManagement: 'auto-eat',
  saveFood: 16,
  keepTrashBlockStacks: 1,
  ejectUselessShulkers: true,
  searchShulkers: true,
  searchEnderChest: false,
  mineEnderChests: true,
  saveEnderChests: 4,
  manageHotbar: true,
  minimumEmptySlots: 1,
  protectedItems: ['minecraft:ender_chest', 'minecraft:obsidian', 'minecraft:netherite_pickaxe', 'minecraft:enchanted_golden_apple'],
  shulkerPickupRecovery: true,
  shulkerPickupTimeoutSeconds: 30,
  foodItems: ['minecraft:enchanted_golden_apple'],
  kitbotRestock: true,
  kitbotEChestRestock: true,
  kitbotPickaxeRestock: true,
  kitbotFoodRestock: false,
  kitbotCollectDelay: true,
  kitbotPauseRestockNearby: true,
  kitbotUpdateIntervalMinutes: 60,
  autoUpdates: false,
  updateOnFinish: false,
  enderChestRestockAmount: 1,
  pickaxeRestockAmount: 3,
  restockSourceOrder: 'kitbot-first',
  reconnectOnDisconnect: true,
  resumeAfterReconnect: true,
  disconnectOnFinish: false,
  statisticsEnabled: true,
  statisticsIntervalMinutes: 60,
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
      autoAlign: booleanValue(builder.autoAlign, DEFAULT_BUILDER.autoAlign),
      cornerSupportBlock: booleanValue(builder.cornerSupportBlock, DEFAULT_BUILDER.cornerSupportBlock),
      rotation: builder.rotation === 'mine' || builder.rotation === 'place' || builder.rotation === 'both' ? builder.rotation : 'none',
      catchUpPacing: booleanValue(builder.catchUpPacing, DEFAULT_BUILDER.catchUpPacing),
      pauseOnLag: booleanValue(builder.pauseOnLag, DEFAULT_BUILDER.pauseOnLag),
      resumeTps: boundedNumber(builder.resumeTps, DEFAULT_BUILDER.resumeTps, 10, 20),
      checkBehind: booleanValue(builder.checkBehind, DEFAULT_BUILDER.checkBehind),
      mineLookahead: booleanValue(builder.mineLookahead, DEFAULT_BUILDER.mineLookahead),
      adaptiveMining: booleanValue(builder.adaptiveMining, DEFAULT_BUILDER.adaptiveMining),
      adaptivePlacements: booleanValue(builder.adaptivePlacements, DEFAULT_BUILDER.adaptivePlacements),
      instamineBypass: booleanValue(builder.instamineBypass, DEFAULT_BUILDER.instamineBypass),
      doubleMine: booleanValue(builder.doubleMine, DEFAULT_BUILDER.doubleMine),
      fastBreak: booleanValue(builder.fastBreak, DEFAULT_BUILDER.fastBreak),
      speedmine: booleanValue(builder.speedmine, DEFAULT_BUILDER.speedmine),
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
      foodManagement: builder.foodManagement === 'auto-eat' ? 'auto-eat' : 'none',
      saveFood: Math.round(boundedNumber(builder.saveFood, DEFAULT_BUILDER.saveFood, 1, 32)),
      keepTrashBlockStacks: Math.round(boundedNumber(builder.keepTrashBlockStacks, DEFAULT_BUILDER.keepTrashBlockStacks, 1, 10)),
      ejectUselessShulkers: booleanValue(builder.ejectUselessShulkers, DEFAULT_BUILDER.ejectUselessShulkers),
      searchShulkers: booleanValue(builder.searchShulkers, DEFAULT_BUILDER.searchShulkers),
      searchEnderChest: booleanValue(builder.searchEnderChest, DEFAULT_BUILDER.searchEnderChest),
      mineEnderChests: booleanValue(builder.mineEnderChests, DEFAULT_BUILDER.mineEnderChests),
      saveEnderChests: Math.round(boundedNumber(builder.saveEnderChests, DEFAULT_BUILDER.saveEnderChests, 0, 64)),
      manageHotbar: booleanValue(builder.manageHotbar, DEFAULT_BUILDER.manageHotbar),
      minimumEmptySlots: Math.round(boundedNumber(builder.minimumEmptySlots, DEFAULT_BUILDER.minimumEmptySlots, 0, 9)),
      protectedItems: stringList(builder.protectedItems, DEFAULT_BUILDER.protectedItems),
      shulkerPickupRecovery: booleanValue(builder.shulkerPickupRecovery, DEFAULT_BUILDER.shulkerPickupRecovery),
      shulkerPickupTimeoutSeconds: boundedNumber(builder.shulkerPickupTimeoutSeconds, DEFAULT_BUILDER.shulkerPickupTimeoutSeconds, 5, 120),
      foodItems: stringList(builder.foodItems, DEFAULT_BUILDER.foodItems),
      kitbotRestock: booleanValue(builder.kitbotRestock, DEFAULT_BUILDER.kitbotRestock),
      kitbotEChestRestock: booleanValue(builder.kitbotEChestRestock, DEFAULT_BUILDER.kitbotEChestRestock),
      kitbotPickaxeRestock: booleanValue(builder.kitbotPickaxeRestock, DEFAULT_BUILDER.kitbotPickaxeRestock),
      kitbotFoodRestock: booleanValue(builder.kitbotFoodRestock, DEFAULT_BUILDER.kitbotFoodRestock),
      kitbotCollectDelay: booleanValue(builder.kitbotCollectDelay, DEFAULT_BUILDER.kitbotCollectDelay),
      kitbotPauseRestockNearby: booleanValue(builder.kitbotPauseRestockNearby, DEFAULT_BUILDER.kitbotPauseRestockNearby),
      kitbotUpdateIntervalMinutes: Math.round(boundedNumber(builder.kitbotUpdateIntervalMinutes, DEFAULT_BUILDER.kitbotUpdateIntervalMinutes, 30, 60)),
      autoUpdates: booleanValue(builder.autoUpdates, DEFAULT_BUILDER.autoUpdates),
      updateOnFinish: booleanValue(builder.updateOnFinish, DEFAULT_BUILDER.updateOnFinish),
      enderChestRestockAmount: Math.round(boundedNumber(builder.enderChestRestockAmount, DEFAULT_BUILDER.enderChestRestockAmount, 0, 64)),
      pickaxeRestockAmount: Math.round(boundedNumber(builder.pickaxeRestockAmount, DEFAULT_BUILDER.pickaxeRestockAmount, 0, 64)),
      restockSourceOrder: builder.restockSourceOrder === 'ender-chest-first' ? 'ender-chest-first' : 'kitbot-first',
      reconnectOnDisconnect: booleanValue(builder.reconnectOnDisconnect, DEFAULT_BUILDER.reconnectOnDisconnect),
      resumeAfterReconnect: booleanValue(builder.resumeAfterReconnect, DEFAULT_BUILDER.resumeAfterReconnect),
      disconnectOnFinish: booleanValue(builder.disconnectOnFinish, DEFAULT_BUILDER.disconnectOnFinish),
      statisticsEnabled: booleanValue(builder.statisticsEnabled, DEFAULT_BUILDER.statisticsEnabled),
      statisticsIntervalMinutes: Math.round(boundedNumber(builder.statisticsIntervalMinutes, DEFAULT_BUILDER.statisticsIntervalMinutes, 1, 1440)),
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
