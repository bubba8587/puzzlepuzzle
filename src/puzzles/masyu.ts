// dte:B6 sixFamilies
import { differsSwitch, gradeOf, settle, trim } from '../engine/forge'
import type { Lit } from '../engine/sat'
import { edgeStyle, lattice, route } from './kit'
import { blob, branches, loopModel, oneLoop, outline } from './loop'
import { at, P, type Def } from './types'

/** Pearl per cell: 0 none, 1 white, 2 black. Slots are the links between neighbouring cells. */
type C = { pearl: number[] }

type On = (e: number) => boolean
/** 1 when the loop runs straight through a cell, 2 when it turns, 0 when it is not there. */
function bend(W: number, H: number, c: number, on: On): number {
  const [u, r, d, l] = lattice(W, H).around(c).map((e) => e >= 0 && on(e))
  if (+u + +r + +d + +l !== 2) return 0
  return (u && d) || (l && r) ? 1 : 2
}
const ahead = (W: number, H: number, c: number, on: On): number[] => {
  const l = lattice(W, H)
  return l.around(c).flatMap((e) => {
    if (e < 0 || !on(e)) return []
    const [a, b] = l.ends(e)
    return [a === c ? b : a]
  })
}
function pearlOk(W: number, H: number, c: number, kind: number, on: On): boolean {
  const b = bend(W, H, c, on)
  const next = ahead(W, H, c, on).map((n) => bend(W, H, n, on))
  return kind === 1 ? b === 1 && next.includes(2) : b === 2 && next.every((x) => x === 1)
}

export const masyu: Def<C> = {
  id: 'masyu',
  name: 'Masyu',
  family: 'lines',
  rules: [
    'Draw one closed loop through cell centres that passes every circle. It never crosses or branches.',
    'Open circle: go straight through it, and turn in the cell just before or just after.',
    'Solid circle: turn on it, and go straight through the cells on both sides.',
  ],
  play: 'Drag from cell to cell to draw. Drag back to rub out. Tap between two cells for a cross.',
  step: (d) => at([P(5, 5, 0, 0.4), P(6, 6, 0, 0.2), P(6, 8, 1, 0.2), P(7, 9, 1, 0), P(8, 10, 1, 0), P(8, 12, 1, 0), P(10, 13, 2, 0), P(10, 15, 2, 0)], d),
  make(p, rng) {
    const { w, h } = p
    const l = lattice(w, h)
    const line = outline(l, blob(w - 1, h - 1, rng, 0.58))
    const on: On = (e) => line[e]
    const { m, e } = loopModel(w, h, line, rng)
    const s = m.sat
    const E = (i: number): Lit | 0 => (i < 0 ? 0 : e[i])
    const spots: number[] = []
    const marks: Lit[] = []
    const kinds: number[] = []
    for (let c = 0; c < w * h; c++) {
      const kind = pearlOk(w, h, c, 1, on) ? 1 : pearlOk(w, h, c, 2, on) ? 2 : 0
      if (!kind) continue
      const g = s.newVar()
      const x = c % w
      const y = (c / w) | 0
      const near = l.around(c).map(E)
      const far = [l.below(x, y - 2), l.right(x + 1, y), l.below(x, y + 1), l.right(x - 2, y)].map(E)
      for (const [i, j] of [[0, 2], [1, 3]]) {
        const [a, b, fa, fb] = [near[i], near[j], far[i], far[j]]
        if (kind === 1) {
          if (a) s.add(b ? [-g, -a, b] : [-g, -a])
          if (b) s.add(a ? [-g, a, -b] : [-g, -b])
          if (a && b && fa && fb) s.add([-g, -a, -fa, -fb])
        } else {
          if (a && b) s.add([-g, -a, -b])
          if (a) s.add(fa ? [-g, -a, fa] : [-g, -a])
          if (b) s.add(fb ? [-g, -b, fb] : [-g, -b])
        }
      }
      s.add([-g, ...near.filter(Boolean)])
      spots.push(c)
      kinds.push(kind)
      marks.push(g)
    }
    const d = differsSwitch(m)
    const g = settle(m, marks, m.answer.map((q) => [q]), d, 1 + Math.floor((w * h) / 30), rng)
    if (!g) return null
    const fixed = g.map((i) => m.answer[i])
    if (p.grade < 2 && gradeOf(m, [...marks, ...fixed]) > p.grade) return null
    const kept = trim(m, fixed, marks, d, rng, p)
    const pearl = new Array<number>(w * h).fill(0)
    for (const i of kept) pearl[spots[i]] = kinds[i]
    return { t: 'masyu', w, h, a: line.map((o) => (o ? 1 : 2)), g, c: { pearl }, grade: gradeOf(m, [...fixed, ...kept.map((i) => marks[i])]) }
  },
  check(p, v) {
    const on: On = (e) => v[e] === 1
    return oneLoop(lattice(p.w, p.h), on) && p.c.pearl.every((k, c) => !k || pearlOk(p.w, p.h, c, k, on))
  },
  faults(p, v) {
    const l = lattice(p.w, p.h)
    const on: On = (e) => v[e] === 1
    const bad = branches(l, on)
    p.c.pearl.forEach((k, c) => {
      const b = k ? bend(p.w, p.h, c, on) : 0
      if (b && b !== k) bad.push(...l.at(c).filter(on))
    })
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
    drawCells(pen, p.w, p.h)
    p.c.pearl.forEach((k, c) => {
      if (k) pen.disc((c % p.w) + 0.5, Math.floor(c / p.w) + 0.5, 0.33, k === 2 ? pal.ink : pal.raised, pal.ink, 0.06)
    })
    drawLinks(pen, p.w, p.h, view, () => pen.spot)
  },
  input: route(['Draw', 'Cross'], () => 2),
}

export function drawCells(pen: Parameters<Def['draw']>[0], w: number, h: number): void {
  const thin = pen.mini ? 0.04 : 0.02
  for (let x = 1; x < w; x++) pen.line(x, 0, x, h, pen.pal.faint, thin)
  for (let y = 1; y < h; y++) pen.line(0, y, w, y, pen.pal.faint, thin)
  pen.box(0, 0, w, h, pen.pal.ink, pen.mini ? 0.1 : 0.07)
}

export function drawLinks(pen: Parameters<Def['draw']>[0], w: number, h: number, view: Parameters<Def['draw']>[2], color: (e: number) => string, thick = 0.16): void {
  const l = lattice(w, h)
  for (let e = 0; e < l.edges; e++) {
    const [mx, my] = l.mid(e)
    const [dx, dy] = l.flat(e) ? [0.5, 0] : [0, 0.5]
    const [x, y] = [mx + 0.5, my + 0.5]
    if (view.lock[e] === 2) pen.line(x - dx, y - dy, x + dx, y + dy, pen.tint(pen.pal.marker, 0.7), 0.42)
    if (view.v[e] === 1) pen.line(x - dx, y - dy, x + dx, y + dy, view.bad.has(e) ? pen.pal.bad : view.lock[e] === 1 ? edgeStyle(pen, e, view) : color(e), pen.mini ? thick * 1.3 : thick)
    else if (view.v[e] === 2 && !pen.mini) {
      pen.line(x - 0.08, y - 0.08, x + 0.08, y + 0.08, pen.pal.soft, 0.035)
      pen.line(x - 0.08, y + 0.08, x + 0.08, y - 0.08, pen.pal.soft, 0.035)
    }
  }
}
