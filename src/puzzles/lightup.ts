// dte:B6 sixFamilies
import { differsSwitch, gradeOf, settle, trim, type Model } from '../engine/forge'
import { exactly } from '../engine/rules'
import { Sat } from '../engine/sat'
import { grid, near4, paint } from './kit'
import { at, P, type Def } from './types'

/** Per cell: -1 open floor, 0 to 4 a numbered wall, 5 a plain wall. */
type C = { wall: number[] }

/** Everything a bulb here would light, itself left out. */
export function beam(w: number, h: number, wall: readonly number[], i: number): number[] {
  const out: number[] = []
  const x = i % w
  const y = (i / w) | 0
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
    for (let a = x + dx, b = y + dy; a >= 0 && b >= 0 && a < w && b < h && wall[b * w + a] < 0; a += dx, b += dy) out.push(b * w + a)
  return out
}

export const lightup: Def<C> = {
  id: 'lightup',
  name: 'Light Up',
  family: 'place',
  rules: ['Place bulbs so every open cell is lit. Light travels in straight lines until it meets a wall.', 'No bulb may shine on another bulb.', 'A numbered wall touches exactly that many bulbs.'],
  play: 'Tap to place a bulb, tap again for a dot meaning no bulb. Drag to paint dots.',
  step: (d) => at([P(5, 5, 0, 0.5), P(6, 7, 0, 0.3), P(7, 9, 0, 0.2), P(8, 10, 0, 0.05), P(9, 12, 1, 0.05), P(10, 14, 1, 0), P(11, 16, 1, 0), P(12, 18, 1, 0)], d),
  knot: (k) => at([P(12, 18, 2, 0), P(14, 21, 2, 0), P(16, 24, 2, 0), P(18, 27, 2, 0), P(20, 30, 2, 0)], k),
  make(p, rng) {
    const { w, h } = p
    const n = w * h
    const wall = new Array<number>(n).fill(-1)
    const share = rng.range(17, 24) / 100
    for (let i = 0; i < Math.ceil(n / 2); i++) if (rng.chance(share)) wall[i] = wall[n - 1 - i] = 5
    const open = wall.flatMap((x, i) => (x < 0 ? [i] : []))
    const see = wall.map((x, i) => (x < 0 ? beam(w, h, wall, i) : []))
    const bulb = new Array<boolean>(n).fill(false)
    const lit = new Uint8Array(n)
    for (const i of rng.shuffle(open.slice())) {
      if (lit[i]) continue
      bulb[i] = true
      lit[i] = 1
      for (const j of see[i]) lit[j] = 1
    }
    const s = new Sat(rng)
    const x = s.newVars(n)
    for (let i = 0; i < n; i++) {
      if (wall[i] >= 0) {
        s.add([-x[i]])
        continue
      }
      s.add([x[i], ...see[i].map((j) => x[j])])
      for (const j of see[i]) if (i < j) s.add([-x[i], -x[j]])
    }
    const posts = wall.flatMap((q, i) => (q >= 0 && near4(w, h, i).some((j) => wall[j] < 0) ? [i] : []))
    const count = (i: number): number => near4(w, h, i).filter((j) => bulb[j]).length
    const marks = posts.map((i) => {
      const g = s.newVar()
      exactly(s, near4(w, h, i).filter((j) => wall[j] < 0).map((j) => x[j]), count(i), g)
      return g
    })
    const m: Model = { sat: s, answer: bulb.map((b, i) => (b ? x[i] : -x[i])) }
    const d = differsSwitch(m)
    const g = settle(m, marks, m.answer.map((l) => [l]), d, Math.ceil(n * 0.03), rng)
    if (!g) return null
    const fixed = g.map((i) => m.answer[i])
    if (p.grade < 2 && gradeOf(m, [...marks, ...fixed]) > p.grade) return null
    const kept = trim(m, fixed, marks, d, rng, p)
    for (const i of kept) wall[posts[i]] = count(posts[i])
    return { t: 'lightup', w, h, a: bulb.map((b) => (b ? 1 : 2)), g: [...g, ...wall.flatMap((q, i) => (q >= 0 ? [i] : []))], c: { wall }, grade: gradeOf(m, [...fixed, ...kept.map((i) => marks[i])]) }
  },
  check(p, v) {
    const on = (i: number): boolean => v[i] === 1
    return p.c.wall.every((q, i) => {
      if (q === 5) return !on(i)
      if (q >= 0) return !on(i) && near4(p.w, p.h, i).filter(on).length === q
      const hit = beam(p.w, p.h, p.c.wall, i).some(on)
      return on(i) ? !hit : hit
    })
  },
  faults(p, v) {
    const on = (i: number): boolean => v[i] === 1
    return p.c.wall.flatMap((q, i) => {
      if (q < 0) return on(i) && beam(p.w, p.h, p.c.wall, i).some(on) ? [i] : []
      if (q === 5) return []
      const near = near4(p.w, p.h, i)
      const bulbs = near.filter(on)
      const free = near.filter((j) => p.c.wall[j] < 0 && v[j] === 0)
      return bulbs.length > q || bulbs.length + free.length < q ? [i, ...(bulbs.length > q ? bulbs : [])] : []
    })
  },
  blank: 2,
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    const { w, h } = p
    const { pal } = pen
    const lit = new Uint8Array(w * h)
    for (let i = 0; i < w * h; i++) if (view.v[i] === 1) for (const j of [i, ...beam(w, h, p.c.wall, i)]) lit[j] = 1
    for (let i = 0; i < w * h; i++) {
      const x = i % w
      const y = (i / w) | 0
      const q = p.c.wall[i]
      if (q >= 0) {
        pen.fill(x, y, 1, 1, view.bad.has(i) ? pal.bad : pal.ink)
        if (q < 5) pen.text(x + 0.5, y + 0.53, String(q), 0.56, pal.paper, 700)
        continue
      }
      if (lit[i]) pen.fill(x, y, 1, 1, pen.tint(pen.spot, 0.22))
      if (view.lock[i] === 2) pen.fill(x, y, 1, 1, pen.tint(pal.marker, 0.55))
      if (view.v[i] === 1) {
        const col = view.bad.has(i) ? pal.bad : view.lock[i] === 1 ? pal.ink : pen.spot
        pen.disc(x + 0.5, y + 0.5, 0.25, col)
        if (!pen.mini)
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4
            pen.line(x + 0.5 + Math.cos(a) * 0.32, y + 0.5 + Math.sin(a) * 0.32, x + 0.5 + Math.cos(a) * 0.4, y + 0.5 + Math.sin(a) * 0.4, col, 0.05)
          }
      } else if (view.v[i] === 2 && !pen.mini) pen.disc(x + 0.5, y + 0.5, 0.08, pal.soft)
    }
    grid(pen, w, h)
  },
  input: paint(['Bulb', 'Dot'], { skip: (p, s) => (p.c as C).wall[s] >= 0, dots: true }),
}
