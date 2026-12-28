export type AuthMode = 'offline' | 'microsoft';
export type BuilderMode = 'dig' | 'pave';
export type FloorMode = 'replace' | 'place-missing';

export interface BuilderSettings {
  enabled: boolean;
  dryRun: boolean;
  mode: BuilderMode;
  width: number;
  height: number;
  floorMode: FloorMode;
  autoAlign: boolean;
  cornerSupportBlock: boolean;
  rotation: 'none' | 'mine' | 'place' | 'both';
  catchUpPacing: boolean;
  pauseOnLag: boolean;
  resumeTps: number;
  checkBehind: boolean;
  mineLookahead: boolean;
  adaptiveMining: boolean;
  adaptivePlacements: boolean;
  instamineBypass: boolean;
  doubleMine: boolean;
  fastBreak: boolean;
  speedmine: boolean;
  railings: boolean;
  mineAboveRailings: boolean;
  useThmSpeed: boolean;
  highwaySpeed: number;
  blocksPerTick: number;
  placeRange: number;
  packetPlacement: boolean;
  diggingMaterials: string[];
  pavingMaterials: string[];
  foodRestock: boolean;
  foodManagement: 'none' | 'auto-eat';
  saveFood: number;
  keepTrashBlockStacks: number;
  ejectUselessShulkers: boolean;
  searchShulkers: boolean;
  searchEnderChest: boolean;
  mineEnderChests: boolean;
  saveEnderChests: number;
  manageHotbar: boolean;
  minimumEmptySlots: number;
  protectedItems: string[];
  shulkerPickupRecovery: boolean;
  shulkerPickupTimeoutSeconds: number;
  foodItems: string[];
  kitbotRestock: boolean;
  kitbotEChestRestock: boolean;
  kitbotPickaxeRestock: boolean;
  kitbotFoodRestock: boolean;
  kitbotCollectDelay: boolean;
  kitbotPauseRestockNearby: boolean;
  kitbotUpdateIntervalMinutes: number;
  autoUpdates: boolean;
  updateOnFinish: boolean;
  enderChestRestockAmount: number;
  pickaxeRestockAmount: number;
  restockSourceOrder: 'kitbot-first' | 'ender-chest-first';
  reconnectOnDisconnect: boolean;
  resumeAfterReconnect: boolean;
  disconnectOnFinish: boolean;
  statisticsEnabled: boolean;
  statisticsIntervalMinutes: number;
}

export interface AppSettings {
  host: string;
  port: number;
  version: string;
  username: string;
  authMode: AuthMode;
  autoServerLogin: boolean;
  builder: BuilderSettings;
}

export interface PublicSettings extends AppSettings {
  hasSavedServerPassword: boolean;
  secureVaultAvailable: boolean;
}

export type ConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';
export type ServerAuthState = 'not-checked' | 'waiting-for-prompt' | 'prompt-detected' | 'password-required' | 'submitted' | 'confirmed';

export interface RuntimeSnapshot {
  connection: ConnectionState;
  serverAuth: ServerAuthState;
  username: string;
  host: string;
  position: { x: number; y: number; z: number } | null;
  lastError: string | null;
  updatedAt: number;
}

export interface DeviceCodeInfo {
  userCode: string;
  verificationUri: string;
  expiresInSeconds?: number;
}

export interface LogEntry {
  at: number;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export type PreviewAction = 'dig' | 'place' | 'replace' | 'keep' | 'blocked' | 'unknown';

export interface PreviewCell {
  x: number;
  y: number;
  z: number;
  currentBlock: string;
  action: PreviewAction;
  plannedBlock?: string;
}

export interface PreviewReport {
  scannedAt: number;
  mode: BuilderMode;
  length: number;
  width: number;
  height: number;
  playerPosition: { x: number; y: number; z: number };
  forward: { x: number; z: number };
  cells: PreviewCell[];
  counts: Record<PreviewAction, number>;
}

export interface BuilderProgress {
  running: boolean;
  phase: 'idle' | 'scanning' | 'digging' | 'paving' | 'restocking' | 'paused' | 'finished' | 'error';
  completed: number;
  total: number;
  broken: number;
  placed: number;
  message: string;
}

export interface MineflareApi {
  loadSettings(): Promise<PublicSettings>;
  saveSettings(settings: AppSettings, serverPassword?: string): Promise<PublicSettings>;
  clearServerPassword(): Promise<PublicSettings>;
  connect(): Promise<RuntimeSnapshot>;
  previewSection(settings?: AppSettings): Promise<PreviewReport>;\n  startBuilder(settings: AppSettings): Promise<BuilderProgress>;\n  stopBuilder(): Promise<BuilderProgress>;\n  onBuilderProgress(callback: (progress: BuilderProgress) => void): () => void;
  disconnect(): Promise<RuntimeSnapshot>;
  openExternal(url: string): Promise<void>;
  onStatus(callback: (snapshot: RuntimeSnapshot) => void): () => void;
  onLog(callback: (entry: LogEntry) => void): () => void;
  onDeviceCode(callback: (info: DeviceCodeInfo) => void): () => void;
}
