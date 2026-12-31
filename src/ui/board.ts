// dte:B11 mobileFirst, dte:B9 neverPunished
import { DEFS } from '../puzzles'
import type { Board, Def, Palette } from '../puzzles/types'
import { pen } from '../theme/pen'
import { tint } from '../theme/palette'
import { lockOf } from '../world/play'
import type { Work } from '../world/state'
import { sound } from './sound'

export interface BoardEvents {
  changed(): void
  selected(slot: number): void
  slipped(slot: number): void
  /** The player picked a spot for an aimed hint. */
  aimed(slot: number): void
}

type Snap = { v: number[]; n: number[] }

/** One finger draws or taps, two fingers pan and zoom. */
export class BoardView implements Board {
  readonly canvas = document.createElement('canvas')
  readonly def: Def
  sel = -1
  second = false
  notes = false
  /** One finger moves the board, for giant boards where dragging normally draws. */
  hand = false
  /** The next tap chooses where a hint goes. */
  aiming = false
  /** Solved: nothing on the board can change any more. */
  frozen = false
  /** The slot arrow keys are on, for types without a number pad. */
  cursor = -1
  mem: any = null
  bad: ReadonlySet<number> = new Set()
  private s = 30
  private ox = 0
  private oy = 0
  private fit = 30
  private w = 0
  private h = 0
  private dpr = 1
  private past: Snap[] = []
  private future: Snap[] = []
  private before: Snap | null = null
  private fingers = new Map<number, { x: number; y: number }>()
  private start: { x: number; y: number; id: number; second: boolean; live: boolean; panned: boolean; idle?: boolean } | null = null
  private hold = 0
  private sparks: { slot: number; at: number }[] = []
  private wave = 0
  private raf = 0

  constructor(
    readonly work: Work,
    private pal: () => Palette,
    private spot: () => string,
    private on: BoardEvents,
  ) {
    this.def = DEFS[work.p.t]
    this.canvas.className = 'board'
    this.canvas.setAttribute('aria-label', `${this.def.name} board`)
    this.listen()
    this.judge()
  }

  /* What puzzle types may touch. */
  get p() {
    return this.work.p
  }
  get v() {
    return this.work.v
  }
  locked(slot: number): boolean {
    return lockOf(this.work, slot) !== 0 || (this.work.slips > 0 && this.isMine && this.work.n[slot] === 1)
  }
  put(slot: number, value: number): void {
    if (this.work.v[slot] === value) return
    this.work.v[slot] = value
    if (value === 0 || value === this.def.blank) sound.clear()
    else sound.tap()
  }
  select(slot: number): void {
    this.sel = slot === this.sel ? -1 : slot
    this.on.selected(this.sel)
  }
  pin(slot: number): void {
    this.work.n[slot] = this.work.n[slot] ? 0 : 1
  }
  pinned(slot: number): boolean {
    return this.work.n[slot] !== 0
  }
  slip(slot: number): void {
    this.on.slipped(slot)
  }

  private get isMine(): boolean {
    return this.p.t === 'mines' || this.p.t === 'hexmines'
  }
  get zoomed(): boolean {
    return this.s > this.fit * 1.05
  }
  /** Too dense to tap comfortably when the whole board is on screen. */
  get dense(): boolean {
    return this.fit < 25
  }
  get canUndo(): boolean {
    return this.past.length > 0
  }
  get canRedo(): boolean {
    return this.future.length > 0
  }

  private snap(): Snap {
    return { v: this.work.v.slice(), n: this.work.n.slice() }
  }
  /** Wrap a change so it can be undone in one go. */
  edit(f: () => void): void {
    if (this.frozen) return
    const was = this.snap()
    f()
    this.keep(was)
  }
  private keep(was: Snap): void {
    if (was.v.every((x, i) => x === this.work.v[i]) && was.n.every((x, i) => x === this.work.n[i])) return void this.draw()
    this.past.push(was)
    if (this.past.length > 300) this.past.shift()
    this.future = []
    this.judge()
    this.draw()
    this.on.changed()
  }
  undo(back = true): void {
    if (this.frozen) return
    const [from, to] = back ? [this.past, this.future] : [this.future, this.past]
    const s = from.pop()
    if (!s) return
    to.push(this.snap())
    // Hints and slips stay: they were paid for.
    s.v.forEach((x, i) => {
      if (!this.locked(i)) this.work.v[i] = x
    })
    s.n.forEach((x, i) => {
      if (!this.locked(i)) this.work.n[i] = x
    })
    sound.clear()
    this.judge()
    this.draw()
    this.on.changed()
  }

  /** Type a digit into the picked cell, or as a pencil mark. */
  type(d: number): void {
    const s = this.sel
    const max = this.def.digits?.(this.p) ?? 0
    if (this.frozen || s < 0 || !max || d > max || this.locked(s)) return
    this.edit(() => {
      const { v, n } = this.work
      if (d === 0) {
        this.put(s, 0)
        n[s] = 0
      } else if (this.notes) {
        if (!v[s]) (n[s] ^= 1 << d), sound.tap()
      } else {
        n[s] = 0
        this.put(s, v[s] === d ? 0 : d)
        if (v[s] === d && this.def.faults) {
          // Pencil marks this digit rules out are rubbed out.
          for (let i = 0; i < n.length; i++) {
            if (!(n[i] & (1 << d)) || v[i]) continue
            v[i] = d
            const clash = this.def.faults(this.p, v)
            v[i] = 0
            if (clash.includes(i) && clash.includes(s)) n[i] &= ~(1 << d)
          }
        }
      }
    })
  }
  step(dx: number, dy: number): void {
    if (this.frozen) return
    const { w, h } = this.p
    if (!this.def.digits) return this.hop(dx, dy)
    const s = this.sel < 0 ? 0 : this.sel
    const x = Math.max(0, Math.min(w - 1, (s % w) + (this.sel < 0 ? 0 : dx)))
    const y = Math.max(0, Math.min(h - 1, Math.floor(s / w) + (this.sel < 0 ? 0 : dy)))
    this.sel = y * w + x
    this.on.selected(this.sel)
    this.draw()
  }

  /** Move the cursor to the closest slot in a direction. */
  private hop(dx: number, dy: number): void {
    const at = (i: number): [number, number] => this.def.where(this.p, i)
    if (this.cursor < 0) this.cursor = 0
    else {
      const [x, y] = at(this.cursor)
      let best = -1
      let cost = Infinity
      for (let i = 0; i < this.p.a.length; i++) {
        const [a, b] = at(i)
        const ahead = (a - x) * dx + (b - y) * dy
        const aside = Math.abs((a - x) * dy) + Math.abs((b - y) * dx)
        if (ahead > 0.1 && ahead + aside * 2.5 < cost) (cost = ahead + aside * 2.5), (best = i)
      }
      if (best >= 0) this.cursor = best
    }
    this.draw()
  }
  /** Press the slot under the cursor, as a tap would. */
  press(second: boolean): void {
    if (this.cursor < 0) return this.hop(0, 0)
    const [x, y] = this.def.where(this.p, this.cursor)
    if (this.aiming) return this.on.aimed(this.cursor)
    this.edit(() => {
      const { tap, down, up } = this.def.input
      if (tap) tap.call(this.def.input, this, x, y, second || this.second)
      else {
        down?.call(this.def.input, this, x, y, second || this.second)
        up?.call(this.def.input, this)
        this.mem = null
      }
    })
  }

  judge(): void {
    const bad = new Set(this.def.faults?.(this.p, this.work.v) ?? [])
    if (this.isMine && this.work.slips) this.work.n.forEach((x, i) => x && bad.add(i))
    this.bad = bad
  }
  spark(slot: number): void {
    this.sparks.push({ slot, at: performance.now() })
    const [x, y] = this.def.where(this.p, slot)
    const [px, py] = [x * this.s + this.ox, y * this.s + this.oy]
    // Bring it into view when zoomed in.
    if (px < 20 || py < 20 || px > this.w - 20 || py > this.h - 20) {
      this.ox += this.w / 2 - px
      this.oy += this.h / 2 - py
      this.clamp()
    }
    this.animate()
  }
  celebrate(): void {
    this.wave = performance.now()
    this.sel = -1
    this.animate()
  }
  private animate(): void {
    cancelAnimationFrame(this.raf)
    const go = (): void => {
      this.draw()
      if (this.sparks.length || this.wave) this.raf = requestAnimationFrame(go)
    }
    go()
  }

  /* Size, pan and zoom. */

  resize(): void {
    const box = this.canvas.parentElement!.getBoundingClientRect()
    if (!box.width || !box.height) return
    const [x0, y0, x1, y1] = this.def.bounds(this.p)
    const was = { s: this.s, fit: this.fit, cx: (this.w / 2 - this.ox) / this.s, cy: (this.h / 2 - this.oy) / this.s, had: this.w > 0 }
    this.w = box.width
    this.h = box.height
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    this.canvas.width = Math.round(this.w * this.dpr)
    this.canvas.height = Math.round(this.h * this.dpr)
    this.fit = Math.min((this.w - 16) / (x1 - x0), (this.h - 16) / (y1 - y0), 72)
    if (was.had) {
      this.s = Math.max(this.fit, was.s * (was.s > was.fit * 1.05 ? 1 : this.fit / was.fit))
      this.ox = this.w / 2 - was.cx * this.s
      this.oy = this.h / 2 - was.cy * this.s
    } else {
      // Dense boards open zoomed in, at the top left where the clues are.
      this.s = this.dense ? 34 : this.fit
      this.ox = 8 - x0 * this.s
      this.oy = 8 - y0 * this.s
    }
    this.clamp()
    this.draw()
  }
  fitAll(): void {
    this.s = this.zoomed || !this.dense ? this.fit : 34
    const [x0, y0, x1, y1] = this.def.bounds(this.p)
    this.ox = this.w / 2 - ((x0 + x1) / 2) * this.s
    this.oy = this.h / 2 - ((y0 + y1) / 2) * this.s
    this.clamp()
    this.draw()
  }
  private clamp(): void {
    const [x0, y0, x1, y1] = this.def.bounds(this.p)
    const axis = (o: number, a: number, b: number, size: number): number => {
      const len = (b - a) * this.s
      if (len <= size - 8) return (size - len) / 2 - a * this.s
      return Math.max(size - 8 - b * this.s, Math.min(8 - a * this.s, o))
    }
    this.ox = axis(this.ox, x0, x1, this.w)
    this.oy = axis(this.oy, y0, y1, this.h)
  }
  private zoomAt(f: number, x: number, y: number): void {
    const s = Math.max(this.fit, Math.min(Math.max(this.def.sticky ? 44 : 72, this.fit), this.s * f))
    this.ox = x - ((x - this.ox) / this.s) * s
    this.oy = y - ((y - this.oy) / this.s) * s
    this.s = s
    this.clamp()
    this.draw()
  }

  /* Fingers. */

  private listen(): void {
    const c = this.canvas
    const at = (e: PointerEvent): { x: number; y: number } => {
      const b = c.getBoundingClientRect()
      return { x: e.clientX - b.left, y: e.clientY - b.top }
    }
    const unit = (p: { x: number; y: number }): [number, number] => [(p.x - this.ox) / this.s, (p.y - this.oy) / this.s]
    /** Is this spot on clues that ride along the screen edge? */
    const covered = (x: number, y: number): boolean => {
      if (!this.def.sticky) return false
      const [x0, y0] = this.def.bounds(this.p)
      return x < Math.max(0, -this.ox / this.s - x0) || y < Math.max(0, -this.oy / this.s - y0)
    }
    const draws = (): boolean => this.def.input.drag === 'act' && !this.hand && !this.aiming
    const begin = (): void => {
      const st = this.start
      if (!st || st.live) return
      st.live = true
      this.before = this.snap()
      const [x, y] = unit(st)
      if (covered(x, y)) st.idle = true
      else this.def.input.down?.(this, x, y, st.second || this.second)
      this.judge()
      this.draw()
    }
    const cancel = (): void => {
      clearTimeout(this.hold)
      if (this.start?.live && this.before) {
        // A hint bought mid-stroke stays where it is.
        this.before.v.forEach((x, i) => this.locked(i) || (this.work.v[i] = x))
        this.before.n.forEach((x, i) => this.locked(i) || (this.work.n[i] = x))
        this.judge()
        this.draw()
      }
      this.before = null
      this.start = null
      this.mem = null
    }
    c.addEventListener('contextmenu', (e) => e.preventDefault())
    c.addEventListener('pointerdown', (e) => {
      sound.wake()
      if (this.frozen) return
      this.cursor = -1
      c.setPointerCapture(e.pointerId)
      const p = at(e)
      this.fingers.set(e.pointerId, p)
      if (this.fingers.size > 1) return cancel()
      this.start = { ...p, id: e.pointerId, second: e.button === 2, live: false, panned: false }
      if (draws()) this.hold = window.setTimeout(begin, 110)
      else if (!this.aiming && !this.hand && this.def.input.tap)
        this.hold = window.setTimeout(() => {
          const st = this.start
          if (!st || st.panned) return
          // A long press is the second tool.
          navigator.vibrate?.(12)
          const [x, y] = unit(st)
          this.edit(() => this.def.input.tap?.(this, x, y, !this.second))
          this.start = null
        }, 420)
    })
    c.addEventListener('pointermove', (e) => {
      const old = this.fingers.get(e.pointerId)
      if (!old) return
      const p = at(e)
      const all = [...this.fingers.values()]
      this.fingers.set(e.pointerId, p)
      if (all.length === 2) {
        const [a, b] = all
        const [q, r] = [...this.fingers.values()]
        this.ox += (p.x - old.x) / 2
        this.oy += (p.y - old.y) / 2
        this.zoomAt(Math.hypot(q.x - r.x, q.y - r.y) / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), (q.x + r.x) / 2, (q.y + r.y) / 2)
        return
      }
      const st = this.start
      if (!st) return
      const far = Math.hypot(p.x - st.x, p.y - st.y)
      if (draws()) {
        if (!st.live && far > 5) clearTimeout(this.hold), begin()
        if (st.live && !st.idle) {
          const [x, y] = unit(p)
          if (covered(x, y)) return
          this.def.input.move?.(this, x, y)
          this.judge()
          this.draw()
        }
        return
      }
      if (far > 7 && !st.panned) (st.panned = true), clearTimeout(this.hold)
      if (st.panned) {
        this.ox += p.x - old.x
        this.oy += p.y - old.y
        this.clamp()
        this.draw()
      }
    })
    const end = (e: PointerEvent): void => {
      if (!this.fingers.delete(e.pointerId)) return
      clearTimeout(this.hold)
      const st = this.start
      if (!st || st.id !== e.pointerId) return
      if (e.type === 'pointercancel') return cancel()
      if (this.aiming) {
        if (!st.panned) this.aimAt(...unit(st))
        this.start = null
        return
      }
      if (draws()) {
        begin()
        if (!st.idle) this.def.input.up?.(this)
        this.mem = null
        const was = this.before
        this.before = null
        if (was) this.keep(was)
      } else if (!st.panned) {
        const [x, y] = unit(st)
        this.edit(() => {
          if (this.def.input.tap) this.def.input.tap(this, x, y, st.second || this.second)
          else if (!this.hand) this.def.input.down?.(this, x, y, st.second || this.second), this.def.input.up?.(this)
        })
      }
      this.start = null
    }
    c.addEventListener('pointerup', end)
    c.addEventListener('pointercancel', end)
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      const b = c.getBoundingClientRect()
      this.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - b.left, e.clientY - b.top)
    }, { passive: false })
  }
  private aimAt(x: number, y: number): void {
    let best = -1
    let d = 0.9
    for (let i = 0; i < this.p.a.length; i++) {
      if (this.locked(i)) continue
      const [a, b] = this.def.where(this.p, i)
      const q = Math.hypot(a - x, b - y)
      if (q < d) (d = q), (best = i)
    }
    if (best >= 0) this.on.aimed(best)
  }

  /* Drawing. */

  draw(): void {
    const g = this.canvas.getContext('2d')!
    const pal = this.pal()
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, this.w, this.h)
    g.translate(this.ox, this.oy)
    const lock = this.p.a.map((_, i) => (this.isMine && this.bad.has(i) ? 0 : lockOf(this.work, i)))
    const k = pen(g, this.s, pal, this.spot())
    this.def.draw(k, this.p, { v: this.work.v, lock, notes: this.work.n, sel: this.sel, bad: this.bad, ghost: this.mem?.ghost, corner: [-this.ox / this.s, -this.oy / this.s] })
    if (this.cursor >= 0) {
      const [x, y] = this.def.where(this.p, this.cursor)
      k.disc(x, y, 0.42, null, pal.ink, 0.09)
      k.disc(x, y, 0.42, null, pal.marker, 0.045)
    }
    const now = performance.now()
    this.sparks = this.sparks.filter((p) => now - p.at < 900)
    for (const p of this.sparks) {
      const t = (now - p.at) / 900
      const [x, y] = this.def.where(this.p, p.slot)
      k.disc(x, y, 0.4 + t * 1.6, null, tint(pal.dark ? pal.ink : pal.marker, (1 - t) * 0.95), 0.2 * (1 - t))
      k.disc(x, y, 0.4 + t * 0.9, null, tint(pal.ink, (1 - t) * 0.6), 0.06)
    }
    if (this.wave) {
      const t = (now - this.wave) / 1100
      const [x0, y0, x1, y1] = this.def.bounds(this.p)
      const at = y0 + (y1 - y0) * (1.6 * t - 0.3)
      const step = 15 / this.s
      for (let y = y0; y < y1; y += step)
        for (let x = x0; x < x1; x += step) {
          const near = 1 - Math.abs(y - at) / ((y1 - y0) * 0.22 + 0.5)
          if (near > 0) k.disc(x + step / 2, y + step / 2, near * step * 0.62, this.spot())
        }
      if (t > 1.05) this.wave = 0
    }
  }
}
