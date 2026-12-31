// dte:B6 sixFamilies
import { differsSwitch, gradeOf, trim, type Model } from '../engine/forge'
import { atMostOne } from '../engine/rules'
import type { Rng } from '../engine/rng'
import { type Lit, Sat } from '../engine/sat'
import { digitCell, digitInput, near4, patches } from './kit'
import { at, P, type Def } from './types'

type C = { max: number }

/** Cut the grid into groups so no two touching groups have the same size. */
function carve(w: number, h: number, max: number, rng: Rng): number[] | null {
  const n = w * h
  const id = Array.from({ length: n }, (_, i) => i)
  const members = new Map(id.map((i) => [i, [i]]))
  const near = (i: number): number[] => near4(w, h, i)
  const join = (a: number, b: number): void => {
    for (const c of members.get(b)!) (id[c] = a), members.get(a)!.push(c)
    members.delete(b)
  }
  const target = (): number => rng.pick([2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9].filter((t) => t <= max))
  for (const i of rng.shuffle(id.slice())) {
    const want = target()
    for (let guard = 0; guard < 12 && members.get(id[i])!.length < want; guard++) {
      const mine = members.get(id[i])!
      const opts = [...new Set(mine.flatMap(near).map((c) => id[c]))].filter((o) => o !== id[i] && members.get(o)!.length + mine.length <= max && members.get(o)!.length <= 2)
      if (!opts.length) break
      join(id[i], rng.pick(opts))
    }
  }
  for (let guard = 0; guard < n * 4; guard++) {
    const clash: [number, number][] = []
    for (let i = 0; i < n; i++) for (const j of near(i)) if (id[i] < id[j] && members.get(id[i])!.length === members.get(id[j])!.length) clash.push([i, j])
    if (!clash.length) return id.map((g) => members.get(g)!.length)
    const [i, j] = rng.pick(clash)
    const size = members.get(id[i])!.length
    if (size * 2 <= max) {
      join(id[i], id[j])
      continue
    }
    // Too big to merge: hand one border cell over instead.
    const [from, to] = rng.chance(0.5) ? [i, j] : [j, i]
    const old = id[from]
    const left = members.get(old)!.filter((c) => c !== from)
    if (size + 1 > max || !left.length) return null
    const set = new Set(left)
    if (patches(n, near, (c) => set.has(c)).length > 1) continue
    members.set(old, left)
    id[from] = id[to]
    members.get(id[to])!.push(from)
    if (old === from) {
      // The group was named after the cell that left; rename it.
      const name = left[0]
      members.delete(old)
      if (members.has(name)) return null
      members.set(name, left)
      for (const c of left) id[c] = name
    }
  }
  return null
}

export const fillomino: Def<C> = {
  id: 'fillomino',
  name: 'Fillomino',
  family: 'carve',
  rules: ['Fill the grid with numbers so each number sits in a connected group of exactly that many matching cells.', 'So a 3 always belongs to a group of three 3s, and two groups of the same size never touch side to side.'],
  play: 'Tap a cell, then a number. Borders appear as groups take shape.',
  step: (d) => at([P(4, 4, 0, 0.35, 5), P(5, 5, 0, 0.3, 6), P(5, 7, 0, 0.2, 6), P(6, 8, 1, 0.15, 7), P(7, 9, 1, 0.1, 7), P(8, 10, 1, 0, 8), P(9, 12, 1, 0, 8), P(10, 14, 1, 0, 9)], d),
  make(p, rng) {
    const { w, h } = p
    const n = w * h
    const max = p.x ?? 7
    const a = carve(w, h, max, rng)
    if (!a || a.filter((v) => v === 1).length > n * 0.1) return null
    const s = new Sat(rng)
    const X = (c: number, v: number): Lit => c * max + v
    s.newVars(n * max)
    const near = (i: number): number[] => near4(w, h, i)
    for (let c = 0; c < n; c++) {
      const xs = Array.from({ length: max }, (_, v) => X(c, v + 1))
      s.add(xs)
      atMostOne(s, xs)
      for (const j of near(c)) if (c < j) s.add([-X(c, 1), -X(j, 1)])
      for (let v = 2; v <= max; v++) s.add([-X(c, v), ...near(c).map((j) => X(j, v))])
      atMostOne(s, near(c).map((j) => X(j, 2)), X(c, 2))
    }
    // A group of v's that is too big, exactly full, or stuck too small.
    const look = (yes: (l: Lit) => boolean, no: (l: Lit) => boolean): Lit[][] => {
      const out: Lit[][] = []
      for (let v = 2; v <= max; v++)
        for (const set of patches(n, near, (c) => yes(X(c, v)))) {
          const all = set.map((c) => -X(c, v))
          if (set.length > v) {
            // The first v+1 cells of the walk are connected, and already too many.
            out.push(all.slice(0, v + 1))
            continue
          }
          const own = new Set(set)
          const rim = [...new Set(set.flatMap(near))].filter((c) => !own.has(c))
          if (set.length === v) {
            for (const c of rim) if (!no(X(c, v))) out.push([...all, -X(c, v)])
          } else if (rim.filter((c) => !no(X(c, v))).length <= 1) out.push([...all, ...rim.map((c) => X(c, v))])
          else {
            // Everything it could still grow into is too small.
            const reach = new Set(set)
            const todo = [...set]
            while (todo.length && reach.size < v) for (const c of near(todo.pop()!)) if (!reach.has(c) && !no(X(c, v))) reach.add(c), todo.push(c)
            if (reach.size < v) {
              const wall = [...new Set([...reach].flatMap(near))].filter((c) => !reach.has(c))
              out.push([-X(set[0], v), ...wall.map((c) => X(c, v))])
            }
          }
        }
      return out
    }
    const m: Model = {
      sat: s,
      answer: a.map((v, c) => X(c, v)),
      lazy: (on) => look(on, (l) => !on(l)),
      infer: (val) => look((l) => val(l) === 1, (l) => val(l) === -1),
    }
    const g = trim(m, [], m.answer, differsSwitch(m), rng, { grade: p.grade, spare: p.spare })
    return { t: 'fillomino', w, h, a, g, c: { max }, grade: gradeOf(m, g.map((i) => m.answer[i])) }
  },
  check(p, v) {
    const near = (i: number): number[] => near4(p.w, p.h, i)
    return p.a.every((_, i) => v[i] > 0) && patches(p.a.length, near, () => true, (i, j) => v[i] === v[j]).every((s) => s.length === v[s[0]])
  },
  faults(p, v) {
    const near = (i: number): number[] => near4(p.w, p.h, i)
    return patches(p.a.length, near, (i) => v[i] > 0, (i, j) => v[i] === v[j]).flatMap((s) => {
      const k = v[s[0]]
      const stuck = s.length < k && !s.some((c) => near(c).some((j) => !v[j]))
      return s.length > k || stuck ? s : []
    })
  },
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  digits: (p) => p.c.max,
  draw(pen, p, view) {
    const { w, h } = p
    const { pal } = pen
    const near = (i: number): number[] => near4(w, h, i)
    for (const s of patches(w * h, near, (i) => view.v[i] > 0, (i, j) => view.v[i] === view.v[j]))
      if (s.length === view.v[s[0]]) for (const c of s) pen.fill(c % w, Math.floor(c / w), 1, 1, pen.tint(pen.spot, 0.08 + (view.v[c] % 4) * 0.06))
    for (let i = 0; i < w * h; i++) digitCell(pen, i, i % w, Math.floor(i / w), view, p.c.max)
    for (let i = 0; i < w * h; i++) {
      const x = i % w
      const y = Math.floor(i / w)
      const side = (j: number): [string, number] => (view.v[i] && view.v[j] && view.v[i] !== view.v[j] ? [pal.ink, 0.07] : [pal.faint, 0.02])
      if (x < w - 1) pen.line(x + 1, y, x + 1, y + 1, ...side(i + 1))
      if (y < h - 1) pen.line(x, y + 1, x + 1, y + 1, ...side(i + w))
    }
    pen.box(0, 0, w, h, pal.ink, pen.mini ? 0.1 : 0.07)
  },
  input: digitInput,
}
