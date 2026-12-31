// dte:B6 sixFamilies
import { machine } from '../engine/rules'
import { colsOf, digitCell, digitInput, grid, rowsOf } from './kit'
import { filled, finishDigits, Latin, repeats } from './latin'
import { at, P, type Def } from './types'

/** How many towers are visible, looking in from: top, right, bottom, left. 0 means no clue. */
type C = { see: number[] }
const groups = (n: number): number[][] => [...rowsOf(n, n), ...colsOf(n, n)]

/** The line of cells you look along from each of the 4n outside spots. */
function sights(n: number): number[][] {
  const rows = rowsOf(n, n)
  const cols = colsOf(n, n)
  return [...cols, ...rows.map((r) => r.slice().reverse()), ...cols.map((c) => c.slice().reverse()), ...rows]
}
function visible(line: readonly number[], v: ArrayLike<number>): number {
  let top = 0
  let seen = 0
  for (const c of line) if (v[c] > top) (top = v[c]), seen++
  return seen
}
const seat = (n: number, i: number): [number, number] => {
  const k = (i % n) + 0.5
  return [[k, -0.5], [n + 0.5, k], [k, n + 0.5], [-0.5, k]][Math.floor(i / n)] as [number, number]
}

export const skyscrapers: Def<C> = {
  id: 'skyscrapers',
  name: 'Skyscrapers',
  family: 'digits',
  rules: ['Each number is a tower that tall. Each row and column holds every height exactly once.', 'A number outside the grid says how many towers you can see from there. Tall ones hide shorter ones behind them.'],
  play: 'Tap a cell, then a number. Notes mode writes small pencil marks.',
  step: (d) => at([P(4, 4, 0, 0.6), P(4, 4, 0, 0.2), P(5, 5, 0, 0.4), P(5, 5, 1, 0.05), P(6, 6, 0, 0.3), P(6, 6, 1, 0.05), P(7, 7, 1, 0.1), P(7, 7, 1, 0), P(8, 8, 1, 0)], d),
  make(p, rng) {
    const n = p.w
    const l = new Latin(n, n * n, groups(n), rng)
    const a = l.random()
    if (!a) return null
    const lines = sights(n)
    const see = lines.map((line) => visible(line, a))
    const marks = lines.map((line, i) => {
      const on = l.sat.newVar()
      const xs = line.map((c) => Array.from({ length: n }, (_, v) => l.is(c, v + 1)))
      // State: tallest so far and how many have been seen.
      machine<number>(l.sat, xs, 0, (st, v) => {
        const top = Math.floor(st / 16)
        const seen = st % 16
        return v + 1 > top ? (v + 1) * 16 + seen + 1 : st
      }, (st) => (st % 16 === see[i] ? true : -on))
      return on
    })
    const r = finishDigits(l.model(a), p, marks, rng)
    if (!r) return null
    const kept = new Set(r.marks)
    return { t: 'skyscrapers', w: n, h: n, a, g: r.given, c: { see: see.map((s, i) => (kept.has(i) ? s : 0)) }, grade: r.grade }
  },
  check: (p, v) => filled(groups(p.w), v) && sights(p.w).every((l, i) => !p.c.see[i] || visible(l, v) === p.c.see[i]),
  faults(p, v) {
    const bad = repeats(groups(p.w), v)
    if (!bad.length) sights(p.w).forEach((l, i) => p.c.see[i] && l.every((c) => v[c]) && visible(l, v) !== p.c.see[i] && bad.push(...l))
    return bad
  },
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [-0.85, -0.85, p.w + 0.85, p.h + 0.85],
  digits: (p) => p.w,
  draw(pen, p, view) {
    const n = p.w
    for (let i = 0; i < p.a.length; i++) {
      const x = i % n
      const y = Math.floor(i / n)
      // Taller towers print darker.
      if (view.v[i]) pen.fill(x, y, 1, 1, pen.tint(pen.spot, (view.v[i] / n) ** 1.6 * 0.3))
      digitCell(pen, i, x, y, view, n)
    }
    grid(pen, n, n)
    p.c.see.forEach((s, i) => {
      if (!s) return
      const [x, y] = seat(n, i)
      pen.text(x, y + 0.03, String(s), pen.mini ? 0.7 : 0.5, pen.pal.ink, 700)
    })
  },
  input: digitInput,
}
