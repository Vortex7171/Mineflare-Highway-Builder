import type { AppSettings, PreviewCell, PreviewReport } from '../../shared/types';

type Vec3 = { x: number; y: number; z: number };
type Item = { name: string; count: number; type?: number; slot?: number };
type Block = { name: string; boundingBox?: string; position: Vec3; diggable?: boolean; hardness?: number };

type Bot = {
  on(event: string, listener: (...args: any[]) => void): void;
  entity?: { position?: Vec3; yaw?: number; health?: number; food?: number };
  inventory?: { items(): Item[] };
  blockAt(pos: Vec3): Block | null;
  dig(block: Block): Promise<void>;
  canDigBlock?(block: Block): boolean;
  equip(item: Item, destination: string): Promise<void>;
  placeBlock(reference: Block, face: Vec3): Promise<void>;
  consume?(): Promise<void>;
  chat(message: string): void;
  removeListener?(event: string, listener: (...args: any[]) => void): void;
  waitForTicks?(ticks: number): Promise<void>;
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
    const food = bot.inventory!.items().find(item => configured.includes(shortName(item.name)) && !shortName(item.name).includes('golden_apple'));
    if (!food) throw new Error('Hunger is low and no configured ordinary food is available. Restock before continuing.');
    await bot.equip(food, 'hand');
    await bot.consume();
  }

  private async requestKitbotPickaxe(settings: AppSettings): Promise<void> {
    const bot = this.bot!;
    const before = bot.inventory!.items().filter(item => PICKAXES.some(name => shortName(item.name).includes(name)))
      .reduce((sum, item) => sum + item.count, 0);
    this.set({ phase: 'restocking', message: 'Requesting a pickaxe kit from KitBot1.' });
    const onMessage = (raw: unknown) => {
      const message = String(raw ?? '').replace(/§[0-9a-fk-or]/gi, '').toLowerCase();
      if (message.includes('kitbot1 wants to teleport to you')) {
        try { bot.chat('/tpy KitBot1'); } catch { /* delivery timeout below reports the failure */ }
      }
    };
    bot.on('messagestr', onMessage);
    try {
      const amount = Math.max(1, Math.min(10, Math.floor(settings.builder.pickaxeRestockAmount || 1)));
      bot.chat(`/msg KitBot1 $kit pickaxe ${amount}`);
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline) {
        this.assertRunning();
        await sleep(1_000);
        const after = bot.inventory!.items().filter(item => PICKAXES.some(name => shortName(item.name).includes(name)))
          .reduce((sum, item) => sum + item.count, 0);
        if (after > before) {
          this.set({ phase: 'digging', message: 'KitBot pickaxe delivery verified in inventory.' });
          return;
        }
      }
      throw new Error('KitBot pickaxe delivery was not verified within two minutes. Builder paused.');
    } finally {
      bot.removeListener?.('messagestr', onMessage);
    }
  }

  private async digCell(cell: PreviewCell): Promise<void> {
    const bot = this.bot!;
    const block = bot.blockAt({ x: cell.x, y: cell.y, z: cell.z });
    if (!block) throw new Error('A target block became unavailable; builder paused.');
    if (isAir(block)) return;
    if (isUnsafe(block)) throw new Error(`Refusing to dig protected or unsafe block ${block.name}.`);
    let pickaxe = bot.inventory!.items().find(item => PICKAXES.some(name => shortName(item.name).includes(name)));
    if (!pickaxe && this.currentSettings?.builder.kitbotRestock && this.currentSettings.builder.kitbotPickaxeRestock) {
      await this.requestKitbotPickaxe(this.currentSettings);
      pickaxe = bot.inventory!.items().find(item => PICKAXES.some(name => shortName(item.name).includes(name)));
    }
    if (!pickaxe) throw new Error('No pickaxe available. KitBot restock was disabled, unavailable, or did not deliver a pickaxe.');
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
      let pickaxe = bot.inventory!.items().find(item => PICKAXES.some(name => shortName(item.name).includes(name)));
      if (!pickaxe && settings.builder.kitbotRestock && settings.builder.kitbotPickaxeRestock) {
        await this.requestKitbotPickaxe(settings);
        pickaxe = bot.inventory!.items().find(item => PICKAXES.some(name => shortName(item.name).includes(name)));
      }
      if (!pickaxe) throw new Error('No pickaxe available to replace the floor.');
      await bot.equip(pickaxe, 'hand');
      await bot.dig(current);
      await sleep(120);
      current = bot.blockAt(target);
    }
    if (!isAir(current)) return;
    const wanted = normalized(cell.plannedBlock ?? settings.builder.pavingMaterials.find(Boolean) ?? 'netherrack');
    const material = bot.inventory!.items().find(item => normalized(item.name) === wanted && item.count > 0);
    if (!material) throw new Error(`Out of ${shortName(wanted)}. Restock paving blocks before continuing.`);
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
