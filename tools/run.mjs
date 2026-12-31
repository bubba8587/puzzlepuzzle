// dte:B7 browserOnly
// Runs a TypeScript tool against the game's own code: node tools/run.mjs tools/bench.ts [args]
import { rolldown } from 'rolldown'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const [file, ...args] = process.argv.slice(2)
const dir = mkdtempSync(join(resolve('node_modules'), '.run-'))
try {
  const bundle = await rolldown({ input: file, platform: 'node' })
  await bundle.write({ file: join(dir, 'tool.mjs'), format: 'esm' })
  process.exitCode = spawnSync(process.execPath, [join(dir, 'tool.mjs'), ...args], { stdio: 'inherit' }).status ?? 1
} finally {
  rmSync(dir, { recursive: true, force: true })
}
