import { defineConfig } from 'vite';

// base './' so the built app works from file:// inside Electron.
export default defineConfig({
  base: './',
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { port: 5173, strictPort: false },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
} as any);
