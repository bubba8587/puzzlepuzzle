// dte:A1 solveToProgress, dte:B5 tilesPlayThemselves, dte:C1 windOrUnpick, dte:C2 mixPays, dte:C3 closedLoops, dte:C4 regionPerks
import type { FamilyId } from '../puzzles/types'
import { isLit, type State } from './state'
import { centreTile, isCentre, LINES, neighbours, regionOf, SIZE } from './torus'

/** Every number that sets the pace lives here. Targets are in specs/economy.md; check them with npm run sim. */
export const TUNE = {
  /** What a level 1 puzzle is worth, and how much more each level is. */
  base: 100,
  step: 2.3,
  /** A tile earns its level's worth once per this many seconds. */
  cycle: 240,
  /** Solving also pays this many times what the map earns while a typical player solves. */
  active: 4,
  /** Typical seconds to solve each level, from 1 up. */
  time: [40, 90, 200, 360, 540, 840, 1200, 1800],
  neighbour: 0.15,
  coil: 0.15,
  coilCost: 150,
  coilGrowth: 1.18,
  loop: 1.25,
  knot: 2.5,
  /** How much each point of lap gain adds to that lap's boost. Laps multiply. */
  wound: 0.5,
  mix: 0.2,
  slip: 0.8,
  /**
   * Hints in a normal puzzle: buying every piece costs about one and a half times what the puzzle pays,
   * however many pieces it has, and the last piece costs four times the first.
   */
  hintShare: 0.85,
  hintGrowth: 4,
  /** First hint of the first Knot; each later lap multiplies it. */
  knotHint: 600,
  /** How much dearer each later Knot is than the one before. */
  knotSteps: [30, 24, 18, 15, 12, 8],
  lapStep: 4,
  /** Price growth for each hundredth of a Knot revealed. */
  knotGrowth: 1.05,
  /** Choosing the exact spot costs this many times more. */
  aim: 2.5,
  awayRate: 0.2,
  awayHours: 8,
}

export const PERKS: Record<FamilyId, { name: string; text: string }> = {
  digits: { name: 'Carry', text: 'Knot hints climb in price more slowly.' },
  shade: { name: 'Afterglow', text: 'Away earnings run at full speed for up to 24 hours.' },
  lines: { name: 'Resonance', text: 'Lit neighbours boost each other twice as much.' },
  place: { name: 'Windfall', text: 'Every fifth solve pays five times.' },
  carve: { name: 'Thrift', text: 'Winding tiles costs 30% less.' },
  probe: { name: 'Second Sight', text: 'Every third Knot hint is free.' },
}
export const hasPerk = (s: State, f: FamilyId): boolean => s.regions.some((r) => r.family === f && r.done)

export const worth = (d: number): number => TUNE.base * TUNE.step ** (d - 1)

/** Lines of seven that are lit all the way round. */
export const closedLines = (s: State): number[] => LINES.flatMap((l, k) => (l.every((t) => isLit(s, t)) ? [k] : []))

export function boost(s: State): number {
  const knots = s.regions.filter((r) => r.done).length
  return TUNE.knot ** knots * TUNE.loop ** closedLines(s).length * s.wound
}

export const coilPower = (coils: number): number => (1 + TUNE.coil * coils) * 2 ** Math.floor(coils / 25)

/** Hints per second from one tile. */
export function tileRate(s: State, tile: number, all = boost(s)): number {
  const t = s.tiles[tile]
  if (isCentre(tile) || !t.rank) return 0
  const lit = neighbours(tile).filter((n) => isLit(s, n)).length
  const near = 1 + lit * TUNE.neighbour * (hasPerk(s, 'lines') ? 2 : 1)
  return (worth(t.rank) / TUNE.cycle) * coilPower(t.coils) * near * all
}

export function rate(s: State): number {
  const all = boost(s)
  let sum = 0
  for (let i = 0; i < SIZE; i++) sum += tileRate(s, i, all)
  return sum
}

export const coilCost = (s: State, coils: number): number => Math.ceil(TUNE.coilCost * TUNE.coilGrowth ** coils * (hasPerk(s, 'carve') ? 0.7 : 1))
export function coilsFor(s: State, tile: number, n: number): number {
  let sum = 0
  for (let i = 0; i < n; i++) sum += coilCost(s, s.tiles[tile].coils + i)
  return sum
}
/** How many windings the pot covers, up to `most`. */
export function affordable(s: State, tile: number, most = 100): number {
  let left = s.hints
  let n = 0
  while (n < most && left >= coilCost(s, s.tiles[tile].coils + n)) left -= coilCost(s, s.tiles[tile].coils + n++)
  return n
}

export const mixOf = (recent: readonly string[], next?: string): number => {
  const last = next ? [...recent, next].slice(-6) : recent
  return 1 + TUNE.mix * Math.max(0, new Set(last).size - 1)
}

export interface Pay {
  solve: number
  bonus: number
  mix: number
  windfall: boolean
  slips: number
  total: number
}
/** What solving this tile at level d pays right now. */
export function pay(s: State, tile: number, d: number, slips = 0): Pay {
  const mix = mixOf(s.recent, s.tiles[tile].type)
  const solve = worth(d) * boost(s)
  const bonus = rate(s) * TUNE.time[d - 1] * TUNE.active
  const windfall = hasPerk(s, 'place') && (s.solves + 1) % 5 === 0
  const care = Math.max(0.2, TUNE.slip ** slips)
  return { solve, bonus, mix, windfall, slips, total: Math.round((solve + bonus) * mix * (windfall ? 5 : 1) * care) }
}

/** Price of the next hint. In a normal puzzle the first one is free. */
export function hintCost(s: State, tile: number, aimed = false): number {
  const w = s.work[tile]
  if (!w) return 0
  const used = w.h.length
  if (!isCentre(tile)) {
    if (used === 0) return 0
    const size = Math.max(1, w.total)
    return Math.ceil(((pay(s, tile, w.d, w.slips).total * TUNE.hintShare) / size) * TUNE.hintGrowth ** (used / size) * (aimed ? TUNE.aim : 1))
  }
  if (hasPerk(s, 'probe') && used % 3 === 2) return 0
  const k = s.regions.filter((r) => r.done).length
  const growth = hasPerk(s, 'digits') ? 1 + (TUNE.knotGrowth - 1) * 0.75 : TUNE.knotGrowth
  const share = (used / Math.max(1, w.total)) * 100
  // Bigger Knots have more to reveal, so each piece costs less of the whole.
  return Math.ceil(((TUNE.knotHint * 60) / Math.max(1, w.total)) * TUNE.knotSteps.slice(0, k).reduce((x, y) => x * y, 1) * TUNE.lapStep ** (s.lap - 1) * growth ** share * (aimed ? TUNE.aim : 1))
}

/** What the map earned over a gap, and how much of the gap counted. */
export function away(s: State, seconds: number): { hints: number; counted: number } {
  const glow = hasPerk(s, 'shade')
  const counted = Math.min(seconds, (glow ? 24 : TUNE.awayHours) * 3600)
  return { hints: rate(s) * counted * (glow ? 1 : TUNE.awayRate), counted }
}

/** What taking a lap now would multiply everything by, for good. */
export const lapBoost = (s: State): number => 1 + TUNE.wound * (1 + closedLines(s).length)
export const homeOf = (tile: number): number => centreTile(regionOf(tile))
