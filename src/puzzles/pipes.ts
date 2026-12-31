// dte:B6 sixFamilies
import { differsSwitch, gradeOf, settle, type Model } from '../engine/forge'
import { exactlyOne } from '../engine/rules'
import { type Lit, Sat } from '../engine/sat'
import { cellAt, near4, patches } from './kit'
import { at, P, type Def } from './types'

/** Open sides of each tile as printed: 1 up, 2 right, 4 down, 8 left. A slot holds quarter turns made, 0 to 3. */
type C = { arms: number[] }

const turn = (m: number, k: number): number => ((m << (k & 3)) | (m >> (4 - (k & 3)))) & 15
const STEP = (w: number): number[] => [-w, 1, w, -1]

/** Neighbour on side k, or -1. */
const beside = (w: number, h: number, i: number, k: number): number => {
  const x = i % w
  const y = (i / w) | 0
  if ((k === 0 && y === 0) || (k === 1 && x === w - 1) || (k === 2 && y === h - 1) || (k === 3 && x === 0)) return -1
  return i + STEP(w)[k]
}
const joined = (w: number, h: number, mask: (i: number) => number) => (i: number): number[] =>
  [0, 1, 2, 3].flatMap((k) => {
    const j = beside(w, h, i, k)
    return j >= 0 && mask(i) & (1 << k) && mask(j) & (1 << ((k + 2) & 3)) ? [j] : []
  })

export const pipes: Def<C> = {
  id: 'pipes',
  name: 'Pipes',
  family: 'lines',
  rules: ['Turn the tiles so every pipe connects into one network.', 'No open ends, and no closed rings.'],
  play: 'Tap a tile to turn it. Hold it to pin it in place.',
  step: (d) => at([P(4, 4, 0, 0), P(5, 5, 0, 0), P(5, 7, 0, 0), P(6, 9, 1, 0), P(7, 10, 1, 0), P(8, 12, 1, 0), P(9, 14, 2, 0), P(10, 16, 2, 0)], d),
  knot: (k) => at([P(12, 18, 2, 0), P(14, 21, 2, 0), P(16, 24, 2, 0), P(18, 27, 2, 0), P(20, 30, 2, 0)], k),
  make(p, rng) {
    const { w, h } = p
    const n = w * h
    const real = new Array<number>(n).fill(0)
    const link = (i: number, k: number, on: boolean): void => {
      const j = beside(w, h, i, k)
      const [a, b] = [1 << k, 1 << ((k + 2) & 3)]
      real[i] = on ? real[i] | a : real[i] & ~a
      real[j] = on ? real[j] | b : real[j] & ~b
    }
    const arms = (i: number): number => [0, 1, 2, 3].filter((k) => real[i] & (1 << k)).length
    const seen = new Uint8Array(n)
    const live = [rng.int(n)]
    seen[live[0]] = 1
    while (live.length) {
      const at = rng.chance(0.55) ? live.length - 1 : rng.int(live.length)
      const i = live[at]
      const ks = [0, 1, 2, 3].filter((k) => beside(w, h, i, k) >= 0 && !seen[beside(w, h, i, k)])
      if (!ks.length || arms(i) >= 3) {
        live.splice(at, 1)
        continue
      }
      const k = rng.pick(ks)
      link(i, k, true)
      seen[beside(w, h, i, k)] = 1
      live.push(beside(w, h, i, k))
    }
    // Anything boxed in by three-armed tiles is hooked on anyway.
    for (let guard = 0; guard < n; guard++) {
      const left = seen.findIndex((s, i) => !s && near4(w, h, i).some((j) => seen[j]))
      if (left < 0) break
      const k = [0, 1, 2, 3].find((q) => beside(w, h, left, q) >= 0 && seen[beside(w, h, left, q)])!
      link(left, k, true)
      seen[left] = 1
    }
    const build = (): { m: Model; pieces: Lit[][] } => {
      const s = new Sat(rng)
      const e = new Map<number, Lit>()
      const side = (i: number, k: number): Lit => {
        const j = beside(w, h, i, k)
        if (j < 0) return 0
        const key = Math.min(i, j) * 2 + (k & 1)
        if (!e.has(key)) e.set(key, s.newVar())
        return e.get(key)!
      }
      const pieces: Lit[][] = []
      for (let i = 0; i < n; i++) {
        const ways = [...new Set([0, 1, 2, 3].map((k) => turn(real[i], k)))]
        const o = ways.map(() => s.newVar())
        exactlyOne(s, o)
        ways.forEach((mask, r) => {
          for (let k = 0; k < 4; k++) {
            const l = side(i, k)
            const open = (mask & (1 << k)) !== 0
            if (l) s.add([-o[r], open ? l : -l])
            else if (open) s.add([-o[r]])
          }
        })
        for (let k = 0; k < 4; k++) {
          const l = side(i, k)
          if (!l) continue
          s.add([-l, ...o.filter((_, r) => ways[r] & (1 << k))])
          s.add([l, ...o.filter((_, r) => !(ways[r] & (1 << k)))])
        }
        pieces.push([o[0]])
      }
      const near = (yes: (l: Lit) => boolean) => (i: number): number[] => [0, 1, 2, 3].flatMap((k) => (side(i, k) && yes(side(i, k)) ? [beside(w, h, i, k)] : []))
      const leaving = (set: number[]): Lit[] => {
        const own = new Set(set)
        return set.flatMap((i) => [0, 1, 2, 3].flatMap((k) => (side(i, k) && !own.has(beside(w, h, i, k)) ? [side(i, k)] : [])))
      }
      const m: Model = {
        sat: s,
        answer: pieces.flat(),
        lazy(on) {
          const gs = patches(n, near(on), () => true)
          return gs.length > 1 ? gs.map(leaving) : []
        },
        infer(val) {
          const gs = patches(n, near((l) => val(l) === 1), () => true)
          if (gs.length < 2) return []
          return gs.map(leaving).filter((ls) => ls.every((l) => val(l) !== 1) && ls.filter((l) => val(l) === 0).length <= 1)
        },
      }
      return { m, pieces }
    }
    const { m, pieces } = build()
    const g = settle(m, [], pieces, differsSwitch(m), Math.max(1, Math.round(n * 0.05)), rng)
    if (!g) return null
    const grade = gradeOf(m, g.flatMap((i) => pieces[i]))
    if (grade > p.grade) return null
    const a: number[] = []
    const printed = real.map((mask, i) => {
      const back = g.includes(i) ? 0 : rng.int(4)
      const start = turn(mask, (4 - back) & 3)
      a.push([0, 1, 2, 3].find((k) => turn(start, k) === mask)!)
      return start
    })
    return { t: 'pipes', w, h, a, g, c: { arms: printed }, grade }
  },
  check(p, v) {
    const mask = (i: number): number => turn(p.c.arms[i], v[i])
    for (let i = 0; i < p.a.length; i++)
      for (let k = 0; k < 4; k++) {
        if (!(mask(i) & (1 << k))) continue
        const j = beside(p.w, p.h, i, k)
        if (j < 0 || !(mask(j) & (1 << ((k + 2) & 3)))) return false
      }
    // Joined into one piece with one link fewer than tiles means no rings.
    const links = p.a.reduce((t, _, i) => t + joined(p.w, p.h, mask)(i).length, 0) / 2
    return links === p.a.length - 1 && patches(p.a.length, joined(p.w, p.h, mask), () => true).length === 1
  },
  same: (p, s, v) => turn(p.c.arms[s], v) === turn(p.c.arms[s], p.a[s]),
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    const { pal, mini } = pen
    const { w, h } = p
    const mask = (i: number): number => turn(p.c.arms[i], view.v[i])
    const main = patches(w * h, joined(w, h, mask), () => true).sort((x, y) => y.length - x.length)[0]
    const lit = new Set(main.length > 2 ? main : [])
    for (let i = 0; i < w * h; i++) {
      const x = i % w
      const y = (i / w) | 0
      if (view.lock[i] === 2) pen.fill(x, y, 1, 1, pen.tint(pal.marker, 0.5))
      else if (view.lock[i] === 1 || view.notes[i]) pen.fill(x, y, 1, 1, pen.tint(pal.ink, 0.08))
    }
    for (let x = 1; x < w; x++) pen.line(x, 0, x, h, pal.faint, 0.02)
    for (let y = 1; y < h; y++) pen.line(0, y, w, y, pal.faint, 0.02)
    for (let i = 0; i < w * h; i++) {
      const x = (i % w) + 0.5
      const y = ((i / w) | 0) + 0.5
      const col = lit.has(i) ? pen.spot : pal.ink
      const k = mask(i)
      if (k & 1) pen.line(x, y, x, y - 0.5, col, 0.17)
      if (k & 2) pen.line(x, y, x + 0.5, y, col, 0.17)
      if (k & 4) pen.line(x, y, x, y + 0.5, col, 0.17)
      if (k & 8) pen.line(x, y, x - 0.5, y, col, 0.17)
      if ((k & (k - 1)) === 0) pen.disc(x, y, 0.24, col)
      else pen.disc(x, y, 0.085, col)
    }
    pen.box(0, 0, w, h, pal.ink, mini ? 0.1 : 0.07)
  },
  input: {
    drag: 'pan',
    tap(b, x, y, second) {
      const s = cellAt(b.p, x, y)
      if (s < 0 || b.locked(s)) return
      if (second) b.pin(s)
      else if (!b.pinned(s)) b.put(s, (b.v[s] + 1) & 3)
    },
  },
}
