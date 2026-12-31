// dte:B6 sixFamilies
import { differsSwitch, gradeOf, settle, type Model } from '../engine/forge'
import { exactly } from '../engine/rules'
import { type Lit, Sat } from '../engine/sat'
import { patches } from './kit'
import { at, P, type Board, type Def } from './types'

interface C {
  /** Islands: x, y, and how many bridges end there. */
  isle: [number, number, number][]
  /** Pairs of islands that see each other. Slots are these, valued 0, 1 or 2 bridges. */
  link: [number, number][]
}

const crosses = (c: C, i: number, j: number): boolean => {
  const [a, b] = c.link[i].map((k) => c.isle[k])
  const [d, e] = c.link[j].map((k) => c.isle[k])
  const flatI = a[1] === b[1]
  if (flatI === (d[1] === e[1])) return false
  const [h1, h2, v1, v2] = flatI ? [a, b, d, e] : [d, e, a, b]
  return v1[0] > h1[0] && v1[0] < h2[0] && h1[1] > v1[1] && h1[1] < v2[1]
}

function sightlines(w: number, h: number, isle: C['isle']): C['link'] {
  const at = new Map(isle.map(([x, y], i) => [y * w + x, i]))
  const out: C['link'] = []
  isle.forEach(([x, y], i) => {
    for (let k = x + 1; k < w; k++) if (at.has(y * w + k)) { out.push([i, at.get(y * w + k)!]); break }
    for (let k = y + 1; k < h; k++) if (at.has(k * w + x)) { out.push([i, at.get(k * w + x)!]); break }
  })
  return out
}

const near = (c: C, on: (l: number) => boolean) => (i: number): number[] => c.link.flatMap(([a, b], l) => (!on(l) ? [] : a === i ? [b] : b === i ? [a] : []))
const sum = (c: C, v: ArrayLike<number>, i: number): number => c.link.reduce((t, [a, b], l) => t + (a === i || b === i ? Math.max(0, v[l] % 3) : 0), 0)

function linkAt(b: Board, x: number, y: number): number {
  const c = b.p.c as C
  let best = -1
  let d = 0.55
  c.link.forEach(([i, j], l) => {
    const [x1, y1] = c.isle[i]
    const [x2, y2] = c.isle[j]
    const px = Math.max(x1 + 0.35, Math.min(x2 - 0.35, x - 0.5))
    const py = Math.max(y1 + 0.35, Math.min(y2 - 0.35, y - 0.5))
    const dist = y1 === y2 ? Math.hypot(x - 0.5 - px, y - 0.5 - y1) : Math.hypot(x - 0.5 - x1, y - 0.5 - py)
    // Something already drawn there wins over an empty gap it crosses.
    const bias = b.v[l] ? 0.15 : 0
    if (dist - bias < d) (d = dist - bias), (best = l)
  })
  return best
}
const isleAt = (c: C, x: number, y: number): number => c.isle.findIndex(([ix, iy]) => Math.hypot(ix + 0.5 - x, iy + 0.5 - y) < 0.55)
const cycle = (b: Board, l: number): void => {
  if (l < 0 || b.locked(l)) return
  const c = b.p.c as C
  const v = (b.v[l] + 1) % 3
  if (v === 1 && c.link.some((_, k) => k !== l && b.v[k] && crosses(c, k, l))) return
  b.put(l, v)
}

export const bridges: Def<C> = {
  id: 'bridges',
  name: 'Bridges',
  family: 'lines',
  rules: ['Connect every island into one network with straight bridges.', 'The number on an island is how many bridges end there. Two islands share at most two.', 'Bridges never cross each other.'],
  play: 'Swipe from an island toward another to add a bridge, or tap the gap between them. A third tap clears it.',
  step: (d) => at([P(5, 5, 0, 0.3), P(6, 6, 0, 0.25), P(7, 8, 0, 0.2), P(7, 10, 0, 0), P(8, 12, 1, 0), P(9, 13, 1, 0), P(10, 15, 1, 0), P(11, 17, 1, 0)], d),
  knot: (k) => at([P(11, 17, 2, 0), P(13, 20, 2, 0), P(15, 23, 2, 0), P(17, 26, 2, 0), P(18, 28, 2, 0)], k),
  make(p, rng) {
    const { w, h } = p
    const used = new Uint8Array(w * h)
    const pts: [number, number][] = [[rng.int(w), rng.int(h)]]
    const built: [number, number, number][] = []
    used[pts[0][1] * w + pts[0][0]] = 1
    const want = Math.round(w * h * (w < 7 ? 0.27 : 0.24))
    for (let tries = 0; tries < want * 60 && pts.length < want; tries++) {
      const i = rng.int(pts.length)
      const [dx, dy] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]])
      const len = rng.pick([2, 2, 2, 3, 3, 4, 5])
      let [x, y] = pts[i]
      const path: number[] = []
      let ok = true
      for (let k = 1; k <= len && ok; k++) {
        x += dx
        y += dy
        ok = x >= 0 && y >= 0 && x < w && y < h && !used[y * w + x]
        path.push(y * w + x)
      }
      if (!ok) continue
      const end = path[path.length - 1]
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => x + a >= 0 && x + a < w && y + b >= 0 && y + b < h && used[(y + b) * w + x + a] === 1)) continue
      for (const c of path) used[c] = 2
      used[end] = 1
      pts.push([x, y])
      built.push([i, pts.length - 1, rng.chance(0.4) ? 2 : 1])
    }
    if (pts.length < want * 0.7) return null
    const isle: C['isle'] = pts.map(([x, y]) => [x, y, 0])
    const link = sightlines(w, h, isle)
    const c: C = { isle, link }
    const a = link.map(([i, j]) => built.find(([x, y]) => (x === i && y === j) || (x === j && y === i))?.[2] ?? 0)
    // Close some rings so the network is not just a tree.
    for (const l of rng.shuffle(link.map((_, i) => i))) if (!a[l] && rng.chance(0.35) && !link.some((_, k) => a[k] && crosses(c, k, l))) a[l] = rng.chance(0.3) ? 2 : 1
    isle.forEach((is, i) => (is[2] = sum(c, a, i)))
    const s = new Sat(rng)
    const one = s.newVars(link.length)
    const two = s.newVars(link.length)
    link.forEach((_, l) => s.add([-two[l], one[l]]))
    for (let i = 0; i < link.length; i++) for (let j = 0; j < i; j++) if (crosses(c, i, j)) s.add([-one[i], -one[j]])
    const ends = isle.map((_, i) => link.flatMap(([x, y], l) => (x === i || y === i ? [l] : [])))
    isle.forEach((is, i) => exactly(s, ends[i].flatMap((l) => [one[l], two[l]]), is[2]))
    if (isle.length > 2)
      link.forEach(([i, j], l) => {
        if (isle[i][2] === 1 && isle[j][2] === 1) s.add([-one[l]])
        if (isle[i][2] === 2 && isle[j][2] === 2) s.add([-two[l]])
      })
    const leaving = (set: number[]): Lit[] => {
      const inSet = new Set(set)
      return link.flatMap(([i, j], l) => (inSet.has(i) !== inSet.has(j) ? [one[l]] : []))
    }
    const groups = (on: (l: number) => boolean): number[][] => patches(isle.length, near(c, on), () => true)
    const pieces = link.map((_, l) => (a[l] === 2 ? [two[l]] : a[l] === 1 ? [one[l], -two[l]] : [-one[l]]))
    const m: Model = {
      sat: s,
      answer: pieces.flat(),
      lazy(on) {
        const gs = groups((l) => on(one[l]))
        return gs.length > 1 ? gs.map(leaving) : []
      },
      infer(val) {
        const gs = groups((l) => val(one[l]) === 1)
        if (gs.length < 2) return []
        return gs.map(leaving).filter((ls) => ls.every((l) => val(l) !== 1) && ls.filter((l) => val(l) === 0).length <= 1)
      },
    }
    const g = settle(m, [], pieces, differsSwitch(m), Math.max(1, Math.round(link.length * 0.05)), rng)
    if (!g) return null
    const extra = rng.shuffle(link.map((_, l) => l).filter((l) => !g.includes(l) && a[l])).slice(0, Math.round(link.length * p.spare * 0.2))
    const all = [...g, ...extra]
    const grade = gradeOf(m, all.flatMap((l) => pieces[l]))
    if (grade > p.grade) return null
    return { t: 'bridges', w, h, a, g: all, c, grade }
  },
  check(p, v) {
    const c = p.c
    if (!c.isle.every((is, i) => sum(c, v, i) === is[2])) return false
    for (let i = 0; i < c.link.length; i++) for (let j = 0; j < i; j++) if (v[i] && v[j] && crosses(c, i, j)) return false
    return patches(c.isle.length, near(c, (l) => v[l] > 0), () => true).length === 1
  },
  faults(p, v) {
    const c = p.c
    return c.isle.flatMap((is, i) => (sum(c, v, i) > is[2] ? c.link.flatMap(([a, b], l) => (v[l] && (a === i || b === i) ? [l] : [])) : []))
  },
  blank: 0,
  where(p, s) {
    const [i, j] = p.c.link[s].map((k) => p.c.isle[k])
    return [(i[0] + j[0]) / 2 + 0.5, (i[1] + j[1]) / 2 + 0.5]
  },
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    const { pal, mini } = pen
    if (!mini) for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) pen.disc(x + 0.5, y + 0.5, 0.035, pal.faint)
    p.c.link.forEach(([i, j], l) => {
      const [x1, y1] = p.c.isle[i]
      const [x2, y2] = p.c.isle[j]
      const flat = y1 === y2
      if (view.lock[l] === 2) pen.line(x1 + 0.5, y1 + 0.5, x2 + 0.5, y2 + 0.5, pen.tint(pal.marker, 0.6), 0.45)
      const v = view.v[l]
      if (!v) return
      const col = view.bad.has(l) ? pal.bad : view.lock[l] === 1 ? pal.ink : pen.spot
      for (const o of v === 2 ? [-0.1, 0.1] : [0]) pen.line(x1 + 0.5 + (flat ? 0 : o), y1 + 0.5 + (flat ? o : 0), x2 + 0.5 + (flat ? 0 : o), y2 + 0.5 + (flat ? o : 0), col, mini ? 0.13 : 0.085)
    })
    p.c.isle.forEach(([x, y, n], i) => {
      const s = sum(p.c, view.v, i)
      const done = s === n
      if (done) pen.disc(x + 0.5, y + 0.5, 0.42, pal.raised)
      pen.disc(x + 0.5, y + 0.5, 0.42, done ? pen.tint(pen.spot, 0.22) : pal.raised, s > n ? pal.bad : pal.ink, mini ? 0.09 : 0.055)
      pen.text(x + 0.5, y + 0.53, String(n), 0.5, s > n ? pal.bad : pal.ink, 700)
    })
  },
  input: {
    drag: 'act',
    down(b, x, y) {
      b.mem = { isle: isleAt(b.p.c, x, y), x, y, done: false }
    },
    move(b, x, y) {
      const m = b.mem
      if (!m || m.done || m.isle < 0) return
      const dx = x - m.x
      const dy = y - m.y
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.6) return
      const c = b.p.c as C
      const [ix, iy] = c.isle[m.isle]
      const l = c.link.findIndex(([i, j]) => {
        const o = i === m.isle ? j : j === m.isle ? i : -1
        if (o < 0) return false
        const [ox, oy] = c.isle[o]
        return Math.abs(dx) > Math.abs(dy) ? oy === iy && Math.sign(ox - ix) === Math.sign(dx) : ox === ix && Math.sign(oy - iy) === Math.sign(dy)
      })
      m.done = true
      cycle(b, l)
    },
    up(b) {
      const m = b.mem
      if (m && !m.done && m.isle < 0) cycle(b, linkAt(b, m.x, m.y))
    },
  },
}
