// dte:B8 puzzleBookLook
import type { Palette, Pen } from '../puzzles/types'
import { tint } from './palette'

export const FONT = "'Atkinson', system-ui, sans-serif"

/** Drawing in cell units. The canvas origin must already sit on the board's top left corner. */
export function pen(ctx: CanvasRenderingContext2D, s: number, pal: Palette, spot: string, mini = false): Pen {
  const wide = (w: number): number => Math.max(mini ? 0.5 : 0.75, w * s)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  return {
    ctx, s, pal, spot, mini, tint,
    fill(x, y, w, h, color, round = 0) {
      ctx.fillStyle = color
      if (!round || mini) return ctx.fillRect(x * s, y * s, w * s, h * s)
      ctx.beginPath()
      ctx.roundRect(x * s, y * s, w * s, h * s, round * s)
      ctx.fill()
    },
    box(x, y, w, h, color, width, round = 0) {
      ctx.strokeStyle = color
      ctx.lineWidth = wide(width)
      ctx.beginPath()
      ctx.roundRect(x * s, y * s, w * s, h * s, round * s)
      ctx.stroke()
    },
    line(x1, y1, x2, y2, color, width) {
      ctx.strokeStyle = color
      ctx.lineWidth = wide(width)
      ctx.beginPath()
      ctx.moveTo(x1 * s, y1 * s)
      ctx.lineTo(x2 * s, y2 * s)
      ctx.stroke()
    },
    disc(x, y, r, fill, stroke, width = 0.04) {
      ctx.beginPath()
      ctx.arc(x * s, y * s, r * s, 0, Math.PI * 2)
      if (fill) (ctx.fillStyle = fill), ctx.fill()
      if (stroke) (ctx.strokeStyle = stroke), (ctx.lineWidth = wide(width)), ctx.stroke()
    },
    poly(points, fill, stroke, width = 0.04) {
      ctx.beginPath()
      points.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s)))
      ctx.closePath()
      if (fill) (ctx.fillStyle = fill), ctx.fill()
      if (stroke) (ctx.strokeStyle = stroke), (ctx.lineWidth = wide(width)), ctx.stroke()
    },
    text(x, y, str, size, color, weight = 600) {
      const px = size * s
      if (px < 3.5) return
      ctx.fillStyle = color
      ctx.font = `${weight} ${px.toFixed(1)}px ${FONT}`
      ctx.fillText(str, x * s, y * s)
    },
  }
}

/** A trefoil knot, or the plain ring it turns into once undone (open = 1). */
export function trefoil(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, back: string, open = 0, spin = 0): void {
  const N = 132
  const at = (t: number): [number, number, number] => {
    const k = 1 - open
    const px = Math.sin(t) + 2 * k * Math.sin(2 * t) + open * 1.6 * Math.sin(t)
    const py = Math.cos(t) - 2 * k * Math.cos(2 * t) + open * 1.6 * Math.cos(t)
    const [c, s] = [Math.cos(spin), Math.sin(spin)]
    return [x + ((px * c - py * s) * r) / 3, y - ((px * s + py * c) * r) / 3 , -Math.sin(3 * t) * k]
  }
  const seg = Array.from({ length: N }, (_, i) => {
    const a = at((i / N) * Math.PI * 2)
    const b = at(((i + 2) / N) * Math.PI * 2)
    return { a, b, z: (a[2] + b[2]) / 2 }
  }).sort((p, q) => p.z - q.z)
  // Lower strands first, each with a border in the background colour, so crossings read as over and under.
  for (let band = 0; band < 6; band++) {
    const part = seg.slice(Math.floor((band * N) / 6), Math.floor(((band + 1) * N) / 6))
    for (const [w, c] of [[r * 0.46, back], [r * 0.25, color]] as const) {
      if (open > 0.95 && c === back) continue
      ctx.strokeStyle = c
      ctx.lineWidth = w
      // Round ends keep the strand smooth where it doubles back while coming undone.
      ctx.lineCap = c === back ? 'butt' : 'round'
      ctx.beginPath()
      for (const { a, b } of part) ctx.moveTo(a[0], a[1]), ctx.lineTo(b[0], b[1])
      ctx.stroke()
    }
  }
  ctx.lineCap = 'round'
}

const dots = new Map<string, CanvasPattern>()
/** Halftone: rows of dots set at an angle, bigger dots for darker ink. `amount` is 0 to 1. */
export function halftone(ctx: CanvasRenderingContext2D, color: string, amount: number, pitch: number): CanvasPattern | string {
  const key = `${color}${amount.toFixed(2)}${pitch.toFixed(1)}`
  let p = dots.get(key)
  if (!p) {
    const c = document.createElement('canvas')
    const z = Math.max(4, Math.round(pitch * 2))
    c.width = c.height = z
    const g = c.getContext('2d')!
    g.fillStyle = color
    const r = Math.sqrt(amount / 2 / Math.PI) * z
    for (const [x, y] of [[0, 0], [z, 0], [0, z], [z, z], [z / 2, z / 2]]) {
      g.beginPath()
      g.arc(x, y, r, 0, 7)
      g.fill()
    }
    if (dots.size > 300) dots.clear()
    const made = ctx.createPattern(c, 'repeat')
    if (!made) return tint(color, amount)
    dots.set(key, (p = made))
  }
  return p
}
