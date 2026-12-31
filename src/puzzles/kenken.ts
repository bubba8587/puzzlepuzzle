// dte:B6 sixFamilies
import { colsOf, digitCell, digitInput, near4, rowsOf } from './kit'
import { filled, finishDigits, Latin, repeats } from './latin'
import { at, P, type Def } from './types'

type Op = '' | '+' | '−' | '×' | '÷'
interface Cage {
  s: number[]
  op: Op
  n: number
}
type C = Cage[]
const groups = (n: number): number[][] => [...rowsOf(n, n), ...colsOf(n, n)]

function works(op: Op, n: number, vals: readonly number[]): boolean {
  const hi = Math.max(...vals)
  if (op === '+' || op === '') return vals.reduce((x, y) => x + y, 0) === n
  if (op === '×') return vals.reduce((x, y) => x * y, 1) === n
  const rest = vals.length === 2 ? vals[0] + vals[1] - hi : 0
  return op === '−' ? hi - rest === n : hi === rest * n
}

export const kenken: Def<C> = {
  id: 'kenken',
  name: 'Calcudoku',
  family: 'digits',
  rules: ['Each row and column holds every number exactly once.', 'The numbers in each outlined cage make its target using the sign shown, in any order.'],
  play: 'Tap a cell, then a number. Notes mode writes small pencil marks.',
  step: (d) => at([P(4, 4, 0, 0, 2), P(4, 4, 1, 0, 3), P(5, 5, 0, 0.1, 3), P(5, 5, 1, 0, 3), P(6, 6, 0, 0.1, 3), P(6, 6, 1, 0, 3), P(7, 7, 1, 0.05, 4), P(8, 8, 1, 0, 4), P(9, 9, 1, 0, 4)], d),
  make(p, rng) {
    const n = p.w
    const l = new Latin(n, n * n, groups(n), rng)
    const a = l.random()
    if (!a) return null
    const owner = new Array<number>(n * n).fill(-1)
    const cages: C = []
    for (const s of rng.shuffle(a.map((_, i) => i))) {
      if (owner[s] >= 0) continue
      const cells = [s]
      owner[s] = cages.length
      const want = rng.range(2, p.x ?? 3)
      while (cells.length < want) {
        const edge = cells.flatMap((c) => near4(n, n, c)).filter((c) => owner[c] < 0)
        if (!edge.length) break
        const c = rng.pick(edge)
        owner[c] = cages.length
        cells.push(c)
      }
      const vals = cells.map((c) => a[c])
      const hi = Math.max(...vals)
      const lo = Math.min(...vals)
      let op: Op = ''
      if (cells.length === 2) op = hi % lo === 0 && rng.chance(0.7) ? '÷' : rng.pick(['−', '−', '+', '×'] as Op[])
      else if (cells.length > 2) op = rng.pick(['+', '×'] as Op[])
      const sum = vals.reduce((x, y) => x + y, 0)
      const target = op === '÷' ? hi / lo : op === '−' ? hi - lo : op === '×' ? vals.reduce((x, y) => x * y, 1) : sum
      cages.push({ s: cells.sort((x, y) => x - y), op, n: target })
    }
    if (cages.filter((c) => c.s.length === 1).length > n * 0.8) return null
    for (const cage of cages) {
      const rows: number[][] = []
      const go = (vals: number[]): void => {
        const i = vals.length
        if (i === cage.s.length) {
          if (works(cage.op, cage.n, vals)) rows.push(vals.slice())
          return
        }
        for (let v = 1; v <= n; v++) {
          const clash = vals.some((o, j) => o === v && (Math.floor(cage.s[i] / n) === Math.floor(cage.s[j] / n) || cage.s[i] % n === cage.s[j] % n))
          if (clash) continue
          vals.push(v)
          go(vals)
          vals.pop()
        }
      }
      go([])
      const ts = rows.map((vals) => {
        const t = l.sat.newVar()
        vals.forEach((v, i) => l.sat.add([-t, l.is(cage.s[i], v)]))
        return t
      })
      l.sat.add(ts)
      cage.s.forEach((c, i) => {
        for (let v = 1; v <= n; v++) l.sat.add([-l.is(c, v), ...ts.filter((_, r) => rows[r][i] === v)])
      })
    }
    const r = finishDigits(l.model(a), p, [], rng)
    if (!r || r.given.length > n) return null
    return { t: 'kenken', w: n, h: n, a, g: r.given, c: cages, grade: r.grade }
  },
  check: (p, v) => filled(groups(p.w), v) && p.c.every((c) => works(c.op, c.n, c.s.map((s) => v[s]))),
  faults(p, v) {
    const bad = repeats(groups(p.w), v)
    for (const c of p.c) if (c.s.every((s) => v[s]) && !works(c.op, c.n, c.s.map((s) => v[s]))) bad.push(...c.s)
    return bad
  },
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  digits: (p) => p.w,
  draw(pen, p, view) {
    const n = p.w
    const { pal } = pen
    for (let i = 0; i < n * n; i++) digitCell(pen, i, i % n, Math.floor(i / n), view, n, [0.16, 0.29, 0.68])
    const owner: number[] = []
    p.c.forEach((c, k) => c.s.forEach((s) => (owner[s] = k)))
    for (let i = 0; i < n * n; i++) {
      const x = i % n
      const y = Math.floor(i / n)
      if (x < n - 1) pen.line(x + 1, y, x + 1, y + 1, owner[i] === owner[i + 1] ? pal.faint : pal.ink, owner[i] === owner[i + 1] ? 0.02 : 0.055)
      if (y < n - 1) pen.line(x, y + 1, x + 1, y + 1, owner[i] === owner[i + n] ? pal.faint : pal.ink, owner[i] === owner[i + n] ? 0.02 : 0.055)
    }
    pen.box(0, 0, n, n, pal.ink, 0.07)
    if (!pen.mini)
      for (const c of p.c) {
        const s = c.s[0]
        pen.ctx.textAlign = 'left'
        pen.text((s % n) + 0.07, Math.floor(s / n) + 0.17, `${c.n}${c.op}`, 0.24, pal.ink, 700)
        pen.ctx.textAlign = 'center'
      }
  },
  input: digitInput,
}
