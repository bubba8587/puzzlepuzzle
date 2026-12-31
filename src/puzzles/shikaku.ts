// dte:B6 sixFamilies
import { differsSwitch, gradeOf, secondAnswer, settle, type Model } from '../engine/forge'
import { exactlyOne } from '../engine/rules'
import { Sat } from '../engine/sat'
import { cellAt, grid } from './kit'
import { at, P, type Board, type Def, type Puzzle } from './types'

/** Numbered cells: [cell, area]. Slot i holds the rectangle drawn around number i. */
type C = { num: [number, number][] }
interface Rect {
  x: number
  y: number
  w: number
  h: number
}
const pack = (W: number, H: number, r: Rect): number => 1 + r.x + W * (r.y + H * (r.w - 1 + W * (r.h - 1)))
const unpack = (W: number, H: number, v: number): Rect => {
  let k = v - 1
  const x = k % W
  k = (k - x) / W
  const y = k % H
  k = (k - y) / H
  const w = k % W
  return { x, y, w: w + 1, h: (k - w) / W + 1 }
}
const cellsOf = (W: number, r: Rect): number[] => Array.from({ length: r.w * r.h }, (_, i) => (r.y + Math.floor(i / r.w)) * W + r.x + (i % r.w))
const hits = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const holds = (W: number, r: Rect, c: number): boolean => c % W >= r.x && c % W < r.x + r.w && Math.floor(c / W) >= r.y && Math.floor(c / W) < r.y + r.h

const span = (p: Puzzle, a: number, b: number): Rect => {
  const [ax, ay, bx, by] = [a % p.w, Math.floor(a / p.w), b % p.w, Math.floor(b / p.w)]
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx) + 1, h: Math.abs(ay - by) + 1 }
}
const place = (b: Board, r: Rect): void => {
  const p = b.p as Puzzle<C>
  const inside = p.c.num.flatMap(([c], i) => (holds(p.w, r, c) ? [i] : []))
  if (inside.length !== 1 || b.locked(inside[0])) return
  const over = b.v.flatMap((v, i) => (v && i !== inside[0] && hits(unpack(p.w, p.h, v), r) ? [i] : []))
  if (over.some((i) => b.locked(i))) return
  for (const i of over) b.put(i, 0)
  b.put(inside[0], pack(p.w, p.h, r))
}

export const shikaku: Def<C> = {
  id: 'shikaku',
  name: 'Shikaku',
  family: 'carve',
  rules: ['Cut the whole grid into rectangles.', 'Each rectangle holds exactly one number, and that number is its area.'],
  play: 'Drag from corner to corner to draw a rectangle around a number. Tap a rectangle to remove it.',
  step: (d) => at([P(5, 5, 0, 0, 6), P(6, 7, 0, 0, 8), P(7, 9, 0, 0, 8), P(8, 11, 0, 0, 9), P(9, 13, 0, 0, 10), P(10, 15, 1, 0, 12), P(12, 17, 1, 0, 12), P(13, 20, 1, 0, 14)], d),
  knot: (k) => at([P(14, 20, 2, 0, 16), P(16, 23, 2, 0, 16), P(18, 26, 2, 0, 18), P(20, 29, 2, 0, 20), P(22, 32, 2, 0, 20)], k),
  make(p, rng) {
    const { w, h } = p
    const big = p.x ?? 9
    const used = new Uint8Array(w * h)
    const rects: Rect[] = []
    for (let i = 0; i < w * h; i++) {
      if (used[i]) continue
      const x = i % w
      const y = Math.floor(i / w)
      const opts: Rect[] = []
      for (let rh = 1; y + rh <= h; rh++)
        for (let rw = 1; x + rw <= w && rw * rh <= big; rw++) {
          const r = { x, y, w: rw, h: rh }
          if (cellsOf(w, r).some((c) => used[c])) break
          if (rw * rh > 1) opts.push(r)
        }
      if (!opts.length) return null
      // Lean toward chunky ones; long strips are easy to spot.
      const r = rng.pick(opts.flatMap((o) => (o.w > 1 && o.h > 1 ? [o, o, o] : [o])))
      for (const c of cellsOf(w, r)) used[c] = 1
      rects.push(r)
    }
    const num: C['num'] = rects.map((r) => [rng.pick(cellsOf(w, r)), r.w * r.h])
    const build = (): Model => {
      const s = new Sat(rng)
      const cover: number[][] = Array.from({ length: w * h }, () => [])
      const taken = new Set(num.map(([c]) => c))
      const answer = num.map(([c, area], i) => {
        const [cx, cy] = [c % w, Math.floor(c / w)]
        const vars: number[] = []
        let mine = 0
        for (let rw = 1; rw <= area; rw++) {
          if (area % rw || rw > w || area / rw > h) continue
          const rh = area / rw
          for (let x = Math.max(0, cx - rw + 1); x <= Math.min(cx, w - rw); x++)
            for (let y = Math.max(0, cy - rh + 1); y <= Math.min(cy, h - rh); y++) {
              const r = { x, y, w: rw, h: rh }
              const cells = cellsOf(w, r)
              if (cells.some((q) => q !== c && taken.has(q))) continue
              const v = s.newVar()
              vars.push(v)
              for (const q of cells) cover[q].push(v)
              const t = rects[i]
              if (t.x === x && t.y === y && t.w === rw && t.h === rh) mine = v
            }
        }
        exactlyOne(s, vars)
        return mine
      })
      for (const c of cover) exactlyOne(s, c)
      return { sat: s, answer }
    }
    for (let round = 0; round < 25; round++) {
      const m = build()
      const other = secondAnswer(m, [], differsSwitch(m), 20_000)
      if (other === undefined) return null
      if (other === null) break
      // Move a number whose rectangle the other answer draws differently.
      const i = rng.pick(m.answer.flatMap((l, k) => (other(l) ? [] : [k])))
      num[i][0] = rng.pick(cellsOf(w, rects[i]))
    }
    const m = build()
    const g = settle(m, [], m.answer.map((l) => [l]), differsSwitch(m), Math.max(1, Math.round(rects.length * 0.08)), rng)
    if (!g) return null
    const grade = gradeOf(m, g.map((i) => m.answer[i]))
    if (grade > p.grade) return null
    return { t: 'shikaku', w, h, a: rects.map((r) => pack(w, h, r)), g, c: { num }, grade }
  },
  check(p, v) {
    const cover = new Uint8Array(p.w * p.h)
    return (
      p.c.num.every(([c, area], i) => {
        if (!v[i]) return false
        const r = unpack(p.w, p.h, v[i])
        if (r.w * r.h !== area || !holds(p.w, r, c)) return false
        if (p.c.num.some(([o], j) => j !== i && holds(p.w, r, o))) return false
        return cellsOf(p.w, r).every((q) => !cover[q]++)
      }) && cover.every((x) => x === 1)
    )
  },
  faults: (p, v) =>
    p.c.num.flatMap(([, area], i) => {
      if (!v[i]) return []
      const r = unpack(p.w, p.h, v[i])
      return r.w * r.h !== area ? [i] : []
    }),
  ousts: (p, v, s) => p.c.num.flatMap((_, i) => (i !== s && v[i] && hits(unpack(p.w, p.h, v[i]), unpack(p.w, p.h, v[s])) ? [i] : [])),
  where: (p, s) => [(p.c.num[s][0] % p.w) + 0.5, Math.floor(p.c.num[s][0] / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    const { pal } = pen
    grid(pen, p.w, p.h)
    p.c.num.forEach(([,], i) => {
      const v = view.v[i]
      if (!v) return
      const r = unpack(p.w, p.h, v)
      const col = view.bad.has(i) ? pal.bad : view.lock[i] === 1 ? pal.ink : pen.spot
      const tone = [0.16, 0.26, 0.36][(r.x * 7 + r.y * 13 + r.w) % 3]
      if (view.lock[i] === 2) pen.fill(r.x, r.y, r.w, r.h, pen.tint(pal.marker, 0.55))
      pen.fill(r.x + 0.06, r.y + 0.06, r.w - 0.12, r.h - 0.12, pen.tint(col, tone), 0.12)
      pen.box(r.x + 0.06, r.y + 0.06, r.w - 0.12, r.h - 0.12, col, pen.mini ? 0.12 : 0.08, 0.12)
    })
    p.c.num.forEach(([c, n], i) => pen.text((c % p.w) + 0.5, Math.floor(c / p.w) + 0.53, String(n), n > 9 ? 0.46 : 0.54, view.bad.has(i) ? pal.bad : pal.ink, 700))
    const ghost = view.ghost
    if (ghost) {
      pen.fill(ghost.x, ghost.y, ghost.w, ghost.h, pen.tint(pen.spot, 0.18))
      pen.box(ghost.x + 0.05, ghost.y + 0.05, ghost.w - 0.1, ghost.h - 0.1, pen.spot, 0.07, 0.1)
      if (ghost.w * ghost.h > 1) pen.text(ghost.x + ghost.w / 2, ghost.y + ghost.h / 2, String(ghost.w * ghost.h), Math.min(1.1, Math.min(ghost.w, ghost.h) * 0.8), pen.tint(pen.spot, 0.9), 750)
    }
  },
  input: {
    drag: 'act',
    down(b, x, y) {
      const c = cellAt(b.p, x, y)
      b.mem = c < 0 ? null : { a: c, c, ghost: null }
    },
    move(b, x, y) {
      if (!b.mem) return
      const cx = Math.max(0, Math.min(b.p.w - 1, Math.floor(x)))
      const cy = Math.max(0, Math.min(b.p.h - 1, Math.floor(y)))
      b.mem.c = cy * b.p.w + cx
      if (b.mem.c !== b.mem.a) b.mem.moved = true
      if (b.mem.moved) b.mem.ghost = span(b.p, b.mem.a, b.mem.c)
    },
    up(b) {
      const m = b.mem
      if (!m) return
      const { w, h } = b.p
      if (m.moved) place(b, span(b.p, m.a, m.c))
      else {
        const i = b.v.findIndex((v) => v && holds(w, unpack(w, h, v), m.a))
        if (i >= 0 && !b.locked(i)) b.put(i, 0)
      }
      b.mem = null
    },
  },
}
