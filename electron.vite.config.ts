import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

const root = process.cwd();

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: { rollupOptions: { external: ['@wp2508/mineflayer'] } },
  },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: {
    root: resolve(root, 'src/renderer'),
    plugins: [react()],
    resolve: { alias: { '@shared': resolve(root, 'src/shared') } },
    build: { outDir: resolve(root, 'out/renderer'), emptyOutDir: true },
  },
});
