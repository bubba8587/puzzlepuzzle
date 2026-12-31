// dte:B6 sixFamilies
import { differsSwitch, gradeOf, trim, type Model } from '../engine/forge'
import { exactly } from '../engine/rules'
import { Sat } from '../engine/sat'
import { colsOf, grid, paint, rowsOf, wash } from './kit'
import { at, P, type Def } from './types'

const twins = (lines: number[][], v: ArrayLike<number>): number[] => {
  const seen = new Map<string, number[]>()
  const bad: number[] = []
  for (const l of lines) {
    if (l.some((s) => !v[s])) continue
    const key = l.map((s) => v[s]).join('')
    const o = seen.get(key)
    if (o) bad.push(...l, ...o)
    else seen.set(key, l)
  }
  return bad
}
function broken(w: number, h: number, v: ArrayLike<number>): number[] {
  const bad: number[] = []
  for (const l of [...rowsOf(w, h), ...colsOf(w, h)]) {
    for (let i = 2; i < l.length; i++) if (v[l[i]] && v[l[i]] === v[l[i - 1]] && v[l[i]] === v[l[i - 2]]) bad.push(l[i], l[i - 1], l[i - 2])
    for (const k of [1, 2]) {
      const same = l.filter((s) => v[s] === k)
      if (same.length > l.length / 2) bad.push(...same)
    }
  }
  return [...bad, ...twins(rowsOf(w, h), v), ...twins(colsOf(w, h), v)]
}

export const binairo: Def<null> = {
  id: 'binairo',
  name: 'Binairo',
  family: 'shade',
  rules: ['Fill every cell with a solid or an open circle.', 'Never three of a kind in a row, across or down.', 'Each line has as many solid as open, and no two rows or columns are the same.'],
  play: 'Tap to switch between solid, open and blank. Drag to paint.',
  step: (d) => at([P(4, 4, 0, 0.1), P(6, 6, 0, 0.1), P(6, 8, 0, 0), P(8, 8, 1, 0), P(8, 10, 1, 0), P(10, 10, 1, 0), P(10, 12, 2, 0), P(12, 14, 2, 0)], d),
  make(p, rng) {
    const { w, h } = p
    const sat = new Sat(rng)
    const x = sat.newVars(w * h)
    const lines = [rowsOf(w, h), colsOf(w, h)]
    for (const set of lines) {
      for (const l of set) {
        for (let i = 2; i < l.length; i++) {
          sat.add([x[l[i]], x[l[i - 1]], x[l[i - 2]]])
          sat.add([-x[l[i]], -x[l[i - 1]], -x[l[i - 2]]])
        }
        exactly(sat, l.map((s) => x[s]), l.length / 2)
      }
      for (let i = 0; i < set.length; i++)
        for (let j = 0; j < i; j++)
          sat.add(set[i].map((s, k) => {
            const [a, b, d] = [x[s], x[set[j][k]], sat.newVar()]
            sat.add([-d, a, b])
            sat.add([-d, -a, -b])
            sat.add([d, -a, b])
            sat.add([d, a, -b])
            return d
          }))
    }
    if (!sat.solve([], 50_000)) return null
    const a = x.map((l) => (sat.model(l) ? 1 : 2))
    const m: Model = { sat, answer: x.map((l, i) => (a[i] === 1 ? l : -l)) }
    const g = trim(m, [], m.answer, differsSwitch(m), rng, { grade: p.grade, spare: p.spare })
    return { t: 'binairo', w, h, a, g, c: null, grade: gradeOf(m, g.map((i) => m.answer[i])) }
  },
  check: (p, v) => p.a.every((_, i) => v[i] === 1 || v[i] === 2) && !broken(p.w, p.h, v).length,
  faults: (p, v) => broken(p.w, p.h, v),
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    for (let s = 0; s < p.a.length; s++) {
      const x = s % p.w
      const y = Math.floor(s / p.w)
      wash(pen, s, x, y, view)
      const v = view.v[s]
      if (!v) continue
      const col = view.bad.has(s) ? pen.pal.bad : view.lock[s] === 1 ? pen.pal.ink : pen.spot
      if (v === 1) pen.disc(x + 0.5, y + 0.5, 0.33, col)
      else pen.disc(x + 0.5, y + 0.5, 0.29, null, col, pen.mini ? 0.13 : 0.09)
    }
    grid(pen, p.w, p.h)
  },
  input: paint(['Solid', 'Open']),
}
