// dte:B8 puzzleBookLook, dte:B11 mobileFirst
import type { Board, Input, Pen, Puzzle, View } from './types'

/* Grid helpers. */

export const near4 = (w: number, h: number, i: number): number[] => {
  const x = i % w
  const y = (i / w) | 0
  const out: number[] = []
  if (y > 0) out.push(i - w)
  if (x < w - 1) out.push(i + 1)
  if (y < h - 1) out.push(i + w)
  if (x > 0) out.push(i - 1)
  return out
}

export const near8 = (w: number, h: number, i: number): number[] => {
  const x = i % w
  const y = (i / w) | 0
  const out: number[] = []
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue
      const a = x + dx
      const b = y + dy
      if (a >= 0 && b >= 0 && a < w && b < h) out.push(b * w + a)
    }
  return out
}

export const rowsOf = (w: number, h: number): number[][] => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => y * w + x))
export const colsOf = (w: number, h: number): number[][] => Array.from({ length: w }, (_, x) => Array.from({ length: h }, (_, y) => y * w + x))

/** Groups of cells that touch and satisfy `inside`. */
export function patches(n: number, near: (i: number) => readonly number[], inside: (i: number) => boolean, same: (a: number, b: number) => boolean = () => true): number[][] {
  const seen = new Uint8Array(n)
  const out: number[][] = []
  for (let s = 0; s < n; s++) {
    if (seen[s] || !inside(s)) continue
    const set = [s]
    seen[s] = 1
    for (let i = 0; i < set.length; i++)
      for (const v of near(set[i])) if (!seen[v] && inside(v) && same(set[i], v)) {
        seen[v] = 1
        set.push(v)
      }
    out.push(set)
  }
  return out
}

export const allOf = (n: number, f: (i: number) => boolean): boolean => {
  for (let i = 0; i < n; i++) if (!f(i)) return false
  return true
}

/* Drawing. */

export function grid(pen: Pen, w: number, h: number, major = 0, majorH = major): void {
  const { pal } = pen
  const thin = pen.mini ? 0.05 : 0.025
  for (let x = 1; x < w; x++) if (!major || x % major) pen.line(x, 0, x, h, pal.faint, thin)
  for (let y = 1; y < h; y++) if (!majorH || y % majorH) pen.line(0, y, w, y, pal.faint, thin)
  if (major) for (let x = major; x < w; x += major) pen.line(x, 0, x, h, pal.ink, 0.05)
  if (majorH) for (let y = majorH; y < h; y += majorH) pen.line(0, y, w, y, pal.ink, 0.05)
  pen.box(0, 0, w, h, pal.ink, pen.mini ? 0.1 : 0.07)
}

/** Yellow marker behind anything a hint filled in, red wash behind anything that breaks a rule. */
export function wash(pen: Pen, slot: number, x: number, y: number, view: View): void {
  if (view.lock[slot] === 2) pen.fill(x, y, 1, 1, pen.tint(pen.pal.marker, 0.55))
  if (view.bad.has(slot)) pen.fill(x, y, 1, 1, pen.tint(pen.pal.bad, 0.22))
}

/** `room` is where pencil marks may go inside the cell: left, top and size. */
export function digitCell(pen: Pen, slot: number, x: number, y: number, view: View, max: number, room: [number, number, number] = [0.04, 0.06, 0.92]): void {
  const v = view.v[slot]
  if (view.sel >= 0 && !pen.mini) {
    if (slot === view.sel) pen.fill(x, y, 1, 1, pen.tint(pen.spot, 0.3))
    else if (v && v === view.v[view.sel]) pen.fill(x, y, 1, 1, pen.tint(pen.spot, 0.13))
  }
  wash(pen, slot, x, y, view)
  if (v) {
    const given = view.lock[slot] === 1
    pen.text(x + 0.5, y + 0.53, String(v), max > 9 ? 0.54 : 0.64, view.bad.has(slot) ? pen.pal.bad : given ? pen.pal.ink : pen.spot, given ? 750 : 600)
  } else if (view.notes[slot] && !pen.mini) {
    const side = max > 9 ? 4 : 3
    for (let d = 1; d <= max; d++)
      if (view.notes[slot] & (1 << d)) {
        const c = (d - 1) % side
        const r = ((d - 1) / side) | 0
        const k = room[2] / side
        pen.text(x + room[0] + (c + 0.5) * k, y + room[1] + (r + 0.5) * k, String(d), k * 0.88, pen.pal.soft, 600)
      }
  }
}

/** A filled square, a little smaller when a hint put it there so the yellow shows. */
export function block(pen: Pen, slot: number, x: number, y: number, view: View, color: string): void {
  const m = view.lock[slot] === 2 && !pen.mini ? 0.13 : 0.05
  pen.fill(x + m, y + m, 1 - 2 * m, 1 - 2 * m, color, 0.08)
}

/** A filled square (1) or the small dot that means "stays empty" (2). */
export function shadeCell(pen: Pen, slot: number, x: number, y: number, view: View, fill = true): void {
  wash(pen, slot, x, y, view)
  const v = view.v[slot]
  if (v === 1 && fill) block(pen, slot, x, y, view, view.bad.has(slot) ? pen.pal.bad : pen.spot)
  else if (v === 2 && !pen.mini) pen.disc(x + 0.5, y + 0.5, 0.08, pen.pal.soft)
}

export const edgeStyle = (pen: Pen, slot: number, view: View): string => (view.bad.has(slot) ? pen.pal.bad : view.lock[slot] === 1 ? pen.pal.ink : pen.spot)

/* Input. */

export const cellAt = (p: Puzzle, x: number, y: number): number => {
  const cx = Math.floor(x)
  const cy = Math.floor(y)
  return cx < 0 || cy < 0 || cx >= p.w || cy >= p.h ? -1 : cy * p.w + cx
}

export const digitInput: Input = {
  drag: 'pan',
  tap(b, x, y) {
    const s = cellAt(b.p, x, y)
    b.select(s)
  },
}

/**
 * Tap to cycle a cell; drag to paint the same thing along the way. With `dots`, a drag always paints the
 * "stays empty" mark, for types where nobody would want a row of pieces.
 */
export function paint(tools: [string, string], opt: { skip?: (p: Puzzle, s: number) => boolean; dots?: boolean } = {}): Input {
  const brush = (b: Board, s: number): void => {
    const m = b.mem
    if (s < 0 || s === m.last) return
    if (opt.dots && m.ink === 1) {
      m.ink = 2
      b.put(m.first, 2)
    }
    m.last = s
    if (!opt.skip?.(b.p, s) && !b.locked(s) && b.v[s] === m.over) b.put(s, m.ink)
  }
  return {
    drag: 'act',
    tools,
    down(b, x, y, second) {
      const s = cellAt(b.p, x, y)
      b.mem = { ink: -1, over: -1, last: s, first: s, x, y }
      if (s < 0 || opt.skip?.(b.p, s) || b.locked(s)) return
      const v = b.v[s]
      b.mem.over = v
      b.mem.ink = second ? (v === 2 ? 0 : 2) : (v + 1) % 3
      b.put(s, b.mem.ink)
    },
    move(b, x, y) {
      const m = b.mem
      if (!m || m.ink < 0) return
      // Fast swipes arrive as a few far apart points; walk the cells between them.
      const n = Math.ceil(Math.max(Math.abs(x - m.x), Math.abs(y - m.y)) * 3)
      for (let k = 1; k <= n; k++) brush(b, cellAt(b.p, m.x + ((x - m.x) * k) / n, m.y + ((y - m.y) * k) / n))
      m.x = x
      m.y = y
    },
  }
}

/* Point lattices, used by everything that is drawn along lines. */

export class Lattice {
  readonly edges: number
  private across: number
  constructor(
    readonly W: number,
    readonly H: number,
  ) {
    this.across = (W - 1) * H
    this.edges = this.across + W * (H - 1)
  }
  ends(e: number): [number, number] {
    if (e < this.across) {
      const y = (e / (this.W - 1)) | 0
      const a = y * this.W + (e % (this.W - 1))
      return [a, a + 1]
    }
    const a = e - this.across
    return [a, a + this.W]
  }
  flat(e: number): boolean {
    return e < this.across
  }
  /** Edge to the right of point (x, y), or -1. */
  right(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.W - 1 || y >= this.H ? -1 : y * (this.W - 1) + x
  }
  /** Edge below point (x, y), or -1. */
  below(x: number, y: number): number {
    return x < 0 || y < 0 || x >= this.W || y >= this.H - 1 ? -1 : this.across + y * this.W + x
  }
  /** Up, right, down, left; -1 where the lattice ends. */
  around(p: number): [number, number, number, number] {
    const x = p % this.W
    const y = (p / this.W) | 0
    return [this.below(x, y - 1), this.right(x, y), this.below(x, y), this.right(x - 1, y)]
  }
  at(p: number): number[] {
    return this.around(p).filter((e) => e >= 0)
  }
  between(a: number, b: number): number {
    if (a > b) return this.between(b, a)
    const x = a % this.W
    const y = (a / this.W) | 0
    if (b === a + 1 && x < this.W - 1) return this.right(x, y)
    return b === a + this.W ? this.below(x, y) : -1
  }
  mid(e: number): [number, number] {
    const [a] = this.ends(e)
    const x = a % this.W
    const y = (a / this.W) | 0
    return this.flat(e) ? [x + 0.5, y] : [x, y + 0.5]
  }
  /** Nearest edge to a spot, or -1 when it is too far off. */
  nearest(x: number, y: number, reach = 0.5): number {
    let best = -1
    let d = reach
    for (let py = Math.floor(y) - 1; py <= Math.floor(y) + 1; py++)
      for (let px = Math.floor(x) - 1; px <= Math.floor(x) + 1; px++)
        for (const e of [this.right(px, py), this.below(px, py)]) {
          if (e < 0) continue
          const [mx, my] = this.mid(e)
          const dist = Math.abs(x - mx) + Math.abs(y - my)
          if (dist < d) {
            d = dist
            best = e
          }
        }
    return best
  }
}

const lattices = new Map<number, Lattice>()
export function lattice(W: number, H: number): Lattice {
  const key = W * 1000 + H
  let l = lattices.get(key)
  if (!l) lattices.set(key, (l = new Lattice(W, H)))
  return l
}

/**
 * Drag from point to point to draw a line. `cap` is how many lines may meet at a point; drawing
 * through a full point cuts the old line, and drawing back over a line rubs it out.
 */
export function route(tools: [string, string], cap: (p: Puzzle, at: number) => number): Input {
  const setFree = (b: Board, l: Lattice, at: number, keep: number): void => {
    const on = l.at(at).filter((e) => b.v[e] === 1 && e !== keep)
    let extra = on.length + 1 - cap(b.p, at)
    for (const e of on) if (extra > 0 && !b.locked(e)) b.put(e, 0), extra--
  }
  return {
    drag: 'act',
    tools,
    down(b, x, y, second) {
      const l = lattice(b.p.w, b.p.h)
      b.mem = { at: cellAt(b.p, x, y), from: [x, y], moved: false, second, trail: [] as number[] }
      if (second) {
        const e = l.nearest(x - 0.5, y - 0.5)
        if (e >= 0 && !b.locked(e)) b.put(e, b.v[e] === 2 ? 0 : 2)
        b.mem.at = -1
      }
    },
    move(b, x, y) {
      const l = lattice(b.p.w, b.p.h)
      const m = b.mem
      if (!m || m.at < 0) return
      // Walk one step at a time so fast drags do not skip cells.
      for (let guard = 0; guard < 40; guard++) {
        const to = cellAt(b.p, x, y)
        if (to < 0 || to === m.at) return
        const ax = m.at % b.p.w
        const ay = (m.at / b.p.w) | 0
        const dx = (to % b.p.w) - ax
        const dy = ((to / b.p.w) | 0) - ay
        const step = Math.abs(dx) >= Math.abs(dy) ? m.at + Math.sign(dx) : m.at + Math.sign(dy) * b.p.w
        const e = l.between(m.at, step)
        if (e < 0) return
        m.moved = true
        if (b.v[e] === 1) {
          if (b.locked(e)) {
            // Follow it, it stays.
          } else if (m.trail[m.trail.length - 1] === e || !m.trail.length) {
            b.put(e, 0)
            m.trail.pop()
            m.at = step
            continue
          }
        } else {
          if (b.locked(e)) return
          setFree(b, l, m.at, e)
          setFree(b, l, step, e)
          b.put(e, 1)
        }
        m.trail.push(e)
        m.at = step
      }
    },
    up(b) {
      const m = b.mem
      if (!m || m.moved || m.second || m.at < 0) return
      // A plain tap near a line toggles just that line.
      const l = lattice(b.p.w, b.p.h)
      const e = l.nearest(m.from[0] - 0.5, m.from[1] - 0.5, 0.35)
      if (e >= 0 && !b.locked(e)) b.put(e, (b.v[e] + 1) % 3)
    },
  }
}
