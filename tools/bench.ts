// dte:B4 oneAnswer
// Times every generator: npm run bench -- [types] [seeds] [step|knot]
import { DEFS, generate, TYPES } from '../src/puzzles'
import type { Params, TypeId } from '../src/puzzles/types'

const [which = 'all', seeds = '3', kind = 'step'] = process.argv.slice(2)
const types = which === 'all' ? TYPES : (which.split(',') as TypeId[])
for (const t of types) {
  const def = DEFS[t]
  const get = kind === 'knot' ? def.knot : def.step
  if (!get) continue
  const cells: string[] = []
  for (let d = kind === 'knot' ? 0 : 1; d <= (kind === 'knot' ? 6 : 8); d++) {
    const p: Params = get(d)
    let worst = 0
    let sum = 0
    const notes = new Set<string>()
    for (let s = 1; s <= +seeds; s++) {
      const t0 = performance.now()
      const z = generate(t, p, s * 7919 + d)
      const ms = performance.now() - t0
      worst = Math.max(worst, ms)
      sum += ms
      if (!def.check(z, z.a)) notes.add('BAD')
      if (z.w !== p.w || z.h !== p.h) notes.add(`shrunk ${z.w}x${z.h}`)
      notes.add(`g${z.grade}`)
      if (z.g.length && !['sudoku', 'binairo', 'fillomino', 'mines', 'hexmines', 'lightup', 'tents'].includes(t)) notes.add(`+${z.g.length}`)
    }
    cells.push(`  ${d}: ${p.w}x${p.h} avg ${(sum / +seeds).toFixed(0)}ms worst ${worst.toFixed(0)}ms ${[...notes].join(' ')}`)
  }
  console.log(`${t}\n${cells.join('\n')}`)
}
