// dte:B6 sixFamilies
import { cellAt, near4 } from './kit'
import { at, P, type Def } from './types'

/** Lights that start on. Slots hold presses: 1 pressed, 0 or 2 not. */
type C = { on: number[] }

const glow = (w: number, h: number, start: readonly number[], v: ArrayLike<number>): number[] => {
  const out = start.slice()
  for (let i = 0; i < out.length; i++) if (v[i] === 1) for (const j of [i, ...near4(w, h, i)]) out[j] ^= 1
  return out
}

export const lights: Def<C> = {
  id: 'lights',
  name: 'Lights Out',
  family: 'probe',
  rules: ['Turn every light off.', 'Pressing a light flips it and the ones directly beside it.'],
  play: 'Tap to press. The order never matters, and pressing twice undoes itself. A small ring marks what you have pressed.',
  step: (d) => at([P(3, 3, 0, 0, 0.35), P(3, 4, 0, 0, 0.4), P(4, 4, 0, 0, 0.4), P(4, 5, 0, 0, 0.45), P(5, 5, 1, 0, 0.5), P(5, 7, 1, 0, 0.5), P(6, 8, 2, 0, 0.5), P(7, 9, 2, 0, 0.5)], d),
  make(p, rng) {
    const { w, h } = p
    const press = Array.from({ length: w * h }, () => (rng.chance(p.x ?? 0.5) ? 1 : 2))
    const on = glow(w, h, new Array<number>(w * h).fill(0), press)
    if (press.filter((x) => x === 1).length < 3 || on.filter(Boolean).length < 3) return null
    return { t: 'lights', w, h, a: press, g: [], c: { on }, grade: p.grade }
  },
  check: (p, v) => glow(p.w, p.h, p.c.on, v).every((x) => !x),
  blank: 2,
  where: (p, s) => [(s % p.w) + 0.5, Math.floor(s / p.w) + 0.5],
  bounds: (p) => [0, 0, p.w, p.h],
  draw(pen, p, view) {
    const { pal } = pen
    const on = glow(p.w, p.h, p.c.on, view.v)
    on.forEach((o, i) => {
      const x = i % p.w
      const y = Math.floor(i / p.w)
      if (view.lock[i] === 2) pen.fill(x, y, 1, 1, pen.tint(pal.marker, 0.6), 0.1)
      pen.fill(x + 0.08, y + 0.08, 0.84, 0.84, o ? pen.spot : pen.tint(pal.ink, 0.07), 0.16)
      if (o && !pen.mini) pen.fill(x + 0.18, y + 0.18, 0.64, 0.64, pen.tint(pal.paper, 0.18), 0.12)
      if (view.v[i] === 1) pen.disc(x + 0.5, y + 0.5, 0.12, null, o ? pal.paper : pal.soft, 0.045)
    })
    pen.box(0, 0, p.w, p.h, pal.ink, pen.mini ? 0.1 : 0.05, 0.12)
  },
  input: {
    drag: 'pan',
    tap(b, x, y) {
      const s = cellAt(b.p, x, y)
      if (s >= 0 && !b.locked(s)) b.put(s, b.v[s] === 1 ? 0 : 1)
    },
  },
}
