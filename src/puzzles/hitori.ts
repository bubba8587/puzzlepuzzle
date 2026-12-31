// dte:B6 sixFamilies
import { cuts } from '../engine/connect'
import { differsSwitch, gradeOf, settle, type Model } from '../engine/forge'
import { type Lit, Sat } from '../engine/sat'
import { colsOf, grid, near4, paint, patches, rowsOf } from './kit'
import { at, P, type Def } from './types'

type C = { n: number[] }

export const hitori: Def<C> = {
  id: 'hitori',
  name: 'Hitori',
  family: 'shade',
  rules: ['Shade cells so no number shows twice in any row or column.', 'Shaded cells never touch side to side.', 'All unshaded cells stay connected in one group.'],
  play: 'Tap to shade, tap again to circle a cell you want to keep.',
  step: (d) => at([P(4, 4, 0, 0), P(5, 5, 0, 0), P(5, 5, 1, 0), P(6, 6, 1, 0), P(7, 7, 1, 0), P(8, 8, 1, 0), P(9, 9, 1, 0), P(10, 10, 2, 0)], d),
  make(p, rng) {
    const w = p.w
    const n = w * w
    const near = (i: number): number[] => near4(w, w, i)
    const shade = new Array<boolean>(n).fill(false)
    for (const i of rng.shuffle(shade.map((_, i) => i))) {
      if (near(i).some((j) => shade[j])) continue
      shade[i] = true
      if (patches(n, near, (j) => !shade[j]).length > 1) shade[i] = false
    }
    const num = new Array<number>(n).fill(0)
    // Random Latin rows for the cells that stay.
    const go = (i: number): boolean => {
      while (i < n && shade[i]) i++
      if (i >= n) return true
      const x = i % w
      const y = Math.floor(i / w)
      for (const v of rng.shuffle(Array.from({ length: w }, (_, k) => k + 1))) {
        let ok = true
        for (let k = 0; k < w && ok; k++) ok = num[y * w + k] !== v && num[k * w + x] !== v
        if (!ok) continue
        num[i] = v
        if (go(i + 1)) return true
        num[i] = 0
      }
      return false
    }
    if (!go(0)) return null
    const lines = [...rowsOf(w, w), ...colsOf(w, w)]
    const mates = (i: number): number[] => [...new Set(lines.filter((l) => l.includes(i)).flat())].filter((j) => j !== i)
    for (let i = 0; i < n; i++) if (shade[i]) num[i] = -1
    for (let i = 0; i < n; i++) if (num[i] < 0) num[i] = -num[rng.pick(mates(i).filter((j) => !shade[j]))]
    for (let i = 0; i < n; i++) num[i] = Math.abs(num[i])
    const build = (): Model => {
      const sat = new Sat(rng)
      const s = sat.newVars(n)
      for (const l of lines) for (const i of l) for (const j of l) if (i < j && num[i] === num[j]) sat.add([s[i], s[j]])
      for (let i = 0; i < n; i++) for (const j of near(i)) if (i < j) sat.add([-s[i], -s[j]])
      const join = (state: (i: number) => number): Lit[][] => cuts(n, near, state).map((c) => [s[c.a], s[c.b], ...c.cut.map((i) => -s[i])])
      return { sat, answer: s.map((l, i) => (shade[i] ? l : -l)), lazy: (on) => join((i) => (on(s[i]) ? -1 : 1)), infer: (val) => join((i) => -val(s[i])) }
    }
    for (let i = 0; i < 6; i++) {
      const m = build()
      const g = settle(m, [], m.answer.map((l) => [l]), differsSwitch(m), Math.floor(w / 4), rng)
      if (g) {
        const grade = gradeOf(m, g.map((k) => m.answer[k]))
        if (grade > p.grade) return null
        return { t: 'hitori', w, h: w, a: shade.map((x) => (x ? 1 : 2)), g, c: { n: num }, grade }
      }
      for (let k = 0; k < n; k++) if (shade[k] && rng.chance(0.3)) num[k] = num[rng.pick(mates(k).filter((j) => !shade[j]))]
    }
    return null
  },
  check(p, v) {
    const near = (i: number): number[] => near4(p.w, p.h, i)
    const on = (i: number): boolean => v[i] === 1
    for (const l of [...rowsOf(p.w, p.h), ...colsOf(p.w, p.h)]) {
      const show = l.filter((i) => !on(i)).map((i) => p.c.n[i])
      if (new Set(show).size !== show.length) return false
    }
    for (let i = 0; i < p.a.length; i++) if (on(i) && near(i).some(on)) return false
    return patches(p.a.length, near, (i) => !on(i)).length === 1
  },
  faults(p, v) {
    const bad: number[] = []
    for (let i = 0; i < p.a.length; i++) if (v[i] === 1) for (const j of near4(p.w, p.h, i)) if (v[j] === 1) bad.push(i, j)
    for (const l of [...rowsOf(p.w, p.h), ...colsOf(p.w, p.h)])
      for (const i of l) for (const j of l) if (i < j && v[i] === 2 && v[j] === 2 && p.c.n[i] === p.c.n[j]) bad.push(i, j)
    return bad
  },
  blank: 2,
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    for (let s = 0; s < p.a.length; s++) {
      const x = s % p.w
      const y = Math.floor(s / p.w)
      const v = view.v[s]
      if (view.lock[s] === 2 || view.bad.has(s)) pen.fill(x, y, 1, 1, pen.tint(view.bad.has(s) ? pen.pal.bad : pen.pal.marker, view.bad.has(s) ? 0.22 : 0.55))
      if (v === 1) pen.fill(x + 0.05, y + 0.05, 0.9, 0.9, pen.spot, 0.08)
      if (v === 2) pen.disc(x + 0.5, y + 0.5, 0.36, null, view.lock[s] === 1 ? pen.pal.ink : pen.spot, 0.05)
      pen.text(x + 0.5, y + 0.53, String(p.c.n[s]), 0.52, v === 1 ? pen.tint(pen.pal.paper, 0.75) : pen.pal.ink, 650)
    }
    grid(pen, p.w, p.h)
  },
  input: paint(['Shade', 'Circle']),
}
