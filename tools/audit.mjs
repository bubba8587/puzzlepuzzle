// dte:A6 ownersFactory
// Toroid audit: every file has one area and a provenance label, ratified files are untouched, and the
// decision tree is sound. Run with: npm run audit
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { matchesGlob } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

const { areas, provenance } = JSON.parse(readFileSync('playbook/areas.json', 'utf8'))
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter((f) => f && existsSync(f))
const problems = []
const count = new Map(areas.map((a) => [a.name, 0]))

for (const f of files) {
  const own = areas.filter((a) => a.files.some((g) => matchesGlob(f, g)))
  if (own.length === 0) problems.push(`unowned: ${f} is in no area`)
  if (own.length > 1) problems.push(`shared: ${f} is in ${own.map((a) => a.name).join(' and ')}`)
  for (const a of own) count.set(a.name, count.get(a.name) + 1)
}
for (const a of areas) {
  if (!count.get(a.name)) problems.push(`empty: ${a.name} has no files`)
  for (const g of a.files) if (!files.some((f) => matchesGlob(f, g))) problems.push(`stale: ${a.name} lists ${g}, which matches nothing`)
}
for (const g of Object.keys(provenance.labels)) if (!files.some((f) => matchesGlob(f, g))) problems.push(`stale: provenance label for ${g} matches nothing`)
for (const r of provenance.ratified) {
  const now = existsSync(r.file) ? createHash('sha256').update(readFileSync(r.file)).digest('hex') : 'missing'
  if (now !== r.sha256) problems.push(`locked: ${r.file} was ratified by ${r.by} and has changed since`)
}

const width = Math.max(...areas.map((a) => a.name.length))
areas.forEach((a, i) => console.log(`${String(i + 1).padStart(2)}  ${a.name.padEnd(width)}  ${String(count.get(a.name)).padStart(3)} files  ${a.holds}`))

const python = process.platform === 'win32' ? 'python' : 'python3'
for (const args of [['validate'], ['coverage', '--check']]) {
  const r = spawnSync(python, ['tools/dte.py', ...args], { encoding: 'utf8', env: { ...process.env, DTE_NO_REMOTE: '1' } })
  if (r.status !== 0) problems.push(`dte ${args.join(' ')} failed:\n${r.stdout}${r.stderr}`)
}
if (problems.length) {
  console.error(`\n${problems.length} finding(s)\n` + problems.map((p) => `- ${p}`).join('\n'))
  process.exit(1)
}
console.log(`\n${files.length} files, one area each. Decision tree is sound and every file cites one.`)
