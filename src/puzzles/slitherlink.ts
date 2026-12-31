// dte:B6 sixFamilies
import { differsSwitch, gradeOf, settle, trim } from '../engine/forge'
import { exactly } from '../engine/rules'
import { edgeStyle, lattice } from './kit'
import { blob, branches, loopModel, oneLoop, outline } from './loop'
import { at, P, type Def } from './types'

/** Clue per cell, -1 for none. Slots are the edges of the lattice of dots. */
type C = { n: number[] }

const sides = (w: number, h: number, c: number): number[] => {
  const l = lattice(w + 1, h + 1)
  const x = c % w
  const y = (c / w) | 0
  return [l.right(x, y), l.below(x + 1, y), l.right(x, y + 1), l.below(x, y)]
}

export const slitherlink: Def<C> = {
  id: 'slitherlink',
  name: 'Slitherlink',
  family: 'lines',
  rules: ['Draw one closed loop along the dots. It never crosses or branches.', 'A number says how many of that cell’s four sides are part of the loop.'],
  play: 'Tap between two dots to draw a line, tap again for a cross meaning no line.',
  step: (d) => at([P(4, 4, 0, 0.5), P(5, 5, 0, 0.3), P(5, 7, 0, 0.15), P(7, 8, 0, 0.05), P(7, 10, 1, 0.05), P(8, 12, 1, 0), P(10, 14, 1, 0), P(10, 16, 1, 0)], d),
  knot: (k) => at([P(10, 15, 1, 0), P(12, 18, 1, 0), P(13, 20, 1, 0), P(14, 22, 1, 0), P(15, 24, 1, 0), P(16, 26, 1, 0)], k),
  make(p, rng) {
    const { w, h } = p
    const l = lattice(w + 1, h + 1)
    const inside = blob(w, h, rng)
    const on = outline(l, inside)
    if (on.filter(Boolean).length < (w + h) * 1.5) return null
    const { m, e } = loopModel(w + 1, h + 1, on, rng)
    const num = inside.map((_, c) => sides(w, h, c).filter((s) => on[s]).length)
    const marks = num.map((k, c) => {
      const g = m.sat.newVar()
      exactly(m.sat, sides(w, h, c).map((s) => e[s]), k, g)
      return g
    })
    const d = differsSwitch(m)
    const g = settle(m, marks, m.answer.map((x) => [x]), d, 2, rng)
    if (!g) return null
    const fixed = g.map((i) => m.answer[i])
    if (p.grade < 2 && gradeOf(m, [...marks, ...fixed]) > p.grade) return null
    const kept = new Set(trim(m, fixed, marks, d, rng, p))
    return {
      t: 'slitherlink', w, h, a: on.map((o) => (o ? 1 : 2)), g,
      c: { n: num.map((k, i) => (kept.has(i) ? k : -1)) },
      grade: gradeOf(m, [...fixed, ...[...kept].map((i) => marks[i])]),
    }
  },
  check(p, v) {
    const l = lattice(p.w + 1, p.h + 1)
    return p.c.n.every((k, c) => k < 0 || sides(p.w, p.h, c).filter((s) => v[s] === 1).length === k) && oneLoop(l, (e) => v[e] === 1)
  },
  faults(p, v) {
    const bad = branches(lattice(p.w + 1, p.h + 1), (e) => v[e] === 1)
    p.c.n.forEach((k, c) => {
      if (k < 0) return
      const on = sides(p.w, p.h, c).filter((s) => v[s] === 1)
      if (on.length > k) bad.push(...on)
    })
    return bad
  },
  blank: 2,
  where: (p, s) => lattice(p.w + 1, p.h + 1).mid(s),
  bounds: (p) => [-0.25, -0.25, p.w + 0.25, p.h + 0.25],
  draw(pen, p, view) {
    const { w, h } = p
    const l = lattice(w + 1, h + 1)
    const { pal, mini } = pen
    p.c.n.forEach((k, c) => {
      if (k < 0) return
      const ss = sides(w, h, c)
      const on = ss.filter((s) => view.v[s] === 1).length
      const col = on > k ? pal.bad : on === k && ss.every((s) => view.v[s] || on === k) && (k > 0 || ss.every((s) => view.v[s])) ? pal.soft : pal.ink
      pen.text((c % w) + 0.5, Math.floor(c / w) + 0.53, String(k), 0.5, col, 650)
    })
    for (let e = 0; e < l.edges; e++) {
      const v = view.v[e]
      const [mx, my] = l.mid(e)
      const [dx, dy] = l.flat(e) ? [0.5, 0] : [0, 0.5]
      if (view.lock[e] === 2) pen.line(mx - dx, my - dy, mx + dx, my + dy, pen.tint(pal.marker, 0.7), 0.3)
      if (v === 1) pen.line(mx - dx, my - dy, mx + dx, my + dy, edgeStyle(pen, e, view), mini ? 0.2 : 0.13)
      else if (v === 2 && !mini) {
        pen.line(mx - 0.07, my - 0.07, mx + 0.07, my + 0.07, pal.soft, 0.035)
        pen.line(mx - 0.07, my + 0.07, mx + 0.07, my - 0.07, pal.soft, 0.035)
      }
    }
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) pen.disc(x, y, 0.06, pal.ink)
  },
  input: {
    drag: 'pan',
    tools: ['Line', 'Cross'],
    tap(b, x, y, second) {
      const e = lattice(b.p.w + 1, b.p.h + 1).nearest(x, y, 0.75)
      if (e < 0 || b.locked(e)) return
      b.put(e, second ? (b.v[e] === 2 ? 0 : 2) : (b.v[e] + 1) % 3)
    },
  },
}
