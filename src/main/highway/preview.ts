import type { AppSettings, PreviewAction, PreviewCell, PreviewReport } from '../../shared/types';

export interface WorldBlock {
  name: string;
  boundingBox?: string;
}

export type BlockSampler = (x: number, y: number, z: number) => WorldBlock | null | undefined;

const UNBREAKABLE_BLOCKS = new Set([
  'bedrock', 'barrier', 'end_portal', 'end_portal_frame', 'nether_portal',
]);

function isAir(block: WorldBlock): boolean {
  const name = block.name.split(':').at(-1) ?? block.name;
  return name === 'air' || name.endsWith('_air') || block.boundingBox === 'empty' && !name.includes('water') && !name.includes('lava');
}

function isFluid(block: WorldBlock): boolean {
  return block.name.includes('water') || block.name.includes('lava');
}

function isUnbreakable(block: WorldBlock): boolean {
  const name = block.name.split(':').at(-1) ?? block.name;
  return UNBREAKABLE_BLOCKS.has(name) || name.startsWith('end_portal') || name === 'bedrock' || name === 'barrier';
}

function normalizeName(name: string): string {
  return name.includes(':') ? name : `minecraft:${name}`;
}

function createCell(x: number, y: number, z: number, block: WorldBlock | null | undefined, action: PreviewAction, plannedBlock?: string): PreviewCell {
  return { x, y, z, currentBlock: block ? normalizeName(block.name) : 'unloaded / unavailable', action, ...(plannedBlock ? { plannedBlock } : {}) };
}

export function createHighwayPreview(
  settings: AppSettings,
  player: { x: number; y: number; z: number },
  yaw: number,
  sampleBlock: BlockSampler,
  requestedLength = 6,
): PreviewReport {
  const width = Math.max(1, Math.min(7, Math.floor(settings.builder.width || 5)));
  const height = Math.max(2, Math.min(5, Math.floor(settings.builder.height || 4)));
  const length = Math.max(1, Math.min(8, Math.floor(requestedLength)));
  const forwardX = -Math.sin(yaw);
  const forwardZ = Math.cos(yaw);
  const dominant = Math.abs(forwardX) >= Math.abs(forwardZ)
    ? { x: Math.sign(forwardX) || 1, z: 0 }
    : { x: 0, z: Math.sign(forwardZ) || 1 };
  const right = { x: -dominant.z, z: dominant.x };
  const baseX = Math.floor(player.x);
  const baseY = Math.floor(player.y);
  const baseZ = Math.floor(player.z);
  const cells: PreviewCell[] = [];
  const counts: Record<PreviewAction, number> = { dig: 0, place: 0, replace: 0, keep: 0, blocked: 0, unknown: 0 };
  const centerOffset = Math.floor(width / 2);
  const pavingBlock = normalizeName(settings.builder.pavingMaterials.find(Boolean) ?? 'netherrack');
  const allowedFloor = new Set(settings.builder.pavingMaterials.map(normalizeName));

  const record = (cell: PreviewCell) => {
    cells.push(cell);
    counts[cell.action] += 1;
  };

  for (let distance = 1; distance <= length; distance += 1) {
    for (let lane = 0; lane < width; lane += 1) {
      const lateral = lane - centerOffset;
      const x = Math.round(baseX + dominant.x * distance + right.x * lateral);
      const z = Math.round(baseZ + dominant.z * distance + right.z * lateral);

      if (settings.builder.mode === 'dig') {
        for (let vertical = 0; vertical < height; vertical += 1) {
          const y = baseY + vertical;
          const block = sampleBlock(x, y, z);
          if (!block) { record(createCell(x, y, z, block, 'unknown')); continue; }
          if (isAir(block)) { record(createCell(x, y, z, block, 'keep')); continue; }
          if (isFluid(block) || isUnbreakable(block)) { record(createCell(x, y, z, block, 'blocked')); continue; }
          record(createCell(x, y, z, block, 'dig'));
        }
      } else {
        const y = baseY - 1;
        const block = sampleBlock(x, y, z);
        if (!block) { record(createCell(x, y, z, block, 'unknown')); continue; }
        if (isFluid(block) || isUnbreakable(block)) { record(createCell(x, y, z, block, 'blocked')); continue; }
        const name = normalizeName(block.name);
        if (isAir(block)) {
          record(createCell(x, y, z, block, 'place', pavingBlock));
        } else if (settings.builder.floorMode === 'replace' && !allowedFloor.has(name)) {
          record(createCell(x, y, z, block, 'replace', pavingBlock));
        } else {
          record(createCell(x, y, z, block, 'keep'));
        }
      }
    }
  }

  return {
    scannedAt: Date.now(), mode: settings.builder.mode, length, width, height,
    playerPosition: { x: player.x, y: player.y, z: player.z },
    forward: dominant, cells, counts,
  };
}
