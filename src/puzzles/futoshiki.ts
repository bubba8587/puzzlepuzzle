// dte:B6 sixFamilies
import { colsOf, digitCell, digitInput, near4, rowsOf } from './kit'
import { filled, finishDigits, Latin, repeats } from './latin'
import { at, P, type Def } from './types'

/** Pairs [a, b] of touching cells where a holds the smaller number. */
type C = [number, number][]
const groups = (n: number): number[][] => [...rowsOf(n, n), ...colsOf(n, n)]

export const futoshiki: Def<C> = {
  id: 'futoshiki',
  name: 'Futoshiki',
  family: 'digits',
  rules: ['Each row and column holds every number exactly once.', 'Where two cells have an arrow between them, it points at the smaller number.'],
  play: 'Tap a cell, then a number. Notes mode writes small pencil marks.',
  step: (d) => at([P(4, 4, 0, 0.3), P(4, 4, 0, 0), P(5, 5, 0, 0.15), P(5, 5, 1, 0), P(6, 6, 0, 0.05), P(6, 6, 1, 0), P(7, 7, 1, 0), P(8, 8, 1, 0), P(9, 9, 1, 0)], d),
  make(p, rng) {
    const n = p.w
    const l = new Latin(n, n * n, groups(n), rng)
    const a = l.random()
    if (!a) return null
    const pairs: C = []
    for (let i = 0; i < n * n; i++) for (const j of near4(n, n, i)) if (a[i] < a[j]) pairs.push([i, j])
    const marks = pairs.map(([i, j]) => {
      const g = l.sat.newVar()
      for (let v = 1; v <= n; v++) {
        l.sat.add([-g, -l.is(i, v), ...Array.from({ length: n - v }, (_, k) => l.is(j, v + 1 + k))])
        l.sat.add([-g, -l.is(j, v), ...Array.from({ length: v - 1 }, (_, k) => l.is(i, k + 1))])
      }
      return g
    })
    const r = finishDigits(l.model(a), p, marks, rng)
    return r && { t: 'futoshiki', w: n, h: n, a, g: r.given, c: r.marks.map((i) => pairs[i]), grade: r.grade }
  },
  check: (p, v) => filled(groups(p.w), v) && p.c.every(([i, j]) => v[i] < v[j]),
  faults: (p, v) => [...repeats(groups(p.w), v), ...p.c.flatMap(([i, j]) => (v[i] && v[j] && v[i] >= v[j] ? [i, j] : []))],
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  digits: (p) => p.w,
  draw(pen, p, view) {
    const { ctx, s } = pen
    for (let i = 0; i < p.a.length; i++) {
      const x = i % p.w
      const y = Math.floor(i / p.w)
      ctx.save()
      ctx.beginPath()
      ctx.rect(ox(pen, x + 0.14), oy(pen, y + 0.14), 0.72 * s, 0.72 * s)
      ctx.clip()
      digitCell(pen, i, x, y, view, p.w, [0.18, 0.18, 0.64])
      ctx.restore()
      pen.box(x + 0.14, y + 0.14, 0.72, 0.72, pen.pal.ink, pen.mini ? 0.06 : 0.035, 0.08)
    }
    for (const [i, j] of p.c) {
      const x1 = (i % p.w) + 0.5
      const y1 = Math.floor(i / p.w) + 0.5
      const x2 = (j % p.w) + 0.5
      const y2 = Math.floor(j / p.w) + 0.5
      const mx = (x1 + x2) / 2
      const my = (y1 + y2) / 2
      const dx = x1 - x2
      const dy = y1 - y2
      const k = 0.085
      const tip: [number, number] = [mx + dx * k, my + dy * k]
      const col = view.bad.has(i) && view.bad.has(j) ? pen.pal.bad : pen.pal.ink
      for (const side of [-1, 1]) pen.line(tip[0], tip[1], mx - dx * k + dy * 0.14 * side, my - dy * k + dx * 0.14 * side, col, 0.055)
    }
  },
  input: digitInput,
}
const ox = (pen: { ctx: CanvasRenderingContext2D; s: number }, x: number): number => x * pen.s
const oy = ox
