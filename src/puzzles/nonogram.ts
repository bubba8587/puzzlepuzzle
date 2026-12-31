// dte:B6 sixFamilies
import type { Rng } from '../engine/rng'
import { differsSwitch, settle, type Model } from '../engine/forge'
import { machine } from '../engine/rules'
import { Sat } from '../engine/sat'
import { colsOf, grid, near8, paint, rowsOf, shadeCell } from './kit'
import { at, P, type Def } from './types'

type C = { rows: number[][]; cols: number[][] }

export function runs(line: readonly number[], on: (c: number) => boolean): number[] {
  const out: number[] = []
  let n = 0
  for (const c of line) {
    if (on(c)) n++
    else if (n) out.push(n), (n = 0)
  }
  if (n) out.push(n)
  return out
}

/** What every way of fitting the runs into a line agrees on. `line` holds 0 unknown, 1 filled, 2 empty. */
export function solveLine(clue: readonly number[], line: readonly number[]): number[] | null {
  const n = line.length
  const k = clue.length
  // fits[i][j]: cells i.. can hold runs j..
  const memo = new Int8Array((n + 2) * (k + 1))
  const fits = (i: number, j: number): boolean => {
    if (i > n) i = n
    const key = i * (k + 1) + j
    if (memo[key]) return memo[key] === 1
    let ok = false
    if (j === k) ok = line.slice(i).every((c) => c !== 1)
    else {
      if (i < n && line[i] !== 1 && fits(i + 1, j)) ok = true
      if (!ok && place(i, j) && fits(i + clue[j] + 1, j + 1)) ok = true
    }
    memo[key] = ok ? 1 : -1
    return ok
  }
  const place = (i: number, j: number): boolean => {
    const e = i + clue[j]
    if (e > n) return false
    for (let c = i; c < e; c++) if (line[c] === 2) return false
    return e === n || line[e] !== 1
  }
  if (!fits(0, 0)) return null
  const can = Array.from({ length: n }, () => 0)
  const seen = new Uint8Array((n + 2) * (k + 1))
  const walk = (i: number, j: number): void => {
    if (i > n) i = n
    const key = i * (k + 1) + j
    if (seen[key]) return
    seen[key] = 1
    if (j === k) {
      for (let c = i; c < n; c++) can[c] |= 2
      return
    }
    if (i < n && line[i] !== 1 && fits(i + 1, j)) (can[i] |= 2), walk(i + 1, j)
    if (place(i, j) && fits(i + clue[j] + 1, j + 1)) {
      for (let c = i; c < i + clue[j]; c++) can[c] |= 1
      if (i + clue[j] < n) can[i + clue[j]] |= 2
      walk(i + clue[j] + 1, j + 1)
    }
  }
  walk(0, 0)
  return can.map((c) => (c === 3 ? 0 : c))
}

function solveByLines(w: number, h: number, c: C): number[] {
  const v = new Array<number>(w * h).fill(0)
  const lines = [...rowsOf(w, h).map((l, i) => ({ l, clue: c.rows[i] })), ...colsOf(w, h).map((l, i) => ({ l, clue: c.cols[i] }))]
  const todo = new Set(lines.map((_, i) => i))
  while (todo.size) {
    const i = todo.values().next().value!
    todo.delete(i)
    const { l, clue } = lines[i]
    const r = solveLine(clue, l.map((s) => v[s]))
    if (!r) break
    r.forEach((x, j) => {
      if (!x || v[l[j]]) return
      v[l[j]] = x
      todo.add(i < h ? h + j : j)
    })
  }
  return v
}

/** A blobby random picture, so the result looks like something. */
function picture(w: number, h: number, rng: Rng, rough: number): boolean[] {
  let px = Array.from({ length: w * h }, () => rng.chance(0.55))
  const mirror = rng.chance(0.3)
  for (let pass = 0; pass < 1; pass++)
    px = px.map((on, i) => {
      const ns = near8(w, h, i)
      const share = ns.filter((j) => px[j]).length / ns.length
      return rng.chance(rough) ? on : share > 0.52 || (on && share > 0.42)
    })
  if (mirror) px = px.map((on, i) => (i % w < w / 2 ? on : px[i - (i % w) + (w - 1 - (i % w))]))
  return px
}

const clues = (w: number, h: number, on: (c: number) => boolean): C => ({ rows: rowsOf(w, h).map((l) => runs(l, on)), cols: colsOf(w, h).map((l) => runs(l, on)) })

function model(w: number, h: number, c: C, px: readonly boolean[], rng: Rng): Model {
  const sat = new Sat(rng)
  const x = sat.newVars(w * h)
  const line = (l: number[], clue: number[]): void => {
    const pat: number[] = []
    clue.forEach((r, i) => {
      if (i) pat.push(0)
      for (let k = 0; k < r; k++) pat.push(1)
    })
    const L = pat.length
    machine<number>(sat, l.map((s) => [-x[s], x[s]]), 0, (st, on, i) => {
      if (L - st > l.length - i) return null
      if (on) return st < L && pat[st] === 1 ? st + 1 : null
      if (st === 0 || st === L || pat[st - 1] === 0) return st
      return pat[st] === 0 ? st + 1 : null
    }, (st) => st === L)
  }
  rowsOf(w, h).forEach((l, i) => line(l, c.rows[i]))
  colsOf(w, h).forEach((l, i) => line(l, c.cols[i]))
  return { sat, answer: px.map((on, i) => (on ? x[i] : -x[i])) }
}

export const nonogram: Def<C> = {
  id: 'nonogram',
  name: 'Nonogram',
  family: 'shade',
  rules: ['The numbers beside each row and column are the lengths of its filled runs, in order.', 'Runs in the same line have at least one empty cell between them.'],
  play: 'Tap to fill a cell, tap again for a dot meaning empty. Drag to paint. Clues fade once a line matches.',
  step: (d) => at([P(5, 5, 0, 0), P(5, 7, 0, 0), P(7, 9, 0, 0), P(10, 10, 0, 0), P(10, 14, 0, 0), P(12, 17, 0, 0), P(15, 20, 0, 0), P(15, 22, 0, 0)], d),
  knot: (k) => at([P(15, 22, 2, 0), P(18, 26, 2, 0), P(20, 28, 2, 0), P(20, 30, 2, 0), P(22, 32, 2, 0), P(25, 35, 2, 0)], k),
  make(p, rng) {
    const { w, h } = p
    const n = w * h
    const px = picture(w, h, rng, p.grade === 2 ? 0.45 : 0.25)
    const on = (c: number): boolean => px[c]
    const full = px.filter(Boolean).length / n
    if (full < 0.35 || full > 0.75) return null
    const pack = (g: number[], grade: 0 | 2) => ({ t: 'nonogram' as const, w, h, a: px.map((o) => (o ? 1 : 2)), g, c: clues(w, h, on), grade })
    if (p.grade === 2) {
      // Settled by proof, not by line logic, so some of it needs reasoning across lines.
      const m = model(w, h, clues(w, h, on), px, rng)
      const g = settle(m, [], m.answer.map((l) => [l]), differsSwitch(m), Math.ceil(n * 0.03), rng)
      return g && pack(g, 2)
    }
    for (let i = 0; i < 400; i++) {
      const stuck = solveByLines(w, h, clues(w, h, on)).flatMap((v, s) => (v ? [] : [s]))
      if (!stuck.length) return pack([], 0)
      px[rng.pick(stuck)] = rng.chance(0.6)
      const s = rng.pick(stuck)
      px[s] = !px[s]
    }
    return null
  },
  check(p, v) {
    const c = clues(p.w, p.h, (s) => v[s] === 1)
    return JSON.stringify(c) === JSON.stringify(p.c)
  },
  blank: 2,
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds(p) {
    return [-Math.max(...p.c.rows.map((r) => r.length), 1) * 0.55 - 0.25, -Math.max(...p.c.cols.map((r) => r.length), 1) * 0.62 - 0.2, p.w, p.h]
  },
  draw(pen, p, view) {
    const { w, h } = p
    const { pal } = pen
    for (let s = 0; s < w * h; s++) shadeCell(pen, s, s % w, Math.floor(s / w), view)
    const major = w > 5 || h > 5 ? 5 : 0
    grid(pen, w, h, major)
    if (pen.mini && pen.s < 9) return
    const on = (s: number): boolean => view.v[s] === 1
    const same = (x: number[], y: number[]): boolean => x.length === y.length && x.every((n, i) => n === y[i])
    const size = 0.5
    const [x0, y0] = nonogram.bounds(p)
    // Zoomed in, the clues ride along the edge of the screen on a strip of paper.
    const dx = Math.max(0, (view.corner?.[0] ?? x0) - x0)
    const dy = Math.max(0, (view.corner?.[1] ?? y0) - y0)
    const text = (x: number, y: number, n: number | string, col: string): void => pen.text(x, y, String(n), size, col, 650)
    if (dy) pen.fill(x0 + dx - 1, y0 + dy - 1, w - x0 + 2, 1 - y0, pal.paper)
    colsOf(w, h).forEach((l, x) => {
      const clue = p.c.cols[x]
      const col = same(runs(l, on), clue) ? pal.faint : pal.ink
      if (!clue.length) text(x + 0.5, dy - 0.35, 0, col)
      clue.forEach((n, i) => text(x + 0.5, dy - 0.35 - (clue.length - 1 - i) * 0.62, n, col))
    })
    if (dy) pen.line(0, dy, w, dy, pal.ink, 0.05)
    if (dx) pen.fill(x0 + dx - 1, y0 + dy - 1, 1 - x0, h - y0 + 2, pal.paper)
    rowsOf(w, h).forEach((l, y) => {
      const clue = p.c.rows[y]
      const col = same(runs(l, on), clue) ? pal.faint : pal.ink
      if (!clue.length) text(dx - 0.35, y + 0.53, 0, col)
      clue.forEach((n, i) => text(dx - 0.35 - (clue.length - 1 - i) * 0.55, y + 0.53, n, col))
    })
    if (dx) pen.line(dx, 0, dx, h, pal.ink, 0.05)
    if (dy) pen.fill(x0 + dx - 1, y0 + dy - 1, 1 - x0, 1 - y0, pal.paper)
  },
  sticky: true,
  input: paint(['Fill', 'Dot']),
}
