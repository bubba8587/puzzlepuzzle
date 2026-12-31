// dte:B6 sixFamilies
import type { Rng } from '../engine/rng'
import { atMostOne } from '../engine/rules'
import { type Lit, Sat } from '../engine/sat'
import { differsSwitch, gradeOf, settle, trim, type Model } from '../engine/forge'
import type { Params, Puzzle } from './types'

/** A grid where every cell holds 1..n and every group holds each number once. */
export class Latin {
  sat: Sat
  constructor(
    readonly n: number,
    readonly cells: number,
    groups: readonly (readonly number[])[],
    rng: Rng,
  ) {
    this.sat = new Sat(rng)
    this.sat.newVars(cells * n)
    for (let c = 0; c < cells; c++) {
      const xs = Array.from({ length: n }, (_, v) => this.is(c, v + 1))
      this.sat.add(xs)
      atMostOne(this.sat, xs)
    }
    for (const g of groups)
      for (let v = 1; v <= n; v++) {
        const xs = g.map((c) => this.is(c, v))
        if (g.length === n) this.sat.add(xs)
        atMostOne(this.sat, xs)
      }
  }
  is(cell: number, v: number): Lit {
    return cell * this.n + v
  }
  random(): number[] | null {
    if (!this.sat.solve([], 50_000)) return null
    return Array.from({ length: this.cells }, (_, c) => {
      for (let v = 1; v <= this.n; v++) if (this.sat.model(this.is(c, v))) return v
      return 0
    })
  }
  model(a: readonly number[]): Model {
    return { sat: this.sat, answer: a.map((v, c) => this.is(c, v)) }
  }
}

/** Repeats inside any group. */
export function repeats(groups: readonly (readonly number[])[], v: ArrayLike<number>): number[] {
  const bad = new Set<number>()
  for (const g of groups) {
    const at = new Map<number, number>()
    for (const c of g) {
      if (!v[c]) continue
      const o = at.get(v[c])
      if (o === undefined) at.set(v[c], c)
      else bad.add(o).add(c)
    }
  }
  return [...bad]
}

export const filled = (groups: readonly (readonly number[])[], v: ArrayLike<number>): boolean =>
  groups.every((g) => g.every((c) => v[c] > 0) && new Set(g.map((c) => v[c])).size === g.length)

/**
 * Finish a digit puzzle whose clues are `marks` (switch literals) plus given cells. Givens go first,
 * so what is left leans on the marks that make the type what it is.
 */
export function finishDigits(m: Model, p: Params, marks: readonly Lit[], rng: Rng): { marks: number[]; given: number[]; grade: Puzzle['grade'] } | null {
  const d = differsSwitch(m)
  let given = settle(m, marks, m.answer.map((l) => [l]), d, m.answer.length, rng)
  if (!given) return null
  const fixed = (): Lit[] => given!.map((i) => m.answer[i])
  if (p.grade < 2 && gradeOf(m, [...marks, ...fixed()]) > p.grade) {
    // Not enough to reason with yet: start from every cell and take away.
    given = trim(m, marks, m.answer, d, rng, { grade: p.grade, spare: 0 })
  }
  const kept = trim(m, fixed(), marks, d, rng, { grade: p.grade, spare: p.spare })
  const gone = rng.shuffle(m.answer.map((_, i) => i).filter((i) => !given!.includes(i)))
  given = [...given, ...gone.slice(0, Math.round(gone.length * p.spare * 0.25))]
  return { marks: kept, given, grade: gradeOf(m, [...kept.map((i) => marks[i]), ...fixed()]) }
}
