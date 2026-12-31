// dte:B6 sixFamilies
import { differsSwitch, gradeOf, settle, trim, type Model } from '../engine/forge'
import { exactly } from '../engine/rules'
import { Sat } from '../engine/sat'
import { grid, near8, paint, wash } from './kit'
import { at, P, type Def } from './types'

/** Clue per cell, -1 for none. */
type C = { n: number[] }
const block = (w: number, h: number, i: number): number[] => [i, ...near8(w, h, i)]

export const mosaic: Def<C> = {
  id: 'mosaic',
  name: 'Mosaic',
  family: 'shade',
  rules: ['A number says how many cells are filled in the 3 by 3 block around it, counting its own cell.'],
  play: 'Tap to fill a cell, tap again for a dot meaning empty. Drag to paint. Numbers fade once their block is done.',
  step: (d) => at([P(5, 5, 0, 0.3), P(6, 6, 0, 0.2), P(6, 8, 0, 0.1), P(8, 10, 0, 0), P(9, 12, 0, 0), P(10, 14, 1, 0.05), P(12, 16, 1, 0), P(14, 18, 1, 0)], d),
  knot: (k) => at([P(14, 18, 1, 0), P(16, 22, 1, 0), P(18, 24, 1, 0), P(20, 28, 1, 0), P(22, 32, 0, 0)], k),
  make(p, rng) {
    const { w, h } = p
    const n = w * h
    const sat = new Sat(rng)
    const x = sat.newVars(n)
    let px = Array.from({ length: n }, () => rng.chance(0.5))
    px = px.map((on, i) => {
      const ns = near8(w, h, i)
      return rng.chance(0.4) ? on : ns.filter((j) => px[j]).length * 2 > ns.length
    })
    const num = px.map((_, i) => block(w, h, i).filter((j) => px[j]).length)
    const marks = num.map((k, i) => {
      const g = sat.newVar()
      exactly(sat, block(w, h, i).map((j) => x[j]), k, g)
      return g
    })
    const m: Model = { sat, answer: px.map((on, i) => (on ? x[i] : -x[i])) }
    const d = differsSwitch(m)
    const g = settle(m, marks, m.answer.map((l) => [l]), d, Math.ceil(n * 0.02), rng)
    if (!g) return null
    const fixed = g.map((i) => m.answer[i])
    if (p.grade < 2 && gradeOf(m, [...marks, ...fixed]) > p.grade) return null
    const kept = trim(m, fixed, marks, d, rng, p)
    const show = new Set(kept)
    return { t: 'mosaic', w, h, a: px.map((o) => (o ? 1 : 2)), g, c: { n: num.map((k, i) => (show.has(i) ? k : -1)) }, grade: gradeOf(m, [...fixed, ...kept.map((i) => marks[i])]) }
  },
  check: (p, v) => p.c.n.every((k, i) => k < 0 || block(p.w, p.h, i).filter((j) => v[j] === 1).length === k),
  faults(p, v) {
    return p.c.n.flatMap((k, i) => {
      if (k < 0) return []
      const b = block(p.w, p.h, i)
      const on = b.filter((j) => v[j] === 1).length
      const free = b.filter((j) => !v[j]).length
      return on > k || on + free < k ? [i] : []
    })
  },
  blank: 2,
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    const { w, h } = p
    for (let s = 0; s < w * h; s++) {
      const x = s % w
      const y = Math.floor(s / w)
      const v = view.v[s]
      wash(pen, s, x, y, view)
      if (v === 1) pen.fill(x + 0.03, y + 0.03, 0.94, 0.94, pen.spot, 0.06)
      const k = p.c.n[s]
      const done = k >= 0 && block(w, h, s).every((j) => view.v[j]) && !view.bad.has(s)
      if (k >= 0) pen.text(x + 0.5, y + 0.54, String(k), 0.56, view.bad.has(s) ? pen.pal.bad : v === 1 ? pen.tint(pen.pal.paper, done ? 0.4 : 1) : done ? pen.pal.faint : pen.pal.ink, 650)
      if (v === 2 && !pen.mini) pen.disc(x + (k >= 0 ? 0.86 : 0.5), y + (k >= 0 ? 0.86 : 0.5), 0.07, pen.pal.soft)
    }
    grid(pen, w, h)
  },
  input: paint(['Fill', 'Dot']),
}
