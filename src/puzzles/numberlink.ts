// dte:B6 sixFamilies
import { differsSwitch, gradeOf, settle, type Model } from '../engine/forge'
import type { Rng } from '../engine/rng'
import { exactlyOne } from '../engine/rules'
import { type Lit, Sat } from '../engine/sat'
import { lattice, near4, patches, route } from './kit'
import { branches } from './loop'
import { drawCells, drawLinks } from './masyu'
import { at, P, type Def } from './types'

/** The number printed in each cell, 0 for none. Every number appears twice. */
type C = { end: number[] }

/** Cover the grid with paths by joining loose ends; no path touches itself. */
function weave(w: number, h: number, rng: Rng): { on: boolean[]; paths: number[][] } | null {
  const l = lattice(w, h)
  const n = w * h
  const id = Array.from({ length: n }, (_, i) => i)
  const paths = new Map(id.map((i) => [i, [i]]))
  const on = new Array<boolean>(l.edges).fill(false)
  const isEnd = (c: number): boolean => {
    const p = paths.get(id[c])!
    return p[0] === c || p[p.length - 1] === c
  }
  const longest = Math.max(w, h) * 2 + 2
  for (let pass = 0; pass < 3; pass++)
    for (const e of rng.shuffle(on.map((_, i) => i))) {
      const [a, b] = l.ends(e)
      if (on[e] || id[a] === id[b] || !isEnd(a) || !isEnd(b)) continue
      const [p, q] = [paths.get(id[a])!, paths.get(id[b])!]
      if (p.length + q.length > longest) continue
      const inQ = new Set(q)
      let touch = 0
      for (const c of p) for (const j of near4(w, h, c)) if (inQ.has(j)) touch++
      if (touch !== 1) continue
      if (p[0] === a) p.reverse()
      if (q[q.length - 1] === b) q.reverse()
      const old = id[b]
      for (const c of q) (id[c] = id[a]), p.push(c)
      paths.delete(old)
      on[e] = true
    }
  const out = [...paths.values()]
  return out.some((p) => p.length < 3) ? null : { on, paths: out }
}

const groupsOf = (p: { w: number; h: number }, v: ArrayLike<number>): number[][] => {
  const l = lattice(p.w, p.h)
  return patches(p.w * p.h, (c) => l.at(c).flatMap((e) => (v[e] === 1 ? l.ends(e).filter((x) => x !== c) : [])), () => true)
}
const cap = (p: { c: C }, c: number): number => (p.c.end[c] ? 1 : 2)

export const numberlink: Def<C> = {
  id: 'numberlink',
  name: 'Numberlink',
  family: 'carve',
  rules: ['Join each pair of matching numbers with a path.', 'Paths never cross or share a cell, and together they fill the whole grid.'],
  play: 'Drag from a number along the cells. Drag back to rub out. Drawing over another path cuts it.',
  step: (d) => at([P(5, 5, 0, 0), P(5, 6, 0, 0), P(6, 7, 1, 0), P(6, 8, 1, 0), P(7, 9, 1, 0), P(8, 10, 2, 0), P(9, 11, 2, 0), P(9, 13, 2, 0)], d),
  make(p, rng) {
    const { w, h } = p
    const n = w * h
    const l = lattice(w, h)
    let got: ReturnType<typeof weave> = null
    for (let i = 0; i < 200 && !got; i++) got = weave(w, h, rng)
    if (!got) return null
    const { on, paths } = got
    if (paths.length < 3 || paths.length > n / 4) return null
    const end = new Array<number>(n).fill(0)
    paths.forEach((path, k) => (end[path[0]] = end[path[path.length - 1]] = k + 1))
    const K = paths.length
    const s = new Sat(rng)
    const e = s.newVars(l.edges)
    const col = Array.from({ length: n }, () => s.newVars(K))
    for (let c = 0; c < n; c++) {
      exactlyOne(s, col[c])
      if (end[c]) s.add([col[c][end[c] - 1]])
      const es = l.at(c).map((i) => e[i])
      if (end[c]) exactlyOne(s, es)
      else
        es.forEach((x, i) => {
          s.add([-x, ...es.filter((_, j) => j !== i)])
          s.add(es.filter((_, j) => j !== i))
          for (let j = 0; j < i; j++) for (let k = 0; k < j; k++) s.add([-x, -es[j], -es[k]])
        })
    }
    for (let i = 0; i < l.edges; i++) {
      const [a, b] = l.ends(i)
      for (let k = 0; k < K; k++) {
        s.add([-e[i], -col[a][k], col[b][k]])
        s.add([-e[i], col[a][k], -col[b][k]])
      }
    }
    // A ring of lines that never reaches a number is not a path.
    const rings = (yes: (x: Lit) => boolean): Lit[][] => {
      const v = e.map((x) => (yes(x) ? 1 : 0))
      return groupsOf(p, v).flatMap((g) => {
        const es = [...new Set(g.flatMap((c) => l.at(c)))].filter((i) => v[i])
        return g.length > 2 && es.length >= g.length ? [es.map((i) => -e[i])] : []
      })
    }
    const m: Model = {
      sat: s,
      answer: e.map((x, i) => (on[i] ? x : -x)),
      lazy: rings,
      infer(val) {
        const v = e.map((x) => (val(x) === 1 ? 1 : 0))
        const out = rings((x) => val(x) === 1)
        if (out.length) return out
        const gs = groupsOf(p, v)
        const home = new Array<number>(n).fill(0)
        gs.forEach((g, k) => g.forEach((c) => (home[c] = k)))
        for (let i = 0; i < l.edges; i++) {
          const [a, b] = l.ends(i)
          if (val(e[i]) !== 0 || home[a] !== home[b]) continue
          const es = [...new Set(gs[home[a]].flatMap((c) => l.at(c)))].filter((x) => v[x])
          out.push([-e[i], ...es.map((x) => -e[x])])
        }
        return out
      },
    }
    const pieces = m.answer.map((x) => [x])
    const g = settle(m, [], pieces, differsSwitch(m), Math.max(1, Math.round(n * 0.04)), rng)
    if (!g) return null
    const grade = gradeOf(m, g.map((i) => m.answer[i]))
    if (grade > p.grade) return null
    return { t: 'numberlink', w, h, a: on.map((o) => (o ? 1 : 2)), g, c: { end }, grade }
  },
  check(p, v) {
    const l = lattice(p.w, p.h)
    for (let c = 0; c < p.w * p.h; c++) if (l.at(c).filter((e) => v[e] === 1).length !== cap(p, c)) return false
    return groupsOf(p, v).every((g) => {
      const ends = g.filter((c) => p.c.end[c])
      return ends.length === 2 && p.c.end[ends[0]] === p.c.end[ends[1]]
    })
  },
  faults(p, v) {
    const l = lattice(p.w, p.h)
    const bad = branches(l, (e) => v[e] === 1, (c) => cap(p, c))
    for (const g of groupsOf(p, v)) {
      const names = new Set(g.map((c) => p.c.end[c]).filter(Boolean))
      const es = [...new Set(g.flatMap((c) => l.at(c)))].filter((e) => v[e] === 1)
      if (names.size > 1 || es.length >= g.length) bad.push(...es)
    }
    return bad
  },
  blank: 2,
  where(p, s) {
    const [x, y] = lattice(p.w, p.h).mid(s)
    return [x + 0.5, y + 0.5]
  },
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    const { pal } = pen
    const l = lattice(p.w, p.h)
    const name = new Array<number>(p.w * p.h).fill(0)
    for (const g of groupsOf(p, view.v)) {
      const k = g.map((c) => p.c.end[c]).find(Boolean) ?? 0
      for (const c of g) name[c] = k
    }
    const ink = (k: number): string => (k ? pal.spots[(k - 1) % pal.spots.length] : pal.soft)
    for (let c = 0; c < name.length; c++) if (name[c] && !p.c.end[c]) pen.fill(c % p.w, Math.floor(c / p.w), 1, 1, pen.tint(ink(name[c]), 0.12))
    drawCells(pen, p.w, p.h)
    drawLinks(pen, p.w, p.h, view, (e) => ink(name[l.ends(e)[0]]), 0.3)
    p.c.end.forEach((k, c) => {
      if (!k) return
      const [x, y] = [(c % p.w) + 0.5, Math.floor(c / p.w) + 0.5]
      pen.disc(x, y, 0.36, ink(k), pal.ink, 0.04)
      pen.text(x, y + 0.03, String(k), k > 9 ? 0.36 : 0.44, '#fff', 750)
    })
  },
  input: route(['Draw', 'Cross'], cap),
}
