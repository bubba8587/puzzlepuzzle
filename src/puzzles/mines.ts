// dte:B6 sixFamilies, dte:B9 neverPunished
import { exactly } from '../engine/rules'
import { Sat } from '../engine/sat'
import type { Rng } from '../engine/rng'
import { near8 } from './kit'
import { at, P, type Board, type Def, type Params, type Pen, type Puzzle, type TypeId, type View } from './types'

/** Mines around each cell, -1 on a mine. Slot values: 1 opened, 2 flagged. */
type C = { n: number[] }
type Near = (w: number, h: number, i: number) => number[]

/** Neighbours on a field of hexagons laid out in rows, odd rows pushed right by half. */
export const near6: Near = (w, h, i) => {
  const x = i % w
  const y = (i / w) | 0
  const s = y & 1
  const out: number[] = []
  for (const [a, b] of [[x - 1, y], [x + 1, y], [x - 1 + s, y - 1], [x + s, y - 1], [x - 1 + s, y + 1], [x + s, y + 1]]) if (a >= 0 && b >= 0 && a < w && b < h) out.push(b * w + a)
  return out
}

/** Open a cell and everything that follows from zeros. */
function flood(w: number, h: number, near: Near, n: readonly number[], from: number, open: (i: number) => boolean, set: (i: number) => void): void {
  const todo = [from]
  while (todo.length) {
    const i = todo.pop()!
    if (open(i) || n[i] < 0) continue
    set(i)
    if (n[i] === 0) for (const j of near(w, h, i)) if (!open(j)) todo.push(j)
  }
}

function make(t: TypeId, near: Near, p: Params, rng: Rng): Puzzle<C> | null {
  const { w, h } = p
  const cells = w * h
  const mine = new Array<boolean>(cells).fill(false)
  const start = Math.floor(h / 2) * w + Math.floor(w / 2) + rng.range(-1, 1)
  const calm = new Set([start, ...near(w, h, start)])
  let left = Math.round(cells * (p.x ?? 0.16))
  for (const i of rng.shuffle(mine.map((_, i) => i))) if (left > 0 && !calm.has(i)) (mine[i] = true), left--
  const n = mine.map((m, i) => (m ? -1 : near(w, h, i).filter((j) => mine[j]).length))
  const opened = new Uint8Array(cells)
  const known = new Uint8Array(cells)
  const s = new Sat(rng)
  const x = s.newVars(cells)
  const reveal = (i: number): void =>
    flood(w, h, near, n, i, (j) => opened[j] === 1, (j) => {
      opened[j] = 1
      s.add([-x[j]])
      exactly(s, near(w, h, j).map((k) => x[k]), n[j])
    })
  const g = new Set<number>()
  const give = (i: number): void => {
    const before = opened.slice()
    reveal(i)
    opened.forEach((o, j) => o && !before[j] && g.add(j))
  }
  give(start)
  let deepest: 0 | 1 | 2 = 0
  let gifts = 0
  const open = (): number => mine.findIndex((m, i) => !m && !opened[i])
  while (open() >= 0) {
    const rim = mine.flatMap((_, i) => (!opened[i] && !known[i] && near(w, h, i).some((j) => opened[j]) ? [i] : []))
    const find = (depth: 0 | 1 | 2): number[] => {
      s.assume([])
      const hit = rim.filter((i) => (depth === 0 ? s.value(x[i]) !== 0 : depth === 1 ? !s.probe(mine[i] ? -x[i] : x[i]) : false))
      s.release()
      return depth === 2 ? rim.filter((i) => s.solve([mine[i] ? -x[i] : x[i]], 4000) === false) : hit
    }
    let hit: number[] = []
    for (const depth of [0, 1, 2] as const) {
      if (depth > p.grade) break
      hit = find(depth)
      if (hit.length) {
        deepest = Math.max(deepest, depth) as 0 | 1 | 2
        break
      }
    }
    if (!hit.length) {
      // Nothing can be proven from here, so the field opens a cell for free.
      if (++gifts > Math.max(1, cells * 0.02)) return null
      const safe = rim.filter((i) => !mine[i])
      give(safe.length ? rng.pick(safe) : open())
      continue
    }
    for (const i of hit) {
      if (mine[i]) (known[i] = 1), s.add([x[i]])
      else reveal(i)
    }
  }
  if (g.size > cells * 0.45) return null
  return { t, w, h, a: mine.map((m) => (m ? 2 : 1)), g: [...g], c: { n }, grade: deepest }
}

const check = (p: Puzzle<C>, v: ArrayLike<number>): boolean => p.c.n.every((n, i) => (n < 0 ? v[i] !== 1 : v[i] === 1))

function tap(b: Board, i: number, second: boolean, near: Near): void {
  const { w, h } = b.p
  const n = (b.p.c as C).n
  if (i < 0) return
  const openUp = (j: number): void => {
    if (n[j] < 0) return b.slip(j)
    flood(w, h, near, n, j, (k) => b.v[k] === 1, (k) => b.put(k, 1))
  }
  if (b.v[i] === 1) {
    // Tapping a finished number opens the rest of its neighbours.
    const ns = near(w, h, i)
    if (ns.filter((j) => b.v[j] === 2).length === n[i]) for (const j of ns) if (!b.v[j]) openUp(j)
    return
  }
  if (b.locked(i)) return
  if (second) b.put(i, b.v[i] === 2 ? 0 : 2)
  else if (b.v[i] === 0) openUp(i)
}

const tone = (pen: Pen, k: number): string => (k >= 4 ? pen.pal.bad : k === 3 ? pen.pal.ink : k === 2 ? pen.spot : pen.pal.soft)

function drawFlag(pen: Pen, x: number, y: number, col: string): void {
  pen.line(x - 0.14, y - 0.28, x - 0.14, y + 0.3, col, 0.07)
  pen.poly([[x - 0.12, y - 0.3], [x + 0.26, y - 0.13], [x - 0.12, y + 0.05]], col)
}

const shared = {
  rules: ['Open every cell that has no mine.', 'A number says how many mines touch that cell.', 'There is always a cell you can work out. You never have to guess.'],
  play: 'Tap to open. Hold, or switch to Flag, to mark a mine. Tap a number whose mines are all flagged to open the rest around it.',
  check,
  blank: 2,
}

export const mines: Def<C> = {
  ...shared,
  id: 'mines',
  name: 'Minesweeper',
  family: 'probe',
  step: (d) => at([P(6, 7, 0, 0, 0.12), P(7, 9, 0, 0, 0.14), P(8, 11, 0, 0, 0.16), P(9, 13, 1, 0, 0.17), P(10, 15, 1, 0, 0.18), P(11, 17, 1, 0, 0.19), P(12, 19, 2, 0, 0.2), P(14, 22, 2, 0, 0.205)], d),
  knot: (k) => at([P(14, 21, 2, 0, 0.21), P(16, 24, 2, 0, 0.215), P(18, 27, 2, 0, 0.215), P(20, 30, 2, 0, 0.22), P(22, 32, 2, 0, 0.22)], k),
  make: (p, rng) => make('mines', near8, p, rng),
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    for (let i = 0; i < p.a.length; i++) {
      const x = i % p.w
      const y = Math.floor(i / p.w)
      face(pen, p, view, i, x + 0.5, y + 0.5, () => pen.fill(x + 0.05, y + 0.05, 0.9, 0.9, pen.tint(pen.spot, 0.3), 0.14))
    }
    pen.box(0, 0, p.w, p.h, pen.pal.ink, pen.mini ? 0.1 : 0.07)
  },
  input: {
    drag: 'pan',
    tools: ['Open', 'Flag'],
    tap: (b, x, y, second) => tap(b, x < 0 || y < 0 || x >= b.p.w || y >= b.p.h ? -1 : Math.floor(y) * b.p.w + Math.floor(x), second, near8),
  },
}

function face(pen: Pen, p: Puzzle<C>, view: View, i: number, x: number, y: number, cover: () => void): void {
  const { pal } = pen
  const v = view.v[i]
  if (v !== 1) cover()
  if (view.lock[i] === 2) pen.disc(x, y, 0.42, pen.tint(pal.marker, 0.75))
  if (v === 1 && p.c.n[i] > 0) pen.text(x, y + 0.03, String(p.c.n[i]), 0.56, tone(pen, p.c.n[i]), 700)
  if (v === 2) drawFlag(pen, x, y, view.bad.has(i) ? pal.bad : pal.ink)
}

const ROW = 0.866
const centre = (w: number, s: number): [number, number] => {
  const y = Math.floor(s / w)
  return [(s % w) + 0.5 + (y & 1 ? 0.5 : 0), y * ROW + 0.58]
}
const hexagon = (x: number, y: number, r: number): [number, number][] =>
  Array.from({ length: 6 }, (_, k) => [x + r * Math.sin((k * Math.PI) / 3), y - r * Math.cos((k * Math.PI) / 3)])

export const hexmines: Def<C> = {
  ...shared,
  id: 'hexmines',
  name: 'Hex Sweeper',
  family: 'probe',
  rules: ['Open every hexagon that has no mine.', 'A number says how many mines touch that hexagon. It has at most six neighbours.', 'There is always a cell you can work out. You never have to guess.'],
  step: (d) => at([P(5, 7, 0, 0, 0.14), P(6, 9, 0, 0, 0.17), P(7, 11, 0, 0, 0.2), P(8, 13, 1, 0, 0.21), P(9, 15, 1, 0, 0.23), P(10, 17, 1, 0, 0.24), P(11, 19, 2, 0, 0.25), P(12, 21, 2, 0, 0.26)], d),
  knot: (k) => at([P(13, 22, 2, 0, 0.26), P(15, 25, 2, 0, 0.265), P(16, 28, 2, 0, 0.27), P(18, 31, 2, 0, 0.27), P(20, 34, 2, 0, 0.27)], k),
  make: (p, rng) => make('hexmines', near6, p, rng),
  where: (p, s) => centre(p.w, s),
  bounds: (p) => [0, 0, p.w + 0.5, (p.h - 1) * ROW + 1.16],
  draw(pen, p, view) {
    for (let i = 0; i < p.a.length; i++) {
      const [x, y] = centre(p.w, i)
      pen.poly(hexagon(x, y, 0.577), null, pen.pal.faint, pen.mini ? 0.06 : 0.03)
      face(pen, p, view, i, x, y, () => pen.poly(hexagon(x, y, 0.51), pen.tint(pen.spot, 0.3)))
    }
  },
  input: {
    drag: 'pan',
    tools: ['Open', 'Flag'],
    tap(b, x, y, second) {
      let best = -1
      let d = 0.6
      for (let i = 0; i < b.p.a.length; i++) {
        const [cx, cy] = centre(b.p.w, i)
        const q = Math.hypot(cx - x, cy - y)
        if (q < d) (d = q), (best = i)
      }
      tap(b, best, second, near6)
    },
  },
}
