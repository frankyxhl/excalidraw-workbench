import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Workbench Vite config — produces a static SPA in workbench/dist that the
// Express server serves at `/`. We DO NOT proxy `/api/*` here because the
// production server hosts both the API and the static UI on the same origin.
export default defineConfig({
  root: resolve(__dirname),
  plugins: [react()],
  define: {
    // Excalidraw's bundle reads process.env.IS_PREACT internally
    'process.env.IS_PREACT': JSON.stringify('false'),
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2020',
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': 'http://127.0.0.1:3131',
      '/health': 'http://127.0.0.1:3131',
    },
  },
});
