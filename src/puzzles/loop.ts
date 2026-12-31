// dte:B6 sixFamilies, dte:B4 oneAnswer
import { cuts } from '../engine/connect'
import type { Model } from '../engine/forge'
import type { Rng } from '../engine/rng'
import { type Lit, Sat } from '../engine/sat'
import { lattice, near4, near8, type Lattice } from './kit'

/** A random patch with no holes: its outline is one closed loop. */
export function blob(w: number, h: number, rng: Rng, fullness = 0.62): boolean[] {
  const n = w * h
  const inside = new Array<boolean>(n).fill(false)
  const on = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && inside[y * w + x]
  // Adding a cell is safe when the ring around it changes sides exactly twice.
  const safe = (i: number): boolean => {
    const x = i % w
    const y = (i / w) | 0
    const ring = [on(x, y - 1), on(x + 1, y - 1), on(x + 1, y), on(x + 1, y + 1), on(x, y + 1), on(x - 1, y + 1), on(x - 1, y), on(x - 1, y - 1)]
    let flips = 0
    for (let k = 0; k < 8; k++) if (ring[k] !== ring[(k + 1) & 7]) flips++
    return flips === 2 && (ring[0] || ring[2] || ring[4] || ring[6])
  }
  inside[rng.int(n)] = true
  let size = 1
  const todo = Array.from({ length: n }, (_, i) => i)
  for (let pass = 0; pass < 8 && size < n * fullness; pass++)
    for (const i of rng.shuffle(todo)) {
      if (inside[i] || size >= n * fullness || !safe(i)) continue
      const touch = near4(w, h, i).filter((j) => inside[j]).length
      const crowd = near8(w, h, i).filter((j) => inside[j]).length
      // Prefer thin growth, so the outline wanders.
      if (!rng.chance(touch === 1 ? (crowd <= 2 ? 0.95 : 0.5) : 0.12)) continue
      inside[i] = true
      size++
    }
  return inside
}

/** Edges of the point lattice that separate inside from outside. */
export function outline(l: Lattice, inside: readonly boolean[]): boolean[] {
  return Array.from({ length: l.edges }, (_, e) => {
    const [a, b] = faces(l, e)
    return (a >= 0 && inside[a]) !== (b >= 0 && inside[b])
  })
}

/** The two faces beside an edge; -1 is the outside. */
export function faces(l: Lattice, e: number): [number, number] {
  const [a] = l.ends(e)
  const x = a % l.W
  const y = (a / l.W) | 0
  const w = l.W - 1
  const h = l.H - 1
  const f = (cx: number, cy: number): number => (cx < 0 || cy < 0 || cx >= w || cy >= h ? -1 : cy * w + cx)
  return l.flat(e) ? [f(x, y - 1), f(x, y)] : [f(x - 1, y), f(x, y)]
}

/** One closed loop on a W by H lattice of points, as clauses over the edges. */
export function loopModel(W: number, H: number, edges: readonly boolean[], rng: Rng): { m: Model; e: Lit[] } {
  const l = lattice(W, H)
  const sat = new Sat(rng)
  const e = sat.newVars(l.edges)
  const w = W - 1
  const h = H - 1
  const f = sat.newVars(w * h)
  const out = sat.newVar()
  sat.add([-out])
  const face = (i: number): Lit => (i < 0 ? out : f[i])
  for (let i = 0; i < l.edges; i++) {
    const [p, q] = faces(l, i)
    const [a, b, x] = [face(p), face(q), e[i]]
    sat.add([-x, a, b])
    sat.add([-x, -a, -b])
    sat.add([x, -a, b])
    sat.add([x, a, -b])
  }
  for (let p = 0; p < W * H; p++) {
    const es = l.at(p).map((i) => e[i])
    es.forEach((x, i) => {
      sat.add([-x, ...es.filter((_, j) => j !== i)])
      for (let j = 0; j < i; j++) for (let k = 0; k < j; k++) sat.add([-x, -es[j], -es[k]])
    })
  }
  sat.add(e)
  // Inside is one piece, and so is outside; node w*h stands for everything beyond the border.
  const rim = w * h
  const nearIn = (i: number): number[] => near4(w, h, i)
  const border = Array.from({ length: w * h }, (_, i) => i).filter((i) => i % w === 0 || i % w === w - 1 || i < w || i >= w * (h - 1))
  const nearOut = (i: number): number[] => (i === rim ? border : i % w === 0 || i % w === w - 1 || i < w || i >= w * (h - 1) ? [...near4(w, h, i), rim] : near4(w, h, i))
  const join = (state: (i: number) => number): Lit[][] => [
    ...cuts(w * h, nearIn, state).map((c) => [-f[c.a], -f[c.b], ...c.cut.map((i) => f[i])]),
    ...cuts(w * h + 1, nearOut, (i) => (i === rim ? 1 : -state(i))).map((c) => [
      ...[c.a, c.b].filter((i) => i !== rim).map((i) => f[i]),
      ...c.cut.map((i) => -f[i]),
    ]),
  ]
  const m: Model = {
    sat,
    answer: e.map((x, i) => (edges[i] ? x : -x)),
    lazy: (on) => join((i) => (on(f[i]) ? 1 : -1)),
    infer: (val) => join((i) => val(f[i])),
  }
  return { m, e }
}

/** Do the lines drawn form exactly one closed loop? */
export function oneLoop(l: Lattice, on: (e: number) => boolean): boolean {
  let start = -1
  let total = 0
  for (let e = 0; e < l.edges; e++) if (on(e)) (start = e), total++
  if (start < 0) return false
  let [from, at] = l.ends(start)
  const home = from
  let e = start
  let steps = 1
  while (at !== home) {
    const next = l.at(at).filter((x) => x !== e && on(x))
    if (next.length !== 1 || steps > total) return false
    e = next[0]
    const [a, b] = l.ends(e)
    from = at
    at = a === from ? b : a
    steps++
  }
  return steps === total
}

/** Points where lines branch, given as the edges that meet there. */
export function branches(l: Lattice, on: (e: number) => boolean, cap: (p: number) => number = () => 2): number[] {
  const bad: number[] = []
  for (let p = 0; p < l.W * l.H; p++) {
    const es = l.at(p).filter(on)
    if (es.length > cap(p)) bad.push(...es)
  }
  return bad
}
