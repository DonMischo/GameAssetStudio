import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// base './' so the built app works from file:// inside Electron.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { port: 5174, strictPort: false },
  test: { include: ['test/**/*.test.ts'], environment: 'node', alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
} as any);
