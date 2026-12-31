// dte:A1 solveToProgress, dte:B2 knotsAreGates, dte:B3 hintIsAnswer, dte:B9 neverPunished, dte:B10 lapsForever
import type { Rng } from '../engine/rng'
import { DEFS } from '../puzzles'
import { type Puzzle, rightAt } from '../puzzles/types'
import { away, closedLines, coilCost, hintCost, lapBoost, pay, rate, type Pay } from './economy'
import { isLit, MAX_RANK, newLap, type State, undone, type Work } from './state'
import { isCentre, regionOf } from './torus'

/** Everything the player can do, as changes to the state. No drawing, no clock, no storage. */

export function begin(s: State, tile: number, d: number, p: Puzzle): Work {
  const def = DEFS[p.t]
  const v = new Array<number>(p.a.length).fill(0)
  for (const g of p.g) v[g] = p.a[g]
  const w: Work = { p, d: isCentre(tile) ? 0 : d, v, n: new Array<number>(p.a.length).fill(0), h: [], slips: 0, t: 0, total: 0 }
  w.total = p.a.filter((_, i) => !rightAt(def, p, i, v[i])).length
  s.work[tile] = w
  return w
}

/** Has the player done anything on this board yet? */
export const touched = (w: Work): boolean => w.h.length > 0 || w.v.some((x, i) => x !== 0 && !w.p.g.includes(i))
/** 0 free, 1 printed with the puzzle, 2 filled in by a hint. */
export const lockOf = (w: Work, slot: number): 0 | 1 | 2 => (w.p.g.includes(slot) ? 1 : w.h.includes(slot) ? 2 : 0)

/**
 * The player opened a mine. It stays put, flagged. In a normal puzzle that lowers the pay; a Knot pays
 * nothing, so it costs the price of a hint instead.
 */
export function slip(s: State, tile: number, slot: number): void {
  const w = s.work[tile]
  if (!w) return
  w.slips++
  w.v[slot] = w.p.a[slot]
  w.n[slot] = 1
  if (isCentre(tile)) s.hints = Math.max(0, s.hints - hintCost(s, tile))
}
export const solved = (w: Work): boolean => DEFS[w.p.t].check(w.p, w.v)

/** The next slot a hint would settle: a mistake first, then something still missing. */
export function hintSlot(w: Work, rng: Rng): number {
  const def = DEFS[w.p.t]
  const free = w.p.a.map((_, i) => i).filter((i) => lockOf(w, i) === 0 && !rightAt(def, w.p, i, w.v[i]))
  // In Pipes every slot always holds something, so nothing there counts as a mistake.
  const wrong = def.same ? [] : free.filter((i) => w.v[i] !== 0)
  return free.length ? rng.pick(wrong.length ? wrong : free) : -1
}

/** Pay for a hint and lock its slot. Returns the slot, or -1 when there is nothing to buy or too little to spend. */
export function hint(s: State, tile: number, rng: Rng, aimed = -1): number {
  const w = s.work[tile]
  if (!w) return -1
  const slot = aimed >= 0 ? aimed : hintSlot(w, rng)
  if (slot < 0 || lockOf(w, slot) !== 0) return -1
  const cost = hintCost(s, tile, aimed >= 0)
  if (s.hints < cost) return -1
  s.hints -= cost
  w.v[slot] = w.p.a[slot]
  w.n[slot] = 0
  w.h.push(slot)
  for (const i of DEFS[w.p.t].ousts?.(w.p, w.v, slot) ?? []) if (lockOf(w, i) === 0) w.v[i] = 0
  return slot
}

export interface Win {
  tile: number
  knot: boolean
  pay: Pay | null
  /** Level reached for the first time, or 0. */
  up: number
  fresh: boolean
  loops: number[]
  fastest: boolean
}

/** Bank a solved puzzle. */
export function win(s: State, tile: number): Win | null {
  const w = s.work[tile]
  if (!w || !solved(w)) return null
  const type = w.p.t
  const before = closedLines(s)
  const stat = (s.stats[type] ??= { n: 0, best: 0, fast: {} })
  const out: Win = { tile, knot: isCentre(tile), pay: null, up: 0, fresh: !isLit(s, tile), loops: [], fastest: false }
  stat.n++
  if (out.knot) {
    s.regions[regionOf(tile)].done = true
    if (s.regions.some((r) => !r.open)) s.keys++
  } else {
    out.pay = pay(s, tile, w.d, w.slips)
    s.hints += out.pay.total
    s.earned += out.pay.total
    s.solves++
    s.recent = [...s.recent, type].slice(-6)
    const t = s.tiles[tile]
    if (w.d > t.rank) out.up = t.rank = Math.min(MAX_RANK, w.d)
    stat.best = Math.max(stat.best, w.d)
    if (!w.h.length && w.t > 0 && (!stat.fast[w.d] || w.t < stat.fast[w.d])) {
      out.fastest = !!stat.fast[w.d]
      stat.fast[w.d] = Math.round(w.t)
    }
  }
  delete s.work[tile]
  out.loops = closedLines(s).filter((l) => !before.includes(l))
  return out
}

export function openRegion(s: State, region: number): boolean {
  if (s.keys < 1 || s.regions[region].open) return false
  s.keys--
  s.regions[region].open = true
  return true
}

export function wind(s: State, tile: number, times = 1): number {
  let n = 0
  while (n < times && s.tiles[tile].rank > 0) {
    const c = coilCost(s, s.tiles[tile].coils)
    if (s.hints < c) break
    s.hints -= c
    s.tiles[tile].coils++
    n++
  }
  return n
}

/** Add income up to `now`. A long gap counts as being away. */
export function tick(s: State, now: number): { gained: number; away: number } {
  const dt = Math.max(0, (now - s.seen) / 1000)
  s.seen = now
  if (dt > 120) {
    const a = away(s, dt)
    s.hints += a.hints
    s.earned += a.hints
    return { gained: a.hints, away: dt }
  }
  const g = rate(s) * dt
  s.hints += g
  s.earned += g
  return { gained: g, away: 0 }
}

export const canLap = (s: State): boolean => undone(s) === s.regions.length

export function lap(s: State, seed: number, now: number): State {
  const n = newLap(seed, s.lap + 1, now)
  return { ...n, wound: s.wound * lapBoost(s), stats: s.stats, told: s.told, options: s.options }
}
