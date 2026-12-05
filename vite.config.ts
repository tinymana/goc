/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps the build portable to any static host (GitHub Pages subpath included).
export default defineConfig({
  base: './',
  plugins: [react()],
  // The game builds into dist/play/; scripts/assembleSite.mjs puts the website at dist/.
  build: { target: 'es2022', chunkSizeWarningLimit: 1200, outDir: 'dist/play', emptyOutDir: true },
  // Statistical tests run thousands of litters and races: give slow CI machines room.
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60000 },
});
