// dte:B6 sixFamilies
import { differsSwitch, gradeOf, secondAnswer, settle, type Model } from '../engine/forge'
import { exactly } from '../engine/rules'
import type { Rng } from '../engine/rng'
import { Sat } from '../engine/sat'
import { colsOf, near4, near8, paint, patches, rowsOf, wash } from './kit'
import { at, P, type Def, type Pen } from './types'

/** Region per cell, and stars per row, column and region. */
type C = { reg: number[]; k: number }

const regions = (reg: readonly number[], n: number): number[][] => {
  const out: number[][] = Array.from({ length: n }, () => [])
  reg.forEach((r, i) => out[r].push(i))
  return out
}

function base(n: number, k: number, rng: Rng): { s: Sat; x: number[] } {
  const s = new Sat(rng)
  const x = s.newVars(n * n)
  for (const l of [...rowsOf(n, n), ...colsOf(n, n)]) exactly(s, l.map((c) => x[c]), k)
  for (let i = 0; i < n * n; i++) for (const j of near8(n, n, i)) if (i < j) s.add([-x[i], -x[j]])
  return { s, x }
}

/** Regions grown out from the stars, k stars to a region. */
function grow(n: number, k: number, star: readonly boolean[], rng: Rng): number[] | null {
  const reg = new Array<number>(n * n).fill(-1)
  const free = new Set(star.flatMap((s, i) => (s ? [i] : [])))
  let r = 0
  while (free.size) {
    const first = rng.pick([...free])
    free.delete(first)
    reg[first] = r
    const mine = [first]
    for (let q = 1; q < k; q++) {
      // Shortest free path to another star.
      const from = new Map<number, number>()
      const todo = [...mine]
      mine.forEach((c) => from.set(c, -1))
      let hit = -1
      for (let i = 0; i < todo.length && hit < 0; i++)
        for (const j of rng.shuffle(near4(n, n, todo[i]))) {
          if (from.has(j) || reg[j] >= 0) continue
          from.set(j, todo[i])
          if (free.has(j)) {
            hit = j
            break
          }
          todo.push(j)
        }
      if (hit < 0) return null
      free.delete(hit)
      for (let c = hit; reg[c] !== r; c = from.get(c)!) (reg[c] = r), mine.push(c)
    }
    r++
  }
  const weight = Array.from({ length: r }, () => 0.25 + rng.next())
  for (let left = reg.filter((x) => x < 0).length; left > 0; ) {
    const i = rng.int(n * n)
    if (reg[i] >= 0) continue
    const opts = near4(n, n, i).filter((j) => reg[j] >= 0)
    if (!opts.length) continue
    const o = rng.pick(opts)
    if (!rng.chance(weight[reg[o]])) continue
    reg[i] = reg[o]
    left--
  }
  return reg
}

export const stars: Def<C> = {
  id: 'stars',
  name: 'Star Battle',
  family: 'place',
  rules: ['Every row, column and outlined region holds the same number of stars (shown above the grid).', 'Stars never touch, not even at a corner.'],
  play: 'Tap to place a star, tap again for a dot meaning no star. Drag to paint dots.',
  step: (d) => at([P(5, 5, 0, 0, 1), P(6, 6, 1, 0, 1), P(7, 7, 1, 0, 1), P(8, 8, 1, 0, 1), P(9, 9, 1, 0, 1), P(9, 9, 2, 0, 2), P(10, 10, 2, 0, 2), P(11, 11, 2, 0, 2)], d),
  make(p, rng) {
    const n = p.w
    const k = p.x ?? 1
    const seed = base(n, k, rng)
    if (!seed.s.solve([], 20_000)) return null
    const star = seed.x.map((l) => seed.s.model(l))
    const reg = grow(n, k, star, rng)
    if (!reg) return null
    const build = (): Model => {
      const { s, x } = base(n, k, rng)
      for (const r of regions(reg, n)) exactly(s, r.map((c) => x[c]), k)
      return { sat: s, answer: star.map((on, i) => (on ? x[i] : -x[i])) }
    }
    const pieces = (m: Model): number[][] => m.answer.map((l) => [l])
    for (let round = 0; round < 60; round++) {
      const m = build()
      const other = secondAnswer(m, [], differsSwitch(m), 20_000)
      if (other === undefined) return null
      if (other === null) {
        const grade = gradeOf(m, [])
        if (grade > p.grade) return null
        return { t: 'stars', w: n, h: n, a: star.map((s) => (s ? 1 : 2)), g: [], c: { reg, k }, grade }
      }
      // Hand a cell the other answer relies on to a neighbouring region, which breaks that answer.
      const wrong = rng.shuffle(m.answer.flatMap((l, i) => (!star[i] && !other(l) ? [i] : [])))
      let moved = false
      for (const i of wrong) {
        for (const j of rng.shuffle(near4(n, n, i))) {
          if (reg[j] === reg[i]) continue
          const old = reg[i]
          reg[i] = reg[j]
          if (patches(n * n, (c) => near4(n, n, c), (c) => reg[c] === old).length === 1) {
            moved = true
            break
          }
          reg[i] = old
        }
        if (moved) break
      }
      if (!moved) break
    }
    const m = build()
    const g = settle(m, [], pieces(m), differsSwitch(m), Math.ceil(n / 3), rng)
    if (!g) return null
    const grade = gradeOf(m, g.map((i) => m.answer[i]))
    return grade > p.grade ? null : { t: 'stars', w: n, h: n, a: star.map((s) => (s ? 1 : 2)), g, c: { reg, k }, grade }
  },
  check(p, v) {
    const n = p.w
    const on = (i: number): boolean => v[i] === 1
    return [...rowsOf(n, n), ...colsOf(n, n), ...regions(p.c.reg, n)].every((l) => l.filter(on).length === p.c.k) && p.a.every((_, i) => !on(i) || !near8(n, n, i).some(on))
  },
  faults(p, v) {
    const n = p.w
    const on = (i: number): boolean => v[i] === 1
    const bad = p.a.flatMap((_, i) => (on(i) && near8(n, n, i).some(on) ? [i] : []))
    for (const l of [...rowsOf(n, n), ...colsOf(n, n), ...regions(p.c.reg, n)]) if (l.filter(on).length > p.c.k) bad.push(...l.filter(on))
    return bad
  },
  blank: 2,
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, -0.8, p.w, p.h],
  draw(pen, p, view) {
    const n = p.w
    const { pal } = pen
    const { reg, k } = p.c
    for (let i = 0; i < n * n; i++) {
      const x = i % n
      const y = (i / n) | 0
      // Alternate tints so regions read apart without relying on colour.
      const t = [0, 0.1, 0.2, 0.05, 0.15][reg[i] % 5]
      if (t) pen.fill(x, y, 1, 1, pen.tint(pal.ink, t * 0.7))
      wash(pen, i, x, y, view)
      if (view.v[i] === 1) drawStar(pen, x + 0.5, y + 0.52, 0.36, view.bad.has(i) ? pal.bad : view.lock[i] === 1 ? pal.ink : pen.spot)
      else if (view.v[i] === 2 && !pen.mini) pen.disc(x + 0.5, y + 0.5, 0.08, pal.soft)
    }
    for (let i = 0; i < n * n; i++) {
      const x = i % n
      const y = (i / n) | 0
      const wall = (o: boolean): [string, number] => (o ? [pal.ink, pen.mini ? 0.1 : 0.075] : [pal.faint, 0.02])
      if (x < n - 1) pen.line(x + 1, y, x + 1, y + 1, ...wall(reg[i] !== reg[i + 1]))
      if (y < n - 1) pen.line(x, y + 1, x + 1, y + 1, ...wall(reg[i] !== reg[i + n]))
    }
    pen.box(0, 0, n, n, pal.ink, pen.mini ? 0.1 : 0.075)
    if (!pen.mini) for (let s = 0; s < k; s++) drawStar(pen, n / 2 + (s - (k - 1) / 2) * 0.55, -0.4, 0.22, pal.ink)
  },
  input: paint(['Star', 'Dot'], { dots: true }),
}

function drawStar(pen: Pen, x: number, y: number, r: number, col: string): void {
  pen.poly(Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2
    const q = i % 2 ? r * 0.45 : r
    return [x + Math.cos(a) * q, y + Math.sin(a) * q] as [number, number]
  }), col)
}
