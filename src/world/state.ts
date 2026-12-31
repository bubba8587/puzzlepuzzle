// dte:B6 sixFamilies, dte:B2 knotsAreGates, dte:B10 lapsForever
import { Rng } from '../engine/rng'
import { DEFS, FAMILIES, TYPES, typesIn } from '../puzzles'
import type { FamilyId, Params, Puzzle, TypeId } from '../puzzles/types'
import { centreTile, isCentre, petalsOf, regionOf, SIZE } from './torus'

export interface Tile {
  type: TypeId
  /** Hardest level solved here this lap; 0 means the tile has never been solved. */
  rank: number
  /** Extra windings bought. */
  coils: number
}

export interface Region {
  family: FamilyId | 'home'
  open: boolean
  /** Its Knot has been undone. */
  done: boolean
}

/** A puzzle in progress. */
export interface Work {
  p: Puzzle
  /** Difficulty it was started at; 0 for a Knot. */
  d: number
  v: number[]
  /** Pencil marks, or pins, one bit set per slot. */
  n: number[]
  /** Slots filled in by hints. */
  h: number[]
  slips: number
  /** Seconds spent with it open. */
  t: number
  /** Knots: how many slots there were to find at the start. */
  total: number
}

export interface State {
  version: 1
  seed: number
  lap: number
  /** Loops and laps banked from earlier laps; raises everything. */
  wound: number
  hints: number
  /** Hints earned this lap. */
  earned: number
  tiles: Tile[]
  regions: Region[]
  /** Regions the player may open right now. */
  keys: number
  work: Record<number, Work>
  /** The last six types solved, newest last. */
  recent: TypeId[]
  /** Solves this lap, for perks that count. */
  solves: number
  stats: Record<string, { n: number; best: number; fast: Record<number, number> }>
  /** When income was last added, in milliseconds. */
  seen: number
  told: string[]
  options: { sound: boolean; theme: 'auto' | 'light' | 'dark' }
}

/** Friendly, widely known types for the very first flower. */
const FIRST: TypeId[] = ['sudoku', 'nonogram', 'pipes', 'tents', 'shikaku', 'mines']

export const knotTypes = (f: FamilyId): TypeId[] => typesIn(f).filter((t) => DEFS[t].knot)

export function newLap(seed: number, lap: number, now: number): State {
  const rng = new Rng(seed)
  const tiles: Tile[] = Array.from({ length: SIZE }, () => ({ type: 'sudoku' as TypeId, rank: 0, coils: 0 }))
  const order = rng.shuffle(FAMILIES.slice())
  const regions: Region[] = [{ family: 'home', open: true, done: false }, ...order.map((family) => ({ family, open: false, done: false }))]
  regions.forEach((reg, i) => {
    const family = reg.family
    const set = family === 'home' ? (lap === 1 ? FIRST.slice() : FAMILIES.map((f) => rng.pick(typesIn(f)))) : []
    if (family !== 'home') while (set.length < 6) set.push(...rng.shuffle(typesIn(family)).slice(0, 6 - set.length))
    if (lap > 1 || family !== 'home') rng.shuffle(set)
    petalsOf(i).forEach((t, k) => (tiles[t].type = set[k]))
    const giants = family === 'home' ? (lap === 1 ? (['sudoku'] as TypeId[]) : TYPES.filter((t) => DEFS[t].knot)) : knotTypes(family)
    tiles[centreTile(i)].type = rng.pick(giants)
  })
  return {
    version: 1, seed, lap, wound: 0, hints: 0, earned: 0, tiles, regions, keys: 0, work: {}, recent: [], solves: 0, stats: {}, seen: now, told: [],
    options: { sound: true, theme: 'auto' },
  }
}

export const MAX_RANK = 8
export const undone = (s: State): number => s.regions.filter((r) => r.done).length

/** Size and depth of the next puzzle on a tile. Later laps start further up the ladder. */
export function paramsFor(s: State, tile: number, d: number): Params {
  const def = DEFS[s.tiles[tile].type]
  return isCentre(tile) ? def.knot!(undone(s) + (s.lap - 1) * 2) : def.step(d + s.lap - 1)
}

export const isLit = (s: State, tile: number): boolean => (isCentre(tile) ? s.regions[regionOf(tile)].done : s.tiles[tile].rank > 0)
export const isOpen = (s: State, tile: number): boolean => s.regions[regionOf(tile)].open
