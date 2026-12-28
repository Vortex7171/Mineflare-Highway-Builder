import type { MineflareApi } from '../../shared/types';

declare global {
  interface Window {
    mineflare: MineflareApi;
  }
}

export {};
