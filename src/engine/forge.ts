// dte:B4 oneAnswer, dte:B3 hintIsAnswer
import type { Rng } from './rng'
import type { Lit, Sat } from './sat'

/** How deep the reasoning goes. 0: follow direct consequences. 1: also try one step ahead. 2: anything goes. */
export type Grade = 0 | 1 | 2

/** A puzzle written as clauses, next to the answer it is supposed to have. */
export interface Model {
  sat: Sat
  /** One literal per piece of the answer, true in the intended answer. Together they pin it down. */
  answer: Lit[]
  /** Extra rules that are only written down once a wrong answer breaks them (one loop, all connected). */
  lazy?: (on: (l: Lit) => boolean) => Lit[][]
  /** The same rules, applied to a half-finished answer while grading. */
  infer?: (val: (l: Lit) => number) => Lit[][]
}

const BUDGET = 60_000

/** A second answer under these clues, as a reader; null if there is none; undefined if it took too long. */
export function secondAnswer(m: Model, active: readonly Lit[], differs: Lit, budget = BUDGET): ((l: Lit) => boolean) | null | undefined {
  const as = [differs, ...active]
  for (;;) {
    const r = m.sat.solve(as, budget)
    if (r === null) return undefined
    if (!r) return null
    const on = (l: Lit): boolean => m.sat.model(l)
    const more = m.lazy?.(on) ?? []
    if (!more.length) return on
    for (const c of more) m.sat.add(c)
  }
}

/** A switch that, when on, demands an answer other than the intended one. */
export function differsSwitch(m: Model): Lit {
  mustHold(m, [])
  const d = m.sat.newVar()
  m.sat.add([-d, ...m.answer.map((l) => -l)])
  return d
}

/** The intended answer has to obey the clauses, or every "no second answer" would be meaningless. */
function mustHold(m: Model, active: readonly Lit[]): void {
  const ok = m.sat.assume([...m.answer, ...active])
  m.sat.release()
  if (!ok) throw new Error('The intended answer breaks its own rules')
}

/** Can the whole answer be worked out from these clues by reasoning no deeper than `grade`? */
export function deducible(m: Model, active: readonly Lit[], grade: 0 | 1): boolean {
  const { sat } = m
  const val = (l: Lit): number => sat.value(l)
  for (;;) {
    let ok = sat.assume(active)
    if (!ok) {
      sat.release()
      return false
    }
    let again = false
    for (;;) {
      if (m.answer.every((l) => val(l) === 1)) {
        sat.release()
        return true
      }
      const more = m.infer?.(val) ?? []
      if (more.length) {
        for (const c of more) sat.add(c)
        again = true
        break
      }
      if (grade === 0) break
      let moved = false
      for (const l of m.answer) {
        if (val(l) !== 0 || sat.probe(-l)) continue
        ok = sat.imply(l)
        moved = true
      }
      if (!ok || !moved) break
    }
    if (again) continue
    sat.release()
    return false
  }
}

/** Everything that follows directly from these clues. */
export function follow(m: Model, active: readonly Lit[]): Set<Lit> {
  const out = new Set<Lit>()
  if (m.sat.assume(active)) for (const l of m.answer) if (m.sat.value(l) === 1) out.add(l)
  m.sat.release()
  return out
}

/**
 * Give away pieces of the answer until only one answer is left. `pieces[i]` are the literals that
 * settle piece i. Returns the pieces given away, or null once it would take more than `limit`.
 */
export function settle(m: Model, active: readonly Lit[], pieces: readonly (readonly Lit[])[], differs: Lit, limit: number, rng: Rng): number[] | null {
  mustHold(m, active)
  const given: number[] = []
  const as = active.slice()
  for (;;) {
    const other = secondAnswer(m, as, differs)
    if (other === null) return given
    if (other === undefined || given.length >= limit) return null
    const wrong = pieces.flatMap((ls, i) => (ls.some((l) => !other(l)) ? [i] : []))
    if (!wrong.length) return null
    const at = rng.pick(wrong)
    given.push(at)
    as.push(...pieces[at])
  }
}

export interface Trim {
  grade: Grade
  /** Share of the clues taken away that are handed back, 0 to 1. */
  spare: number
  /** Stop once this many clues are left. */
  floor?: number
}

/** Take clues away while the answer stays unique and within reach of `grade`. Clues are indexes into `clues`. */
export function trim(m: Model, fixed: readonly Lit[], clues: readonly Lit[], differs: Lit, rng: Rng, opt: Trim): number[] {
  mustHold(m, [...fixed, ...clues])
  const all = clues.map((_, i) => i)
  let keep = new Set(all)
  const floor = opt.floor ?? 0
  const order = rng.shuffle(all.slice())
  const lits = (s: Iterable<number>): Lit[] => [...fixed, ...Array.from(s, (i) => clues[i])]
  if (opt.grade === 2) {
    const index = new Map(clues.map((l, i) => [l, i]))
    const shrink = (): void => {
      const core = new Set<number>()
      for (const l of m.sat.core) {
        const i = index.get(l)
        if (i !== undefined && keep.has(i)) core.add(i)
      }
      if (core.size >= floor) keep = core
    }
    if (secondAnswer(m, lits(keep), differs) === null) shrink()
    for (const i of order) {
      if (!keep.has(i) || keep.size <= floor) continue
      keep.delete(i)
      if (secondAnswer(m, lits(keep), differs, 3000) === null) shrink()
      else keep.add(i)
    }
  } else {
    const grade = opt.grade
    // Take clues away in blocks, halving a block that cannot go.
    const drop = (block: number[]): void => {
      if (!block.length || keep.size - block.length < floor) {
        if (block.length > 1) {
          drop(block.slice(0, block.length >> 1))
          drop(block.slice(block.length >> 1))
        }
        return
      }
      for (const i of block) keep.delete(i)
      if (deducible(m, lits(keep), grade)) return
      for (const i of block) keep.add(i)
      if (block.length > 1) {
        drop(block.slice(0, block.length >> 1))
        drop(block.slice(block.length >> 1))
      }
    }
    const size = Math.max(1, Math.round(clues.length / 12))
    for (let i = 0; i < order.length; i += size) drop(order.slice(i, i + size))
  }
  const gone = order.filter((i) => !keep.has(i))
  for (const i of gone.slice(0, Math.round(gone.length * opt.spare))) keep.add(i)
  return [...keep].sort((a, b) => a - b)
}

/** The shallowest reasoning that finishes the puzzle. */
export function gradeOf(m: Model, active: readonly Lit[]): Grade {
  if (deducible(m, active, 0)) return 0
  return deducible(m, active, 1) ? 1 : 2
}
