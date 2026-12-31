// dte:B7 browserOnly
import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `--mode single` packs the whole game into one HTML file, for hosts that only take one.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  worker: { format: 'es' as const },
  build: {
    target: 'es2022',
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    assetsInlineLimit: mode === 'single' ? 1e8 : 0,
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
}))
