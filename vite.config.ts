// dte:B7 browserOnly
import { defineConfig } from 'vitest/config'
import { viteSingleFile } from 'vite-plugin-singlefile'
import type { Plugin } from 'vite'

/** The one-file build has no files beside it, so it drops the links to them and describes itself instead. */
const alone: Plugin = {
  name: 'alone',
  transformIndexHtml: (html) =>
    html
      .replace(/\s*<link rel="(icon|apple-touch-icon|manifest)"[^>]*>/g, '')
      .replace(
        '</title>',
        `</title>\n    <meta name="claude:search" content="A phone-first idle incremental game on a map of hexagonal tiles. The player solves generated logic puzzles such as sudoku, nonograms, slitherlink, minesweeper and shikaku to light up tiles that then earn hints by themselves, and spends the hints on giant puzzles that are too hard to solve cold. Drawn like a printed puzzle book in black ink and seven spot colours.">`,
      ),
}

// `--mode single` packs the whole game into one HTML file, for hosts that only take one.
export default defineConfig(({ mode }) => ({
  base: './',
  publicDir: mode === 'single' ? false : 'public',
  plugins: mode === 'single' ? [alone, viteSingleFile()] : [],
  worker: { format: 'es' as const },
  build: {
    target: 'es2022',
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    assetsInlineLimit: mode === 'single' ? 1e8 : 0,
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120_000 },
}))
