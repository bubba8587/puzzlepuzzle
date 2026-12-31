// dte:B6 sixFamilies, dte:B3 hintIsAnswer
import type { Grade } from '../engine/forge'
import type { Rng } from '../engine/rng'

export type FamilyId = 'digits' | 'shade' | 'lines' | 'place' | 'carve' | 'probe'

export type TypeId =
  | 'sudoku' | 'futoshiki' | 'skyscrapers' | 'kenken'
  | 'nonogram' | 'binairo' | 'hitori' | 'mosaic'
  | 'slitherlink' | 'bridges' | 'pipes' | 'masyu'
  | 'tents' | 'stars' | 'lightup'
  | 'shikaku' | 'fillomino' | 'numberlink'
  | 'mines' | 'hexmines' | 'lights'

/**
 * A generated puzzle, plain data so it can be saved. The board is a list of slots and the
 * answer is one value per slot. A slot value of 0 always means "nothing here yet".
 */
export interface Puzzle<C = any> {
  t: TypeId
  w: number
  h: number
  /** The answer, one value per slot. */
  a: number[]
  /** Slots that start filled in and locked. */
  g: number[]
  /** What the type needs to draw and check its rules. */
  c: C
  grade: Grade
}

export interface Params {
  w: number
  h: number
  grade: Grade
  /** Share of removable clues handed back: higher is easier. */
  spare: number
  /** Meaning depends on the type (stars per row, mines per cell, largest area). */
  x?: number
}

export interface Palette {
  dark: boolean
  paper: string
  raised: string
  ink: string
  soft: string
  faint: string
  dot: string
  marker: string
  bad: string
  spots: string[]
}

export interface View {
  v: ArrayLike<number>
  /** 0 free, 1 part of the puzzle, 2 filled in by a hint. */
  lock: ArrayLike<number>
  notes: ArrayLike<number>
  sel: number
  bad: ReadonlySet<number>
  /** The shape being dragged out right now, for types that draw one. */
  ghost?: { x: number; y: number; w: number; h: number } | null
  /** Top left corner of what is on screen, in cells, when zoomed in. */
  corner?: [number, number]
}

/** What a type's input code may do to the board. */
export interface Board {
  p: Puzzle
  v: number[]
  sel: number
  /** True while the second tool (mark, flag) is picked. */
  second: boolean
  locked(slot: number): boolean
  put(slot: number, value: number): void
  select(slot: number): void
  /** Hold a slot still so taps skip it; pinning again lets go. */
  pin(slot: number): void
  pinned(slot: number): boolean
  /** A mistake the rules call out at once, such as opening a mine. */
  slip(slot: number): void
  mem: any
}

export interface Input {
  /** `act`: dragging one finger draws. `pan`: dragging moves the board and only taps act. */
  drag: 'act' | 'pan'
  tools?: [string, string]
  tap?(b: Board, x: number, y: number, second: boolean): void
  down?(b: Board, x: number, y: number, second: boolean): void
  move?(b: Board, x: number, y: number): void
  up?(b: Board): void
}

export interface Pen {
  ctx: CanvasRenderingContext2D
  /** Pixels per cell. */
  s: number
  pal: Palette
  /** The region's spot colour, used for everything the player puts down. */
  spot: string
  /** True for the little boards on the map. */
  mini: boolean
  fill(x: number, y: number, w: number, h: number, color: string, round?: number): void
  box(x: number, y: number, w: number, h: number, color: string, width: number, round?: number): void
  line(x1: number, y1: number, x2: number, y2: number, color: string, width: number): void
  disc(x: number, y: number, r: number, fill: string | null, stroke?: string | null, width?: number): void
  poly(points: readonly (readonly [number, number])[], fill: string | null, stroke?: string | null, width?: number): void
  text(x: number, y: number, str: string, size: number, color: string, weight?: number): void
  tint(color: string, alpha: number): string
}

export interface Def<C = any> {
  id: TypeId
  name: string
  family: FamilyId
  rules: string[]
  play: string
  /** Size and depth at difficulty d, from 1 up. */
  step(d: number): Params
  /** The oversized version for a Knot; k counts Knots undone before it. */
  knot?(k: number): Params
  /** One attempt; null means "no luck, try again". */
  make(p: Params, rng: Rng): Puzzle<C> | null
  /** Do these values obey the printed rules? Written from the rules, not from the generator. */
  check(p: Puzzle<C>, v: ArrayLike<number>): boolean
  /** Slots that already break a rule. */
  faults?(p: Puzzle<C>, v: ArrayLike<number>): number[]
  /** A slot left at 0 counts as this value (an empty cell is an empty cell). */
  blank?: number
  /** Overrides plain equality with the answer. */
  same?(p: Puzzle<C>, slot: number, value: number): boolean
  /** Slots that cannot stay once this one is settled, such as a rectangle drawn across it. */
  ousts?(p: Puzzle<C>, v: ArrayLike<number>, slot: number): number[]
  /** Where a slot sits, for hint sparks and picking a slot. */
  where(p: Puzzle<C>, slot: number): [number, number]
  bounds(p: Puzzle<C>): [number, number, number, number]
  /** Clues outside the grid that stay on screen while the board is panned. */
  sticky?: boolean
  draw(pen: Pen, p: Puzzle<C>, view: View): void
  /** Set when the player types numbers: the largest one. */
  digits?(p: Puzzle<C>): number
  input: Input
}

/** Is this slot right, counting an untouched slot as empty? */
export function rightAt(def: Def, p: Puzzle, slot: number, value: number): boolean {
  if (def.same) return def.same(p, slot, value)
  return value === p.a[slot] || (value === 0 && def.blank !== undefined && p.a[slot] === def.blank)
}

/** Step tables: `at(rows, d)` reads row d, and past the end repeats the last row. */
export function at<T>(rows: readonly T[], d: number): T {
  return rows[Math.max(0, Math.min(rows.length - 1, d - 1))]
}

/** Shorthand for a row of a step table. */
export const P = (w: number, h: number, grade: Grade, spare: number, x?: number): Params => ({ w, h, grade, spare, x })
