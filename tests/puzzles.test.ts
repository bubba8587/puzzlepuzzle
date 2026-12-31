// dte:B4 oneAnswer, dte:B3 hintIsAnswer
import { describe, expect, test } from 'vitest'
import { Rng } from '../src/engine/rng'
import { DEFS, FAMILIES, generate, TYPES, typesIn } from '../src/puzzles'
import { rightAt } from '../src/puzzles/types'

test('every type belongs to a family, and every family has at least three', () => {
  expect(FAMILIES.flatMap(typesIn).length).toBe(TYPES.length)
  for (const f of FAMILIES) expect(typesIn(f).length).toBeGreaterThanOrEqual(3)
  // Every family needs something big enough to be its Knot.
  for (const f of FAMILIES) expect(typesIn(f).some((t) => DEFS[t].knot)).toBe(true)
})

describe.each(TYPES)('%s', (t) => {
  const def = DEFS[t]
  test('makes sound puzzles at every difficulty', () => {
    const rng = new Rng(5)
    for (let d = 1; d <= 8; d++)
      for (let k = 0; k < 2; k++) {
        const p = generate(t, def.step(d), rng.seed())
        expect(JSON.parse(JSON.stringify(p))).toEqual(p)
        expect(def.check(p, p.a), `answer passes, d${d}`).toBe(true)
        expect(p.a.every((v, i) => rightAt(def, p, i, v))).toBe(true)
        expect(def.faults?.(p, p.a) ?? []).toEqual([])
        expect(def.check(p, p.a.map(() => 0)), 'an untouched board is not solved').toBe(false)
        if (def.blank !== undefined) expect(def.check(p, p.a.map((v) => (v === def.blank ? 0 : v))), 'marks are optional').toBe(true)
        // Correct work in progress must never be called a mistake.
        for (let q = 0; q < 6; q++) {
          const share = rng.next()
          const v = p.a.map((x) => (rng.chance(share) ? x : 0))
          expect(def.faults?.(p, v) ?? [], `half-done d${d}`).toEqual([])
        }
        const [x0, y0, x1, y1] = def.bounds(p)
        for (let i = 0; i < p.a.length; i++) {
          const [x, y] = def.where(p, i)
          expect(x >= x0 && x <= x1 && y >= y0 && y <= y1).toBe(true)
        }
      }
  })
  test('the same seed makes the same puzzle', () => {
    expect(generate(t, def.step(3), 42)).toEqual(generate(t, def.step(3), 42))
    expect(generate(t, def.step(3), 42)).not.toEqual(generate(t, def.step(3), 43))
  })
})
