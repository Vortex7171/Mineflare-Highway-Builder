import type { AppSettings, PreviewCell, PreviewReport } from '../../shared/types';

type Vec3 = { x: number; y: number; z: number };
type Item = { name: string; count: number; type?: number; slot?: number; metadata?: number; stackSize?: number; enchants?: Array<{ name: string; lvl?: number }>; nbt?: unknown };
type Block = { name: string; boundingBox?: string; position: Vec3; diggable?: boolean; hardness?: number };

type Bot = {
  on(event: string, listener: (...args: any[]) => void): void;
  entity?: { position?: Vec3; yaw?: number; health?: number; food?: number };
  players?: Record<string, { entity?: { position?: Vec3 } }>;
  inventory?: { items(): Item[]; slots?: Array<Item | null> };
  blockAt(pos: Vec3): Block | null;
  dig(block: Block): Promise<void>;
  canDigBlock?(block: Block): boolean;
  equip(item: Item, destination: string): Promise<void>;
  placeBlock(reference: Block, face: Vec3): Promise<void>;
  consume?(): Promise<void>;
  chat(message: string): void;
  removeListener?(event: string, listener: (...args: any[]) => void): void;
  waitForTicks?(ticks: number): Promise<void>;
  openContainer?(block: Block): Promise<any>;
  heldItem?: Item | null;
};

export interface BuilderProgress {
  running: boolean;
  phase: 'idle' | 'scanning' | 'digging' | 'paving' | 'restocking' | 'paused' | 'finished' | 'error';
  completed: number;
  total: number;
  broken: number;
  placed: number;
  message: string;
}

type Reporter = (progress: BuilderProgress) => void;
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const AIR = new Set(['air', 'cave_air', 'void_air']);
const PICKAXES = ['netherite_pickaxe', 'diamond_pickaxe', 'iron_pickaxe', 'stone_pickaxe', 'golden_pickaxe', 'wooden_pickaxe'];
const FACES: Vec3[] = [
  { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 },
];

function shortName(name: string): string { return name.split(':').at(-1) ?? name; }
function normalized(name: string): string { return name.includes(':') ? name : `minecraft:${name}`; }
function isAir(block: Block | null): boolean { return !block || AIR.has(shortName(block.name)); }
function isUnsafe(block: Block): boolean {
  const name = shortName(block.name);
  return ['bedrock', 'barrier', 'end_portal', 'end_portal_frame', 'nether_portal'].includes(name)
    || name.includes('water') || name.includes('lava') || block.diggable === false;
}

export class HighwayEngine {
  private bot: Bot | null = null;
  private currentSettings: AppSettings | null = null;
  private running = false;
  private progress: BuilderProgress = {
    running: false, phase: 'idle', completed: 0, total: 0, broken: 0, placed: 0, message: 'Builder stopped.',
  };

  constructor(private readonly report: Reporter) {}

  getProgress(): BuilderProgress { return { ...this.progress }; }

  async start(bot: Bot, settings: AppSettings, preview: PreviewReport): Promise<BuilderProgress> {
    if (this.running) throw new Error('The highway builder is already running.');
    if (settings.builder.dryRun) throw new Error('Turn off dry-run explicitly before starting real block changes.');
    if (!bot.entity?.position) throw new Error('Wait for the bot to spawn before starting the builder.');
    if (!bot.inventory) throw new Error('The bot inventory is not available yet.');
    this.bot = bot;
    this.currentSettings = settings;
    this.running = true;
    const work = preview.cells.filter(cell => ['dig', 'place', 'replace'].includes(cell.action));
    this.set({ running: true, phase: 'scanning', completed: 0, total: work.length, broken: 0, placed: 0, message: 'Validating the scanned section.' });
    try {
      if (preview.counts.unknown > 0) throw new Error('The scan contains unloaded or unknown blocks. Move to a fully loaded section and scan again.');
      if (preview.counts.blocked > 0) throw new Error('The scan contains fluid or protected blocks. Clear the obstruction and scan again.');
      if (work.length === 0) {
        this.set({ running: false, phase: 'finished', message: 'This section already matches the selected profile.' });
        return this.getProgress();
      }
      for (const cell of work) {
        this.assertRunning();
        await this.checkPosition(preview.playerPosition);
        await this.manageFood(settings);
        if (settings.builder.mode === 'dig') {
          this.set({ phase: 'digging', message: `Clearing ${cell.x} ${cell.y} ${cell.z}` });
          await this.digCell(cell);
        } else {
          this.set({ phase: 'paving', message: `Paving ${cell.x} ${cell.y} ${cell.z}` });
          await this.paveCell(cell, settings);
        }
        this.progress.completed += 1;
        this.report(this.getProgress());
        await sleep(180);
      }
      this.set({ running: false, phase: 'finished', message: 'Section complete. The bot has not moved; reposition it and scan the next section.' });
      return this.getProgress();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Builder stopped unexpectedly.';
      this.set({ running: false, phase: 'paused', message });
      throw error;
    } finally {
      this.running = false;
      this.bot = null;
      this.currentSettings = null;
    }
  }

  stop(reason = 'Stopped by user.'): BuilderProgress {
    this.running = false;
    this.set({ running: false, phase: 'paused', message: reason });
    return this.getProgress();
  }

  private set(patch: Partial<BuilderProgress>): void {
    this.progress = { ...this.progress, ...patch };
    this.report(this.getProgress());
  }

  private assertRunning(): void {
    if (!this.running || !this.bot) throw new Error('Builder stopped.');
    if (!this.bot.entity?.position) throw new Error('Bot lost its player entity; builder paused.');
    if (typeof this.bot.entity.health === 'number' && this.bot.entity.health <= 0) throw new Error('Bot died; builder paused.');
  }

  private async checkPosition(start: Vec3): Promise<void> {
    this.assertRunning();
    const current = this.bot!.entity!.position!;
    if (Math.hypot(current.x - start.x, current.y - start.y, current.z - start.z) > 1.25) {
      throw new Error('Player moved during the build. Builder paused to avoid working on the wrong coordinates.');
    }
  }

  private async manageFood(settings: AppSettings): Promise<void> {
    const bot = this.bot!;
    if (!settings.builder.foodRestock || settings.builder.foodManagement !== 'auto-eat') return;
    if (typeof bot.entity?.food !== 'number' || bot.entity.food > 14 || !bot.consume) return;
    const configured = settings.builder.foodItems.map(shortName);
    const allowedFood = settings.builder.kitbotFoodRestock
      ? [...new Set([...configured, 'enchanted_golden_apple'])]
      : configured.filter(name => !name.includes('golden_apple'));
    let food = bot.inventory!.items().find(item => allowedFood.includes(shortName(item.name)));
    if (!food && settings.builder.searchShulkers) {
      await this.collectFromShulkers(allowedFood);
      food = bot.inventory!.items().find(item => allowedFood.includes(shortName(item.name)));
    }
    if (!food && settings.builder.kitbotRestock && settings.builder.kitbotFoodRestock) {
      await this.requestKitbotKit('Gapples', 1);
      await this.collectFromShulkers(['enchanted_golden_apple']);
      food = bot.inventory!.items().find(item => allowedFood.includes(shortName(item.name)));
    }
    if (!food) throw new Error('Hunger is low and no configured ordinary food is available. Restock before continuing.');
    await bot.equip(food, 'hand');
    await bot.consume();
  }


  private countItems(names: string[]): number {
    return this.bot!.inventory!.items().filter(item => names.includes(shortName(item.name)))
      .reduce((sum, item) => sum + item.count, 0);
  }

  private countShulkers(): number {
    return this.bot!.inventory!.items().filter(item => shortName(item.name).endsWith('shulker_box'))
      .reduce((sum, item) => sum + item.count, 0);
  }

  private findPlacementSpot(): { target: Vec3; support: Block } {
    const bot = this.bot!;
    const position = bot.entity!.position!;
    const x = Math.floor(position.x), y = Math.floor(position.y), z = Math.floor(position.z);
    const candidates: Vec3[] = [
      { x: x + 1, y, z }, { x: x - 1, y, z },
      { x, y, z: z + 1 }, { x, y, z: z - 1 },
    ];
    for (const target of candidates) {
      const support = bot.blockAt({ x: target.x, y: target.y - 1, z: target.z });
      const at = bot.blockAt(target);
      const above = bot.blockAt({ x: target.x, y: target.y + 1, z: target.z });
      if (support && !isAir(support) && support.boundingBox !== 'empty' && at && isAir(at) && above && isAir(above)) {
        return { target, support };
      }
    }
    throw new Error('No safe supported space beside the bot is available for a temporary restock block.');
  }


  private freeInventorySlots(): number {
    return this.bot!.inventory!.slots?.slice(9, 45).filter(slot => !slot).length ?? 0;
  }

  private canWithdrawWithoutLosingShulker(item: Item): boolean {
    const inventory = this.bot!.inventory!.items();
    const stackSize = item.stackSize ?? (PICKAXES.some(name => shortName(item.name).includes(name)) ? 1 : 64);
    const matching = inventory.find(existing =>
      shortName(existing.name) === shortName(item.name) &&
      (existing.metadata ?? 0) === (item.metadata ?? 0) &&
      existing.count < stackSize);
    const mergeRoom = matching ? stackSize - matching.count : 0;
    if (item.count <= mergeRoom) return true;
    const minimum = Math.max(1, this.currentSettings?.builder.minimumEmptySlots ?? 0);
    return this.freeInventorySlots() > minimum + 1;
  }

  private async collectFromShulkers(wantedNames: string[]): Promise<number> {
    const bot = this.bot!;
    const before = this.countItems(wantedNames);
    if (!this.currentSettings?.builder.searchShulkers || !bot.openContainer) return 0;
    const boxes = bot.inventory!.items().filter(item => shortName(item.name).endsWith('shulker_box')).slice();
    for (const box of boxes) {
      this.assertRunning();
      const spot = this.findPlacementSpot();
      const boxesBeforePlacement = this.countShulkers();
      const oldHeld = bot.heldItem ?? null;
      await bot.equip(box, 'hand');
      await bot.placeBlock(spot.support, { x: 0, y: 1, z: 0 });
      await sleep(250);
      const placed = bot.blockAt(spot.target);
      if (!placed || !shortName(placed.name).endsWith('shulker_box')) {
        throw new Error('Shulker placement was not confirmed; restock paused.');
      }
      let container: any = null;
      let transferError: unknown = null;
      try {
        container = await bot.openContainer(placed);
        const contents: Item[] = container.items();
        for (const item of contents) {
          if (!wantedNames.includes(shortName(item.name)) || item.type === undefined || item.count <= 0) continue;
          if (!this.canWithdrawWithoutLosingShulker(item)) continue;
          await container.withdraw(item.type, item.metadata ?? null, item.count);
        }
      } catch (error) {
        transferError = error;
      } finally {
        if (container) {
          try { await container.close(); }
          catch (error) { transferError ??= error; }
        }
      }
      await sleep(150);
      const shulkerBlock = bot.blockAt(spot.target);
      if (!shulkerBlock || isAir(shulkerBlock)) throw new Error('The temporary shulker disappeared before recovery.');
      await bot.dig(shulkerBlock);
      const pickupTimeout = Math.max(5, Math.min(120, this.currentSettings?.builder.shulkerPickupTimeoutSeconds ?? 30));
      const deadline = Date.now() + pickupTimeout * 1_000;
      while (Date.now() < deadline && this.countShulkers() < boxesBeforePlacement) await sleep(150);
      if (this.countShulkers() < boxesBeforePlacement) {
        throw new Error('The opened shulker box was not recovered. Check the ground before continuing.');
      }
      if (oldHeld) await bot.equip(oldHeld, 'hand').catch(() => undefined);
      if (transferError) throw new Error('Shulker was recovered, but reading its contents failed: ' + String(transferError));
    }
    return Math.max(0, this.countItems(wantedNames) - before);
  }


  private async collectFromEnderChestBank(wantedNames: string[]): Promise<number> {
    const bot = this.bot!;
    if (!this.currentSettings?.builder.searchEnderChest || !bot.openContainer) return 0;
    const before = this.countItems(wantedNames);
    const p = bot.entity!.position!;
    const origin = { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
    for (let dx = -4; dx <= 4; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        for (let dz = -4; dz <= 4; dz++) {
          this.assertRunning();
          const block = bot.blockAt({ x: origin.x + dx, y: origin.y + dy, z: origin.z + dz });
          if (!block || shortName(block.name) !== 'ender_chest') continue;
          const container = await bot.openContainer(block);
          try {
            const contents: Item[] = container.items();
            for (const item of contents) {
              if (!wantedNames.includes(shortName(item.name)) || item.type === undefined || item.count <= 0) continue;
              await container.withdraw(item.type, item.metadata ?? null, item.count);
            }
          } finally {
            await container.close();
          }
          return Math.max(0, this.countItems(wantedNames) - before);
        }
      }
    }
    return 0;
  }

  private hasSilkTouch(item: Item): boolean {
    if (item.enchants?.some(enchant => shortName(enchant.name) === 'silk_touch' && (enchant.lvl ?? 1) > 0)) return true;
    return JSON.stringify(item.nbt ?? '').toLowerCase().includes('silk_touch');
  }

  private async getPickaxe(requireNoSilkTouch = false): Promise<Item> {
    const bot = this.bot!;
    const find = () => bot.inventory!.items().find(item =>
      PICKAXES.some(name => shortName(item.name).includes(name)) && (!requireNoSilkTouch || !this.hasSilkTouch(item)));
    let pickaxe = find();
    if (!pickaxe && this.currentSettings?.builder.searchShulkers) {
      await this.collectFromShulkers(PICKAXES);
      pickaxe = find();
    }
    if (!pickaxe && this.currentSettings?.builder.kitbotRestock && this.currentSettings.builder.kitbotPickaxeRestock) {
      await this.requestKitbotKit('Pickaxe', this.currentSettings.builder.pickaxeRestockAmount);
      await this.collectFromShulkers(PICKAXES);
      pickaxe = find();
    }
    if (!pickaxe) throw new Error(requireNoSilkTouch
      ? 'A non-Silk-Touch pickaxe is required to turn ender chests into obsidian.'
      : 'No pickaxe found after checking carried shulkers and enabled KitBot restocking.');
    return pickaxe;
  }

  private async requestKitbotKit(kit: 'Echest' | 'Pickaxe' | 'Gapples', requestedAmount: number): Promise<void> {
    const bot = this.bot!;
    const amount = Math.max(1, Math.min(10, Math.floor(requestedAmount || 1)));
    const minimumEmpty = Math.max(0, Math.floor(this.currentSettings?.builder.minimumEmptySlots ?? 0));
    if (this.freeInventorySlots() < amount + minimumEmpty) {
      throw new Error('Free up at least ' + (amount + minimumEmpty) + ' main-inventory slots before ordering ' + amount + ' KitBot shulkers.');
    }
    if (this.currentSettings?.builder.kitbotPauseRestockNearby) {
      const nearby = bot.players?.KitBot1?.entity?.position;
      const player = bot.entity!.position!;
      if (nearby && Math.hypot(nearby.x - player.x, nearby.y - player.y, nearby.z - player.z) < 30) {
        throw new Error('KitBot1 is already nearby. Restock paused to avoid sending a duplicate order.');
      }
    }
    const boxesBefore = this.countShulkers();
    let failure = '';
    let acceptedAt = 0;
    let acceptRetries = 0;
    this.set({ phase: 'restocking', message: 'Ordering ' + kit + ' kits from KitBot1.' });
    const onMessage = (raw: unknown) => {
      const message = String(raw ?? '').replace(/§[0-9a-fk-or]/gi, '');
      const lower = message.toLowerCase();
      if (!acceptedAt && lower.includes('kitbot1 wants to teleport to you')) {
        acceptedAt = Date.now();
        try { bot.chat('/tpy KitBot1'); acceptRetries = 1; } catch { failure = 'Could not accept KitBot1 teleport request.'; }
      }
      if (lower.includes('insufficient tokens') || lower.includes('insufficient stock') ||
          lower.includes('unable to fulfill order') || (lower.includes('kit "') && lower.includes('not found')) ||
          lower.includes('not whitelisted') || lower.includes('order cancelled') ||
          lower.includes('voucher credits') || lower.includes('cooldown') ||
          lower.includes('error occurred') || lower.includes('teleport in time') ||
          lower.includes('teleport failed') || lower.includes('timed out')) failure = message;
    };
    bot.on('messagestr', onMessage);
    try {
      bot.chat('/msg KitBot1 $kit ' + kit + ' ' + amount);
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline) {
        this.assertRunning();
        if (failure) throw new Error('KitBot restock failed: ' + failure);
        if (acceptedAt && acceptRetries < 3 && Date.now() - acceptedAt >= acceptRetries * 3_000) {
          try { bot.chat('/tpy KitBot1'); acceptRetries += 1; }
          catch { failure = 'Could not retry the KitBot teleport acceptance.'; }
        }
        if (this.countShulkers() >= boxesBefore + amount) {
          if (this.currentSettings?.builder.kitbotCollectDelay) await sleep(2_000);
          if (this.countShulkers() < boxesBefore + amount) throw new Error('KitBot did not deliver all ordered shulker boxes.');
          this.set({ phase: 'restocking', message: 'KitBot delivery collected. Searching delivered shulker contents.' });
          return;
        }
        await sleep(500);
      }
      throw new Error('KitBot did not deliver all ' + amount + ' shulkers within two minutes. Check the delivery area before retrying.');
    } finally {
      bot.removeListener?.('messagestr', onMessage);
    }
  }

  private async ensureEnderChests(requiredExtra = 1): Promise<void> {
    const settings = this.currentSettings!.builder;
    const reserve = Math.max(0, Math.floor(settings.saveEnderChests || 0));
    let count = this.countItems(['ender_chest']);
    if (count >= reserve + requiredExtra) return;
    if (settings.searchShulkers) {
      await this.collectFromShulkers(['ender_chest']);
      count = this.countItems(['ender_chest']);
    }
    if (count < reserve + requiredExtra && settings.searchEnderChest && settings.restockSourceOrder === 'ender-chest-first') {
      await this.collectFromEnderChestBank(['ender_chest']);
      count = this.countItems(['ender_chest']);
    }
    if (count < reserve + requiredExtra && settings.kitbotRestock && settings.kitbotEChestRestock) {
      await this.requestKitbotKit('Echest', settings.enderChestRestockAmount);
      await this.collectFromShulkers(['ender_chest']);
      count = this.countItems(['ender_chest']);
    }
    if (count < reserve + requiredExtra) {
      throw new Error('Not enough loose ender chests after checking shulkers and KitBot. The configured reserve of ' + reserve + ' is protected.');
    }
  }

  private async mineEnderChestsForObsidian(requiredObsidian: number): Promise<void> {
    const settings = this.currentSettings!.builder;
    if (!settings.mineEnderChests) throw new Error('Obsidian is missing and ender-chest mining is disabled.');
    const bot = this.bot!;
    let obsidian = this.countItems(['obsidian']);
    while (obsidian < requiredObsidian) {
      await this.ensureEnderChests(1);
      const chests = bot.inventory!.items().filter(item => shortName(item.name) === 'ender_chest');
      const chestCount = chests.reduce((sum, item) => sum + item.count, 0);
      const reserve = Math.max(0, Math.floor(settings.saveEnderChests || 0));
      if (chestCount <= reserve) throw new Error('Ender-chest reserve reached; refusing to consume saved chests.');
      const obsidianStack = bot.inventory!.items().find(item => shortName(item.name) === 'obsidian' && item.count < (item.stackSize ?? 64));
      const minimumEmpty = Math.max(0, Math.floor(settings.minimumEmptySlots || 0));
      if (!obsidianStack && this.freeInventorySlots() <= minimumEmpty) {
        throw new Error('Not enough free inventory space to collect the eight obsidian while preserving the configured empty-slot reserve.');
      }
      const pickaxe = await this.getPickaxe(true);
      const spot = this.findPlacementSpot();
      const oldHeld = bot.heldItem ?? null;
      await bot.equip(chests[0], 'hand');
      await bot.placeBlock(spot.support, { x: 0, y: 1, z: 0 });
      await sleep(250);
      const placed = bot.blockAt(spot.target);
      if (!placed || shortName(placed.name) !== 'ender_chest') throw new Error('Ender-chest placement was not confirmed.');
      await bot.equip(pickaxe, 'hand');
      const before = this.countItems(['obsidian']);
      await bot.dig(placed);
      const deadline = Date.now() + 8_000;
      while (Date.now() < deadline && this.countItems(['obsidian']) < before + 8) await sleep(150);
      const after = this.countItems(['obsidian']);
      if (after < before + 8) throw new Error('Ender chest did not yield eight confirmed obsidian. Mining stopped; it will not repeat automatically.');
      obsidian = after;
      if (oldHeld) await bot.equip(oldHeld, 'hand').catch(() => undefined);
    }
  }

  private async ensurePavingMaterial(wanted: string): Promise<Item> {
    const bot = this.bot!;
    let material = bot.inventory!.items().find(item => normalized(item.name) === wanted && item.count > 0);
    if (material) return material;
    await this.collectFromShulkers([shortName(wanted)]);
    material = bot.inventory!.items().find(item => normalized(item.name) === wanted && item.count > 0);
    if (!material && shortName(wanted) === 'obsidian') {
      await this.mineEnderChestsForObsidian(8);
      material = bot.inventory!.items().find(item => normalized(item.name) === wanted && item.count > 0);
    }
    if (!material) throw new Error('Out of ' + shortName(wanted) + ' after checking shulkers and enabled ender-chest conversion.');
    return material;
  }

  private async digCell(cell: PreviewCell): Promise<void> {
    const bot = this.bot!;
    const block = bot.blockAt({ x: cell.x, y: cell.y, z: cell.z });
    if (!block) throw new Error('A target block became unavailable; builder paused.');
    if (isAir(block)) return;
    if (isUnsafe(block)) throw new Error(`Refusing to dig protected or unsafe block ${block.name}.`);
    const pickaxe = await this.getPickaxe();
    if (bot.canDigBlock && !bot.canDigBlock(block)) throw new Error(`The bot cannot safely dig ${block.name}.`);
    await bot.equip(pickaxe, 'hand');
    await bot.dig(block);
    await sleep(120);
    const after = bot.blockAt({ x: cell.x, y: cell.y, z: cell.z });
    if (after && !isAir(after)) throw new Error(`Server did not confirm that ${cell.x} ${cell.y} ${cell.z} was cleared.`);
    this.progress.broken += 1;
  }

  private async paveCell(cell: PreviewCell, settings: AppSettings): Promise<void> {
    const bot = this.bot!;
    const target = { x: cell.x, y: cell.y, z: cell.z };
    let current = bot.blockAt(target);
    if (!current) throw new Error('A paving target became unavailable; builder paused.');
    if (!isAir(current) && cell.action === 'replace') {
      if (isUnsafe(current)) throw new Error(`Refusing to replace protected or unsafe block ${current.name}.`);
      const pickaxe = await this.getPickaxe();
      await bot.equip(pickaxe, 'hand');
      await bot.dig(current);
      await sleep(120);
      current = bot.blockAt(target);
    }
    if (!isAir(current)) return;
    const wanted = normalized(cell.plannedBlock ?? settings.builder.pavingMaterials.find(Boolean) ?? 'netherrack');
    const material = await this.ensurePavingMaterial(wanted);
    let reference: Block | null = null;
    let face: Vec3 | null = null;
    for (const offset of FACES) {
      const neighbour = bot.blockAt({ x: target.x - offset.x, y: target.y - offset.y, z: target.z - offset.z });
      if (neighbour && !isAir(neighbour) && neighbour.boundingBox !== 'empty') {
        reference = neighbour;
        face = offset;
        break;
      }
    }
    if (!reference || !face) throw new Error('No solid neighbouring block can support this placement. Builder paused.');
    await bot.equip(material, 'hand');
    await bot.placeBlock(reference, face);
    await sleep(120);
    const placed = bot.blockAt(target);
    if (!placed || normalized(placed.name) !== wanted) throw new Error(`Server did not confirm placement of ${shortName(wanted)} at ${cell.x} ${cell.y} ${cell.z}.`);
    this.progress.placed += 1;
  }
}
