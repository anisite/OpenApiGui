import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// base './' : le bundle fonctionne sous n'importe quel chemin de montage (/docs, /api/ui, ...).
export default defineConfig({
  base: './',
  plugins: [vue()],
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false },
  test: { environment: 'node', include: ['src/**/*.test.ts'] }
});
