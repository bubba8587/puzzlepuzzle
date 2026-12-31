// dte:B1 hexTorus, dte:B5 tilesPlayThemselves, dte:B8 puzzleBookLook, dte:B11 mobileFirst, dte:C3 closedLoops
import { Rng } from '../engine/rng'
import { DEFS } from '../puzzles'
import { type Palette, type Puzzle, rightAt } from '../puzzles/types'
import { INKS, inkOf, tint } from '../theme/palette'
import { FONT, halftone, pen, trefoil } from '../theme/pen'
import { closedLines, tileRate } from '../world/economy'
import { lockOf } from '../world/play'
import { isLit, isOpen, type State } from '../world/state'
import { coords, DIRS, isCentre, LINES, linesThrough, mod, regionOf, SIZE, tileAt } from '../world/torus'
import { bend, OUTLINE, reach, smooth, type P3, type Pose } from './curl'
import { fmt } from './dom'
import { doodle } from './gen'
import { sound } from './sound'

const R3 = Math.sqrt(3)
const LINE_DIRS: [number, number][] = [[1, 0], [0, 1], [1, -1]]

/** The little board on a tile. */
interface Mini {
  p: Puzzle | null
  busy: boolean
  order: number[]
  v: number[]
  step: number
  run: number
  canvas: HTMLCanvasElement
  key: string
}

export interface MapEvents {
  pick(tile: number | null): void
}

export class WorldMap {
  readonly canvas: HTMLCanvasElement
  sel = -1
  /** 0 flat, 1 rolled up. */
  private m = 0
  private goal = 0
  private cam = { x: 0, y: 0, z: 58 }
  private to: { x: number; y: number; z: number } | null = null
  private pose: Pose = { m: 0, spin: 0, roll: 0, tilt: 0.92 }
  private turn: { spin: number; roll: number } | null = null
  private touchedTorus = 0
  private minis = new Map<number, Mini>()
  private pops: { tile: number; text: string; at: number }[] = []
  private bursts = new Map<number, number>()
  private w = 0
  private h = 0
  private dpr = 1
  /** Space at the bottom covered by a sheet. */
  private cover = 0
  private fingers = new Map<number, { x: number; y: number }>()
  private drag: { moved: number; vx: number; vy: number; t: number } | null = null
  private dirty = true
  private lastDraw = 0
  private hidden = false
  private polys: { tile: number; pts: [number, number][]; z: number }[] = []

  constructor(
    private state: () => State,
    private pal: () => Palette,
    private on: MapEvents,
  ) {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'map'
    this.canvas.setAttribute('role', 'img')
    this.canvas.setAttribute('aria-label', 'Map of puzzle tiles')
    this.listen()
    const loop = (t: number): void => {
      requestAnimationFrame(loop)
      if (!this.hidden) this.frame(t)
    }
    requestAnimationFrame(loop)
  }

  get rolled(): boolean {
    return this.goal === 1
  }
  hide(yes: boolean): void {
    this.hidden = yes
    this.dirty = true
  }
  touch(): void {
    this.dirty = true
  }
  setCover(px: number): void {
    this.cover = px
    this.dirty = true
  }
  /** Forget drawn boards, after a theme change or a new lap. */
  reset(): void {
    this.minis.clear()
    this.dirty = true
  }
  forget(tile: number): void {
    this.minis.delete(tile)
    this.dirty = true
  }
  burst(tile: number): void {
    this.bursts.set(tile, performance.now())
  }

  roll(up: boolean): void {
    if (up && this.goal === 0) {
      this.pose.spin = 0
      this.pose.roll = 0
      this.turn = null
      // Start from the copy of the map that has the current view in its middle.
      this.touchedTorus = performance.now()
    }
    this.goal = up ? 1 : 0
    if (!up) this.turn = { spin: 0, roll: 0 }
    this.dirty = true
  }

  /** Bring a tile to the middle of what is visible. */
  focus(tile: number, z?: number): void {
    const [q, r] = coords(tile)
    if (this.goal === 1) {
      const wrap = (x: number): number => x - Math.round(x)
      const near = (from: number, to: number, turn: number): number => to + Math.round((from - to) / turn) * turn
      this.turn = { spin: near(this.pose.spin, -wrap(q / 7) * Math.PI * 2, Math.PI * 2), roll: near(this.pose.roll, -wrap(r / 7) - 0.05, 1) }
      this.touchedTorus = performance.now()
      return
    }
    const [cq, cr] = this.axial(this.cam.x, this.cam.y)
    const copies: [number, number][] = []
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) copies.push([q + 7 * (Math.round((cq - q) / 7) + a), r + 7 * (Math.round((cr - r) / 7) + b)])
    const spots = copies.map(([a, b]) => this.world(a, b))
    spots.sort((a, b) => Math.hypot(a[0] - this.cam.x, a[1] - this.cam.y) - Math.hypot(b[0] - this.cam.x, b[1] - this.cam.y))
    this.to = { x: spots[0][0], y: spots[0][1], z: z ?? this.cam.z }
    this.dirty = true
  }
  /** Fit a whole flower on screen. */
  home(tile = 0): void {
    this.focus(tile, Math.min(this.w / 5.5, (this.h - this.cover) / 6.2, 92))
  }
  /** Fit the flower and the ring of regions around it. */
  wide(tile = 0): void {
    this.focus(tile, Math.min(this.w / 11.5, (this.h - this.cover) / 13, 60))
  }

  resize(): void {
    const box = this.canvas.getBoundingClientRect()
    const first = this.w === 0
    this.w = box.width
    this.h = box.height
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5)
    this.canvas.width = Math.round(this.w * this.dpr)
    this.canvas.height = Math.round(this.h * this.dpr)
    if (first) {
      this.home()
      if (this.to) (this.cam = { ...this.to }), (this.to = null)
    }
    this.dirty = true
  }

  /* Coordinates. */

  private world(q: number, r: number): [number, number] {
    return [R3 * (q + r / 2), 1.5 * r]
  }
  private axial(x: number, y: number): [number, number] {
    const r = y / 1.5
    return [x / R3 - r / 2, r]
  }
  private centre(): [number, number] {
    return [this.w / 2, (this.h - this.cover) / 2 + 20]
  }
  private hit(px: number, py: number): number {
    const [cx, cy] = this.centre()
    if (this.m > 0.5) {
      for (let i = this.polys.length - 1; i >= 0; i--) {
        const { pts, tile } = this.polys[i]
        let inside = false
        for (let a = 0, b = pts.length - 1; a < pts.length; b = a++)
          if (pts[a][1] > py !== pts[b][1] > py && px < ((pts[b][0] - pts[a][0]) * (py - pts[a][1])) / (pts[b][1] - pts[a][1]) + pts[a][0]) inside = !inside
        if (inside) return tile
      }
      return -1
    }
    const [q, r] = this.axial(this.cam.x + (px - cx) / this.cam.z, this.cam.y + (py - cy) / this.cam.z)
    let [a, b] = [Math.round(q), Math.round(r)]
    const c = Math.round(-q - r)
    const [dq, dr, dc] = [Math.abs(a - q), Math.abs(b - r), Math.abs(c + q + r)]
    if (dq > dr && dq > dc) a = -b - c
    else if (dr > dc) b = -a - c
    return tileAt(a, b)
  }

  /* Touch, mouse and wheel. */

  private listen(): void {
    const c = this.canvas
    const at = (e: PointerEvent): { x: number; y: number } => {
      const b = c.getBoundingClientRect()
      return { x: e.clientX - b.left, y: e.clientY - b.top }
    }
    c.addEventListener('pointerdown', (e) => {
      sound.wake()
      c.setPointerCapture(e.pointerId)
      this.fingers.set(e.pointerId, at(e))
      this.to = null
      this.turn = null
      this.drag = { moved: this.fingers.size > 1 ? 99 : 0, vx: 0, vy: 0, t: performance.now() }
    })
    c.addEventListener('pointermove', (e) => {
      const old = this.fingers.get(e.pointerId)
      if (!old || !this.drag) return
      const now = at(e)
      const before = [...this.fingers.values()]
      this.fingers.set(e.pointerId, now)
      const [dx, dy] = [(now.x - old.x) / before.length, (now.y - old.y) / before.length]
      this.drag.moved += Math.hypot(dx, dy)
      if (this.drag.moved < 6) return
      const dt = Math.max(1, performance.now() - this.drag.t)
      this.drag.t = performance.now()
      this.drag.vx = this.drag.vx * 0.6 + (dx / dt) * 0.4
      this.drag.vy = this.drag.vy * 0.6 + (dy / dt) * 0.4
      this.shift(dx, dy)
      if (before.length === 2) {
        const [a, b] = before
        const [p, q] = [...this.fingers.values()]
        this.zoom(Math.hypot(p.x - q.x, p.y - q.y) / Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), (p.x + q.x) / 2, (p.y + q.y) / 2)
      }
      this.dirty = true
    })
    const end = (e: PointerEvent): void => {
      if (!this.fingers.delete(e.pointerId) || this.fingers.size || !this.drag) return
      const d = this.drag
      this.drag = null
      if (d.moved < 8 && e.type === 'pointerup') {
        const p = at(e)
        const tile = this.hit(p.x, p.y)
        this.on.pick(tile < 0 ? null : tile)
      } else if (performance.now() - d.t < 60 && this.m < 0.5) this.to = { x: this.cam.x - (d.vx * 180) / this.cam.z, y: this.cam.y - (d.vy * 180) / this.cam.z, z: this.cam.z }
      this.touchedTorus = performance.now()
    }
    c.addEventListener('pointerup', end)
    c.addEventListener('pointercancel', end)
    c.addEventListener('wheel', (e) => {
      e.preventDefault()
      const b = c.getBoundingClientRect()
      this.to = null
      this.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX - b.left, e.clientY - b.top)
    }, { passive: false })
  }
  private shift(dx: number, dy: number): void {
    if (this.m > 0.5) {
      this.pose.spin += dx * 0.008
      this.pose.roll += dy * 0.0016
      return
    }
    this.cam.x -= dx / this.cam.z
    this.cam.y -= dy / this.cam.z
  }
  private zoom(f: number, px: number, py: number): void {
    if (this.m > 0.5) return
    const [cx, cy] = this.centre()
    const z = Math.max(15, Math.min(130, this.cam.z * f))
    const k = 1 / this.cam.z - 1 / z
    this.cam.x += (px - cx) * k
    this.cam.y += (py - cy) * k
    this.cam.z = z
    this.dirty = true
  }

  /* Drawing. */

  private frame(t: number): void {
    const dt = Math.min(60, t - this.lastDraw)
    const busy = this.dirty || this.to || this.turn || this.m !== this.goal || this.fingers.size || this.bursts.size || this.pops.length || this.goal === 1
    if (!busy && t - this.lastDraw < 45) return
    this.lastDraw = t
    this.dirty = false
    if (this.to) {
      const k = 1 - Math.exp(-dt / 110)
      const c = this.cam
      c.x += (this.to.x - c.x) * k
      c.y += (this.to.y - c.y) * k
      c.z *= (this.to.z / c.z) ** k
      if (Math.abs(this.to.x - c.x) + Math.abs(this.to.y - c.y) < 0.004 && Math.abs(this.to.z / c.z - 1) < 0.004) this.to = null
    }
    if (this.turn) {
      const k = 1 - Math.exp(-dt / 160)
      this.pose.spin += (this.turn.spin - this.pose.spin) * k
      this.pose.roll += (this.turn.roll - this.pose.roll) * k
      if (Math.abs(this.turn.spin - this.pose.spin) + Math.abs(this.turn.roll - this.pose.roll) < 0.002) {
        this.pose.spin = this.turn.spin
        this.pose.roll = this.turn.roll
        this.turn = null
      }
    } else if (this.goal === 1 && !this.fingers.size && t - this.touchedTorus > 2500) this.pose.spin += dt * 0.00016
    if (this.m !== this.goal && !(this.goal === 0 && this.turn)) {
      const step = dt / (this.goal ? 3200 : 1500)
      this.m = this.goal ? Math.min(1, this.m + step) : Math.max(0, this.m - step)
    }
    const g = this.canvas.getContext('2d')!
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    g.clearRect(0, 0, this.w, this.h)
    this.work(t)
    // The flat map fades into the sheet that is about to bend.
    if (this.m < 0.1) this.drawFlat(g, t)
    if (this.m > 0) {
      g.globalAlpha = Math.min(1, this.m / 0.1)
      if (this.m < 0.1) {
        g.fillStyle = this.pal().paper
        g.fillRect(0, 0, this.w, this.h)
      }
      this.drawTorus(g, t)
      g.globalAlpha = 1
    }
  }

  private spot(tile: number): string {
    return inkOf(this.pal(), this.state().regions[regionOf(tile)].family)
  }

  private drawFlat(g: CanvasRenderingContext2D, t: number): void {
    const s = this.state()
    const pal = this.pal()
    const z = this.cam.z
    const [cx, cy] = this.centre()
    // The dot grid moves with the paper.
    const gap = 26
    g.fillStyle = pal.dot
    const [ox, oy] = [(((cx - this.cam.x * z) % gap) + gap) % gap, (((cy - this.cam.y * z) % gap) + gap) % gap]
    for (let y = oy - gap; y < this.h + gap; y += gap) for (let x = ox - gap; x < this.w + gap; x += gap) g.fillRect(x - 0.8, y - 0.8, 1.6, 1.6)

    const spots: { tile: number; x: number; y: number }[] = []
    const r0 = Math.floor((this.cam.y - cy / z) / 1.5) - 1
    const r1 = Math.ceil((this.cam.y + (this.h - cy) / z) / 1.5) + 1
    for (let r = r0; r <= r1; r++) {
      const q0 = Math.floor((this.cam.x - cx / z) / R3 - r / 2) - 1
      const q1 = Math.ceil((this.cam.x + (this.w - cx) / z) / R3 - r / 2) + 1
      for (let q = q0; q <= q1; q++) {
        const [wx, wy] = this.world(q, r)
        spots.push({ tile: tileAt(q, r), x: cx + (wx - this.cam.x) * z, y: cy + (wy - this.cam.y) * z })
      }
    }
    const closed = new Set(closedLines(s))
    const seen = this.sel >= 0 && isOpen(s, this.sel) && s.told.includes('torus') ? new Set(linesThrough(this.sel)) : new Set<number>()
    for (const { tile, x, y } of spots) this.bands(g, tile, x, y, z, closed, seen, t)
    for (const { tile, x, y } of spots) this.drawTile(g, s, pal, tile, x, y, z, t)
    for (const { tile, x, y } of spots) {
      for (const p of this.pops)
        if (p.tile === tile) {
          const k = (t - p.at) / 1300
          g.globalAlpha = Math.max(0, 1 - k * k)
          this.label(g, p.text, x, y - z * (0.55 + k * 0.55), Math.max(11, z * 0.2), this.spot(tile))
          g.globalAlpha = 1
        }
    }
    this.pops = this.pops.filter((p) => t - p.at < 1300)
  }

  private label(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, color: string, weight = 750): void {
    g.font = `${weight} ${px}px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.strokeStyle = this.pal().paper
    g.lineWidth = px * 0.3
    g.strokeText(text, x, y)
    g.fillStyle = color
    g.fillText(text, x, y)
  }

  /** Lines of seven, running under the tiles: solid once closed, sketched for the picked tile. */
  private bands(g: CanvasRenderingContext2D, tile: number, x: number, y: number, z: number, closed: Set<number>, seen: Set<number>, t: number): void {
    for (const k of linesThrough(tile)) {
      const on = closed.has(k)
      if (!on && !seen.has(k)) continue
      const d = LINE_DIRS[Math.floor(k / 7)]
      const [dx, dy] = this.world(d[0], d[1])
      g.lineCap = 'butt'
      g.beginPath()
      g.moveTo(x - (dx * z) / 2, y - (dy * z) / 2)
      g.lineTo(x + (dx * z) / 2, y + (dy * z) / 2)
      g.strokeStyle = on ? this.pal().ink : this.pal().faint
      g.lineWidth = z * (on ? 0.3 : 0.12)
      g.stroke()
      if (on) {
        g.strokeStyle = this.pal().marker
        g.lineWidth = z * 0.12
        g.setLineDash([z * 0.22, z * (R3 / 6) - z * 0.22 + z * 0.06])
        g.lineDashOffset = -((t / 1000) * z * 0.35)
        g.stroke()
        g.setLineDash([])
      }
    }
  }

  private hex(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    g.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3
      const [px, py] = [x + r * Math.sin(a), y - r * Math.cos(a)]
      if (i) g.lineTo(px, py)
      else g.moveTo(px, py)
    }
    g.closePath()
  }

  private drawTile(g: CanvasRenderingContext2D, s: State, pal: Palette, tile: number, x: number, y: number, z: number, t: number): void {
    const region = s.regions[regionOf(tile)]
    const spot = this.spot(tile)
    const r = z * 0.92
    const knot = isCentre(tile)
    const lit = isLit(s, tile)
    const picked = tile === this.sel
    g.lineJoin = 'round'
    if (!region.open) {
      const choose = s.keys > 0
      this.hex(g, x, y, r * 0.96)
      if (choose) (g.fillStyle = tint(spot, 0.13)), g.fill()
      g.setLineDash([z * 0.07, z * 0.11])
      g.strokeStyle = choose || picked ? spot : pal.faint
      g.lineWidth = Math.max(1, z * 0.028)
      g.stroke()
      g.setLineDash([])
      if (knot) {
        trefoil(g, x, y, r * 0.55, choose ? spot : pal.faint, pal.paper)
        if (choose && z > 22) this.label(g, FAMILY[region.family], x, y + r * 0.95, Math.max(12, z * 0.3), spot)
      }
      return
    }
    if (picked) {
      this.hex(g, x, y, r + z * 0.09)
      g.strokeStyle = pal.marker
      g.lineWidth = z * 0.16
      g.stroke()
    }
    this.hex(g, x, y, r)
    g.fillStyle = knot && !lit ? pal.ink : pal.raised
    g.fill()
    const born = this.bursts.get(tile)
    const pop = born === undefined ? 1 : Math.min(1, (t - born) / 700)
    if (pop >= 1) this.bursts.delete(tile)
    if (lit) {
      // The colour plate sits a touch off the outline, like a cheap press.
      const rank = knot ? 6 : s.tiles[tile].rank
      const slip = z * 0.045
      g.save()
      this.hex(g, x + slip, y + slip, r * (0.2 + 0.8 * smooth(pop)))
      g.clip()
      g.fillStyle = tint(spot, 0.12 + rank * 0.018)
      g.fillRect(x - z * 1.1, y - z * 1.1, z * 2.2, z * 2.2)
      g.translate(x, y)
      g.fillStyle = halftone(g, spot, Math.min(0.95, 0.16 + rank * 0.095), Math.max(3, z * 0.085))
      g.fillRect(-z * 1.1, -z * 1.1, z * 2.2, z * 2.2)
      g.restore()
    }
    this.hex(g, x, y, r)
    g.strokeStyle = pal.ink
    g.lineWidth = Math.max(1.2, z * (lit || knot ? 0.045 : 0.03))
    g.stroke()
    if (knot) return this.drawKnot(g, s, pal, tile, x, y, r, lit, spot, t)

    if (z < 20) return
    const mini = this.minis.get(tile)
    const [bw, bh] = [z * 1.3, z * 1.06]
    if (mini?.p) {
      const c = mini.canvas
      const k = Math.min(bw / c.width, bh / c.height)
      const [w, h] = [c.width * k, c.height * k]
      const by = y - (z > 36 ? z * 0.06 : 0)
      if (lit) {
        g.fillStyle = pal.raised
        g.beginPath()
        g.roundRect(x - w / 2 - z * 0.05, by - h / 2 - z * 0.05, w + z * 0.1, h + z * 0.1, z * 0.06)
        g.fill()
      }
      g.globalAlpha = lit || s.work[tile] ? 1 : 0.62
      g.drawImage(c, x - w / 2, by - h / 2, w, h)
      g.globalAlpha = 1
    }
    if (z > 36) {
      const name = DEFS[s.tiles[tile].type].name
      const px = z * 0.185
      if (lit) this.tag(g, name, x, y + z * 0.635, px, pal.raised, pal.ink)
      else this.label(g, name, x, y + z * 0.635, px, pal.soft, 650)
      const rank = s.tiles[tile].rank
      for (let i = 0; i < rank; i++) {
        g.beginPath()
        g.arc(x + (i - (rank - 1) / 2) * z * 0.115, y - z * 0.71, z * 0.04, 0, 7)
        g.fillStyle = pal.ink
        g.fill()
      }
      if (s.work[tile]) this.tag(g, 'in progress', x, y - z * (rank ? 0.56 : 0.68), z * 0.145, pal.marker, pal.dark ? pal.ink : '#1c1b20')
    }
  }
  private tag(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, back: string, front: string): void {
    g.font = `700 ${px}px ${FONT}`
    const w = g.measureText(text).width + px * 0.8
    g.fillStyle = back
    g.beginPath()
    g.roundRect(x - w / 2, y - px * 0.68, w, px * 1.36, px * 0.35)
    g.fill()
    g.fillStyle = front
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(text, x, y + px * 0.05)
  }

  private drawKnot(g: CanvasRenderingContext2D, s: State, pal: Palette, tile: number, x: number, y: number, r: number, done: boolean, spot: string, t: number): void {
    const born = this.bursts.get(tile)
    const open = done ? (born === undefined ? 1 : smooth((t - born) / 700)) : 0
    if (done) {
      g.beginPath()
      g.arc(x, y, r * 0.62, 0, 7)
      g.fillStyle = pal.raised
      g.fill()
      trefoil(g, x, y, r * 0.42, spot, pal.raised, open)
      return
    }
    const w = s.work[tile]
    trefoil(g, x, y, r * 0.56, w ? spot : pal.paper, pal.ink, 0, w ? 0 : Math.sin(t / 2400) * 0.05)
    if (!w) return
    const def = DEFS[w.p.t]
    let right = 0
    for (let i = 0; i < w.p.a.length; i++) if (lockOf(w, i) !== 1 && !rightAt(def, w.p, i, 0) && w.v[i] !== 0) right++
    const share = Math.min(1, right / Math.max(1, w.total))
    // How much of the Knot is filled in, right or wrong.
    g.beginPath()
    g.arc(x, y, r * 0.72, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2)
    g.strokeStyle = pal.marker
    g.lineWidth = r * 0.07
    g.stroke()
  }

  /* The little boards. */

  private work(t: number): void {
    const s = this.state()
    const pal = this.pal()
    const z = this.cam.z
    const size = Math.max(40, Math.min(220, Math.round((z * 1.3 * this.dpr) / 24) * 24))
    for (let i = 0; i < SIZE; i++) {
      if (isCentre(i) || !isOpen(s, i)) continue
      const tile = s.tiles[i]
      const own = s.work[i]
      const type = tile.type
      let m = this.minis.get(i)
      if (!m) this.minis.set(i, (m = { p: null, busy: false, order: [], v: [], step: -1, run: 0, canvas: document.createElement('canvas'), key: '' }))
      if (!m.p && !m.busy) this.fetch(i, m)
      if (!m.p) continue
      const len = 11_000 + ((i * 2657) % 9000)
      const at = t / len + i * 0.37
      const run = Math.floor(at)
      const lit = tile.rank > 0
      if (lit && m.run && run !== m.run) {
        const got = (tileRate(s, i) * len) / 1000
        if (this.m === 0 && z > 26) this.pops.push({ tile: i, text: `+${fmt(got, got < 10)}`, at: t })
        sound.tile(i, tile.rank)
        // A new board every few runs, so the map never quite repeats.
        if (run % 3 === 0) this.fetch(i, m)
        this.arrange(m, run + i)
      }
      m.run = run
      const step = own || !lit ? -2 : Math.min(m.order.length, Math.floor((at - run) * 1.15 * m.order.length))
      const key = `${size}${pal.dark}${own ? `w${own.v.reduce((x, y, k) => (x * 31 + y * (k + 1)) | 0, 7)}` : lit}${type}`
      if (step === m.step && key === m.key) continue
      if (this.m > 0 && key === m.key) continue
      m.step = step
      m.key = key
      this.drawMini(i, m, own ? own.p : m.p, own ? own.v : m.v, step, size, own ? (k) => lockOf(own, k) : null)
    }
  }
  private fetch(i: number, m: Mini): void {
    const s = this.state()
    const type = s.tiles[i].type
    m.busy = true
    const seed = (s.seed ^ (i * 7919) ^ (m.run * 104729)) >>> 0
    void doodle(type, DEFS[type].step(s.tiles[i].rank > 4 ? 2 : 1), seed).then(
      (p) => {
        m.busy = false
        if (this.state().tiles[i].type !== type) return
        m.p = p
        m.step = -1
        this.arrange(m, seed)
        this.dirty = true
      },
      () => (m.busy = false),
    )
  }
  private arrange(m: Mini, seed: number): void {
    const p = m.p!
    const def = DEFS[p.t]
    const given = new Set(p.g)
    const todo = p.a.flatMap((_, k) => (!given.has(k) && !rightAt(def, p, k, 0) ? [k] : []))
    // Mostly in reading order, with some jumping about, like a person would.
    const rng = new Rng(seed)
    const at = new Map(todo.map((k) => [k, def.where(p, k)[1] * 3 + def.where(p, k)[0] + rng.next() * 9]))
    m.order = todo.sort((a, b) => at.get(a)! - at.get(b)!)
    m.v = p.a.map((v, k) => (given.has(k) ? v : 0))
  }
  private drawMini(i: number, m: Mini, p: Puzzle, base: number[], step: number, size: number, lock: ((k: number) => number) | null): void {
    const def = DEFS[p.t]
    const v = base.slice()
    if (step > 0) for (let k = 0; k < step; k++) v[m.order[k]] = p.a[m.order[k]]
    const [x0, y0, x1, y1] = def.bounds(p)
    const pad = 0.12
    const k = Math.min(size / (x1 - x0 + pad * 2), size / (y1 - y0 + pad * 2))
    m.canvas.width = Math.ceil((x1 - x0 + pad * 2) * k)
    m.canvas.height = Math.ceil((y1 - y0 + pad * 2) * k)
    const g = m.canvas.getContext('2d')!
    g.translate((pad - x0) * k, (pad - y0) * k)
    const given = new Set(p.g)
    def.draw(pen(g, k, this.pal(), this.spot(i), true), p, { v, lock: lock ? p.a.map((_, q) => lock(q)) : p.a.map((_, q) => (given.has(q) ? 1 : 0)), notes: [], sel: -1, bad: NONE })
  }

  /* The torus. */

  private drawTorus(g: CanvasRenderingContext2D, t: number): void {
    const s = this.state()
    const pal = this.pal()
    const [cx, cy] = this.centre()
    const pose = { ...this.pose, m: this.m }
    // Start exactly where the flat map was, so the page seems to lift off the table.
    const lift = smooth(this.m / 0.3)
    const unit = this.cam.z + (Math.min(this.w / 2, (this.h - this.cover) / 2) / reach(this.m) - this.cam.z) * lift
    const [cq, cr] = this.axial(this.cam.x, this.cam.y)
    const [sx, sy] = this.world(cq - 7 * Math.round(cq / 7), cr - 7 * Math.round(cr / 7))
    const see = ([x, y, z]: P3): [number, number] => {
      const f = 22 / (22 - z * smooth(this.m))
      return [cx + (x - sx * (1 - lift)) * unit * f, cy + (y - sy * (1 - lift)) * unit * f]
    }
    const closed = closedLines(s)
    const wrap = (n: number): number => (mod(n + 3) - 3) / 7
    const faces: { tile: number; pts: P3[]; z: number; up: number; lit: number; q: number; r: number }[] = []
    for (let i = 0; i < SIZE; i++) {
      const [tq, tr] = coords(i)
      const [u, v] = [wrap(tq), wrap(tr)]
      const pts = OUTLINE.map(([a, b]) => bend(u + (a * 0.94) / 7, v + (b * 0.94) / 7, pose))
      // Newell's method, steady even when the outline is bent.
      let [nx, ny, nz] = [0, 0, 0]
      for (let k = 0; k < pts.length; k++) {
        const [a, b] = [pts[k], pts[(k + 1) % pts.length]]
        nx += (a[1] - b[1]) * (a[2] + b[2])
        ny += (a[2] - b[2]) * (a[0] + b[0])
        nz += (a[0] - b[0]) * (a[1] + b[1])
      }
      const len = Math.hypot(nx, ny, nz) || 1
      const side = nz / len
      const light = (nx * -0.34 + ny * -0.3 + nz * 0.89) / len
      faces.push({ tile: i, pts, z: pts.reduce((a, p) => a + p[2], 0) / pts.length, up: side, lit: light, q: u, r: v })
    }
    faces.sort((a, b) => a.z - b.z)
    // One sign means facing the viewer; read it off the flat map.
    const front = Math.sign(faces.reduce((a, f) => a + (this.m < 0.2 ? f.up : 0), 0)) || this.face
    this.face = front
    this.polys = []
    const names: { text: string; x: number; y: number; color: string }[] = []
    for (const f of faces) {
      const facing = f.up * front
      if (this.m > 0.92 && facing <= -0.12) continue
      const pts = f.pts.map(see)
      const region = s.regions[regionOf(f.tile)]
      const knot = isCentre(f.tile)
      const lit = isLit(s, f.tile)
      const spot = this.spot(f.tile)
      const path = (k = 1): void => {
        const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length
        const my = pts.reduce((a, p) => a + p[1], 0) / pts.length
        g.beginPath()
        pts.forEach(([x, y], i) => (i ? g.lineTo(mx + (x - mx) * k, my + (y - my) * k) : g.moveTo(mx + (x - mx) * k, my + (y - my) * k)))
        g.closePath()
      }
      this.polys.push({ tile: f.tile, pts, z: f.z })
      // The body under the tiles, so the gaps between them are not see-through.
      path(1.075)
      g.fillStyle = g.strokeStyle = facing > 0 || this.m > 0.92 ? pal.ink : pal.dot
      g.lineWidth = 1
      g.fill()
      if (this.m > 0.5) g.stroke()
      const pick = f.tile === this.sel || (this.sel >= 0 && isCentre(this.sel) && regionOf(this.sel) === regionOf(f.tile))
      path()
      g.fillStyle = facing <= 0 && this.m <= 0.92 ? pal.dot : knot && !lit && region.open ? pal.ink : region.open ? pal.raised : pal.paper
      g.fill()
      if (facing > 0 || this.m > 0.92) {
        if (lit) (g.fillStyle = tint(spot, knot ? 0.95 : 0.3 + s.tiles[f.tile].rank * 0.08)), g.fill()
        else if (!region.open) (g.fillStyle = tint(spot, s.keys > 0 ? 0.26 : 0.1)), g.fill()
        if (knot && !region.open) path(0.45), (g.fillStyle = tint(spot, 0.6)), g.fill()
        if (knot && lit) path(0.5), (g.fillStyle = pal.raised), g.fill()
        if (knot && !lit && region.open) path(0.5), (g.fillStyle = pal.raised), g.fill()
        // Shade in dots, darkest where the surface turns away from the light.
        const dark = Math.max(0, 0.62 - f.lit * front * 0.78) * smooth(this.m * 1.4)
        if (dark > 0.03) path(), (g.fillStyle = halftone(g, pal.dark ? '#000000' : pal.ink, Math.min(0.8, Math.round(dark * 14) / 14), 3.4)), g.fill()
      }
      path()
      g.lineJoin = 'round'
      g.strokeStyle = pick ? pal.marker : pal.ink
      g.lineWidth = pick ? 4 : 1.2
      g.stroke()
      if (facing > 0)
        for (const k of linesThrough(f.tile)) {
          if (!closed.includes(k)) continue
          const d = LINE_DIRS[Math.floor(k / 7)]
          g.beginPath()
          for (let q = 0; q <= 6; q++) {
            const o = (q / 6 - 0.5) / 7
            const [x, y] = see(bend(f.q + d[0] * o, f.r + d[1] * o, pose))
            if (q) g.lineTo(x, y)
            else g.moveTo(x, y)
          }
          g.strokeStyle = pal.ink
          g.lineWidth = 6
          g.stroke()
          g.strokeStyle = pal.marker
          g.lineWidth = 2.5
          g.stroke()
        }
      if (knot && facing > (pick ? 0 : 0.35) && this.m === 1) {
        const [x, y] = see(bend(f.q, f.r, pose))
        names.push({ text: FAMILY[region.family], x, y, color: spot })
      }
    }
    for (const n of names) this.label(g, n.text, n.x, n.y, Math.max(13, unit * 0.36), n.color, 800)
    void t
  }
  private face = 1
}

const NONE: ReadonlySet<number> = new Set()
export const FAMILY: Record<string, string> = { home: 'Home', digits: 'Digits', shade: 'Shade', lines: 'Lines', place: 'Place', carve: 'Carve', probe: 'Probe' }
export { INKS, DIRS, LINES }
