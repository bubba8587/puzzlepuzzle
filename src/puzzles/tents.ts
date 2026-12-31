// dte:B6 sixFamilies
import { differsSwitch, gradeOf, settle, trim, type Model } from '../engine/forge'
import { exactly, exactlyOne } from '../engine/rules'
import { type Lit, Sat } from '../engine/sat'
import { colsOf, grid, near4, near8, paint, rowsOf, wash } from './kit'
import { at, P, type Def, type Pen } from './types'

/** Trees, and tents per row and column (-1 when not shown). */
type C = { tree: number[]; rows: number[]; cols: number[] }

export const tents: Def<C> = {
  id: 'tents',
  name: 'Tents',
  family: 'place',
  rules: ['Pitch one tent for every tree, directly beside it (not diagonally).', 'Tents never touch each other, not even at a corner.', 'The numbers say how many tents each row and column holds.'],
  play: 'Tap to pitch a tent, tap again for a dot meaning grass. Drag to paint dots.',
  step: (d) => at([P(5, 5, 0, 1), P(6, 6, 0, 1), P(7, 8, 0, 1), P(8, 10, 1, 1), P(9, 12, 1, 1), P(10, 13, 1, 0.7), P(11, 15, 1, 0.4), P(12, 17, 1, 0.2)], d),
  make(p, rng) {
    const { w, h } = p
    const n = w * h
    const tent = new Array<boolean>(n).fill(false)
    const tree = new Array<number>(n).fill(0)
    const want = Math.round(n * 0.2)
    let made = 0
    for (const i of rng.shuffle(tent.map((_, i) => i))) {
      if (made >= want) break
      if (tree[i] || near8(w, h, i).some((j) => tent[j])) continue
      const spots = near4(w, h, i).filter((j) => !tree[j] && !tent[j])
      if (!spots.length) continue
      tree[rng.pick(spots)] = 1
      tent[i] = true
      made++
    }
    if (made < want * 0.8) return null
    const s = new Sat(rng)
    const x = s.newVars(n)
    const pair = new Map<string, Lit>()
    for (let i = 0; i < n; i++) if (tree[i]) for (const j of near4(w, h, i)) if (!tree[j]) pair.set(`${i},${j}`, s.newVar())
    for (let i = 0; i < n; i++) {
      if (tree[i]) {
        s.add([-x[i]])
        exactlyOne(s, near4(w, h, i).flatMap((j) => pair.get(`${i},${j}`) ?? []))
      } else {
        const ps = near4(w, h, i).flatMap((j) => pair.get(`${j},${i}`) ?? [])
        s.add([-x[i], ...ps])
        ps.forEach((l, k) => {
          s.add([-l, x[i]])
          for (let q = 0; q < k; q++) s.add([-l, -ps[q]])
        })
        for (const j of near8(w, h, i)) if (i < j) s.add([-x[i], -x[j]])
      }
    }
    const lines = [...rowsOf(w, h), ...colsOf(w, h)]
    const sums = lines.map((l) => l.filter((c) => tent[c]).length)
    const marks = lines.map((l, i) => {
      const g = s.newVar()
      exactly(s, l.map((c) => x[c]), sums[i], g)
      return g
    })
    const m: Model = { sat: s, answer: tent.map((t, i) => (t ? x[i] : -x[i])) }
    const d = differsSwitch(m)
    const g = settle(m, marks, m.answer.map((l) => [l]), d, Math.floor(n * 0.04), rng)
    if (!g) return null
    const fixed = g.map((i) => m.answer[i])
    if (gradeOf(m, [...marks, ...fixed]) > p.grade) return null
    const kept = p.spare >= 1 ? marks.map((_, i) => i) : trim(m, fixed, marks, d, rng, { ...p, spare: p.spare })
    const shown = sums.map((v, i) => (kept.includes(i) ? v : -1))
    return { t: 'tents', w, h, a: tent.map((t) => (t ? 1 : 2)), g: [...g, ...tree.flatMap((t, i) => (t ? [i] : []))], c: { tree, rows: shown.slice(0, h), cols: shown.slice(h) }, grade: gradeOf(m, [...fixed, ...kept.map((i) => marks[i])]) }
  },
  check(p, v) {
    const { w, h } = p
    const on = (i: number): boolean => v[i] === 1
    const sum = (l: number[]): number => l.filter(on).length
    if (!rowsOf(w, h).every((l, i) => p.c.rows[i] < 0 || sum(l) === p.c.rows[i])) return false
    if (!colsOf(w, h).every((l, i) => p.c.cols[i] < 0 || sum(l) === p.c.cols[i])) return false
    const spots = p.a.flatMap((_, i) => (on(i) ? [i] : []))
    if (spots.some((i) => p.c.tree[i] || near8(w, h, i).some(on))) return false
    if (spots.length !== p.c.tree.filter(Boolean).length) return false
    // Every tent needs a tree of its own.
    const owner = new Map<number, number>()
    const claim = (t: number, seen: Set<number>): boolean =>
      near4(w, h, t).some((k) => {
        if (!p.c.tree[k] || seen.has(k)) return false
        seen.add(k)
        const o = owner.get(k)
        if (o !== undefined && !claim(o, seen)) return false
        owner.set(k, t)
        return true
      })
    return spots.every((t) => claim(t, new Set()))
  },
  faults(p, v) {
    const { w, h } = p
    const bad: number[] = []
    const lines = [...rowsOf(w, h).map((l, i) => ({ l, n: p.c.rows[i] })), ...colsOf(w, h).map((l, i) => ({ l, n: p.c.cols[i] }))]
    for (let i = 0; i < w * h; i++) {
      if (v[i] !== 1) continue
      if (near8(w, h, i).some((j) => v[j] === 1) || !near4(w, h, i).some((j) => p.c.tree[j])) bad.push(i)
    }
    for (const { l, n } of lines) {
      const on = l.filter((i) => v[i] === 1)
      if (n >= 0 && on.length > n) bad.push(...on)
    }
    return bad
  },
  blank: 2,
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [-0.75, -0.75, p.w, p.h],
  draw(pen, p, view) {
    const { w, h } = p
    const { pal } = pen
    for (let i = 0; i < w * h; i++) {
      const x = i % w
      const y = (i / w) | 0
      if (p.c.tree[i]) drawTree(pen, x + 0.5, y + 0.5)
      else {
        wash(pen, i, x, y, view)
        if (view.v[i] === 1) drawTent(pen, x + 0.5, y + 0.5, view.bad.has(i) ? pal.bad : view.lock[i] === 1 ? pal.ink : pen.spot)
        else if (view.v[i] === 2 && !pen.mini) pen.disc(x + 0.5, y + 0.5, 0.08, pal.soft)
      }
    }
    grid(pen, w, h)
    const mark = (n: number, l: number[], x: number, y: number): void => {
      if (n < 0) return
      const on = l.filter((i) => view.v[i] === 1).length
      pen.text(x, y, String(n), 0.5, on > n ? pal.bad : on === n ? pal.faint : pal.ink, 650)
    }
    rowsOf(w, h).forEach((l, i) => mark(p.c.rows[i], l, -0.4, i + 0.53))
    colsOf(w, h).forEach((l, i) => mark(p.c.cols[i], l, i + 0.5, -0.37))
  },
  input: paint(['Tent', 'Grass'], { skip: (p, s) => (p.c as C).tree[s] === 1, dots: true }),
}

function drawTree(pen: Pen, x: number, y: number): void {
  pen.line(x, y + 0.1, x, y + 0.36, pen.pal.ink, 0.09)
  pen.disc(x, y - 0.09, 0.27, pen.pal.ink)
}
function drawTent(pen: Pen, x: number, y: number, col: string): void {
  pen.poly([[x, y - 0.32], [x + 0.38, y + 0.3], [x - 0.38, y + 0.3]], col)
  pen.poly([[x, y - 0.02], [x + 0.13, y + 0.3], [x - 0.13, y + 0.3]], pen.pal.paper)
}
