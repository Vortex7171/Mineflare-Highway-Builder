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
  foodItems: string[];
  kitbotRestock: boolean;
  enderChestRestockAmount: number;
  pickaxeRestockAmount: number;
  restockSourceOrder: 'kitbot-first' | 'ender-chest-first';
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

export interface MineflareApi {
  loadSettings(): Promise<PublicSettings>;
  saveSettings(settings: AppSettings, serverPassword?: string): Promise<PublicSettings>;
  clearServerPassword(): Promise<PublicSettings>;
  connect(): Promise<RuntimeSnapshot>;
  previewSection(settings?: AppSettings): Promise<PreviewReport>;
  disconnect(): Promise<RuntimeSnapshot>;
  openExternal(url: string): Promise<void>;
  onStatus(callback: (snapshot: RuntimeSnapshot) => void): () => void;
  onLog(callback: (entry: LogEntry) => void): () => void;
  onDeviceCode(callback: (info: DeviceCodeInfo) => void): () => void;
}
