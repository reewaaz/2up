import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = path.dirname(fileURLToPath(import.meta.url));
const base = process.env.PAGES_BASE || '/';
const outDir = process.env.PAGES_OUT_DIR
  ? path.resolve(root, process.env.PAGES_OUT_DIR)
  : path.resolve(root, '../dist-web');

export default defineConfig({
  root,
  base,
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(root, '../shared/src'),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/socket.io': {
        target: 'http://127.0.0.1:4000',
        ws: true,
      },
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    target: 'es2020',
  },
});
