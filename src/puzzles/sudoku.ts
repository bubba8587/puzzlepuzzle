// dte:B6 sixFamilies
import { differsSwitch, gradeOf, trim } from '../engine/forge'
import { digitCell, digitInput, grid, rowsOf, colsOf } from './kit'
import { filled, Latin, repeats } from './latin'
import { at, P, type Def } from './types'

interface C {
  /** Box width and height. */
  bw: number
  bh: number
}
const BOX: Record<number, [number, number]> = { 4: [2, 2], 6: [3, 2], 8: [4, 2], 9: [3, 3], 12: [4, 3], 16: [4, 4] }

function groups(n: number, c: C): number[][] {
  const boxes: number[][] = Array.from({ length: n }, () => [])
  for (let i = 0; i < n * n; i++) boxes[Math.floor(Math.floor(i / n) / c.bh) * (n / c.bw) + Math.floor((i % n) / c.bw)].push(i)
  return [...rowsOf(n, n), ...colsOf(n, n), ...boxes]
}

export const sudoku: Def<C> = {
  id: 'sudoku',
  name: 'Sudoku',
  family: 'digits',
  rules: ['Fill every cell.', 'Each row, column and box holds every number exactly once.'],
  play: 'Tap a cell, then a number. Notes mode writes small pencil marks.',
  step: (d) => at([P(4, 4, 0, 0.1), P(6, 6, 0, 0.1), P(9, 9, 0, 0.35), P(9, 9, 0, 0.12), P(9, 9, 0, 0), P(9, 9, 1, 0), P(9, 9, 2, 0.08), P(9, 9, 2, 0)], d),
  knot: (k) => at([P(12, 12, 1, 0), P(16, 16, 0, 0), P(16, 16, 0, 0), P(16, 16, 2, 0)], k + 1),
  make(p, rng) {
    const n = p.w
    const [bw, bh] = BOX[n]
    const c = { bw, bh }
    const l = new Latin(n, n * n, groups(n, c), rng)
    const a = l.random()
    if (!a) return null
    const m = l.model(a)
    const d = differsSwitch(m)
    const g = trim(m, [], m.answer, d, rng, { grade: p.grade, spare: p.spare })
    return { t: 'sudoku', w: n, h: n, a, g, c, grade: gradeOf(m, g.map((i) => m.answer[i])) }
  },
  check: (p, v) => filled(groups(p.w, p.c), v),
  faults: (p, v) => repeats(groups(p.w, p.c), v),
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  digits: (p) => p.w,
  draw(pen, p, view) {
    for (let i = 0; i < p.a.length; i++) digitCell(pen, i, i % p.w, Math.floor(i / p.w), view, p.w)
    grid(pen, p.w, p.h, p.c.bw, p.c.bh)
  },
  input: digitInput,
}
