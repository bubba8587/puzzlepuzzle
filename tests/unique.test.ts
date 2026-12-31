// dte:B4 oneAnswer
import { expect, test } from 'vitest'
import { Rng } from '../src/engine/rng'
import { DEFS, generate, TYPES } from '../src/puzzles'
import { near6 } from '../src/puzzles/mines'
import { lattice, near8 } from '../src/puzzles/kit'
import { P, rightAt, type Params, type Puzzle, type TypeId } from '../src/puzzles/types'

/**
 * A second opinion that shares nothing with the solver: try every filling, dropping a branch as soon
 * as the type's own rule check calls it broken, and see how many finished boards pass.
 */
function search(p: Puzzle, limit = 2): number[][] {
  const def = DEFS[p.t]
  const n = p.a.length
  const v = new Array<number>(n).fill(0)
  for (const g of p.g) v[g] = p.a[g]
  const options = (s: number): number[] => {
    if (def.digits) return Array.from({ length: def.digits(p) }, (_, i) => i + 1)
    if (p.t === 'pipes') return [0, 1, 2, 3].filter((k) => ![0, 1, 2, 3].slice(0, k).some((q) => def.same!(p, s, q) && def.same!(p, s, k)))
    if (p.t === 'bridges') return [0, 1, 2]
    if (p.t === 'shikaku') {
      const out: number[] = []
      const [cell, area] = (p.c as { num: [number, number][] }).num[s]
      const [cx, cy] = [cell % p.w, Math.floor(cell / p.w)]
      for (let k = 0; k < p.w * p.h * p.w * p.h; k++) {
        const [x, y] = [k % p.w, Math.floor(k / p.w) % p.h]
        const [w, h] = [(Math.floor(k / p.w / p.h) % p.w) + 1, Math.floor(k / p.w / p.h / p.w) + 1]
        if (w * h === area && x <= cx && cx < x + w && y <= cy && cy < y + h && x + w <= p.w && y + h <= p.h) out.push(k + 1)
      }
      return out
    }
    return [2, 1]
  }
  // For line puzzles: a point whose lines are all decided must have the right number of them.
  const [W, H] = p.t === 'slitherlink' ? [p.w + 1, p.h + 1] : [p.w, p.h]
  const wants = (c: number): number[] => (p.t === 'numberlink' ? [(p.c as { end: number[] }).end[c] ? 1 : 2] : [0, 2])
  const lines = ['slitherlink', 'masyu', 'numberlink'].includes(p.t) ? lattice(W, H) : null
  const dead = (s: number): boolean =>
    !!lines && lines.ends(s).some((c) => {
      const es = lines.at(c)
      return es.every((e) => v[e]) && !wants(c).includes(es.filter((e) => v[e] === 1).length)
    })
  const opts = v.map((_, s) => options(s))
  const free = v.flatMap((x, s) => (p.g.includes(s) || (x && def.digits) ? [] : [s]))
  const found: number[][] = []
  const go = (i: number): void => {
    if (found.length >= limit) return
    if (i === free.length) {
      if (def.check(p, v)) found.push(v.slice())
      return
    }
    for (const x of opts[free[i]]) {
      v[free[i]] = x
      if (!dead(free[i]) && (!def.faults || !def.faults(p, v).length)) go(i + 1)
    }
    v[free[i]] = 0
  }
  go(0)
  return found
}

const SMALL: Partial<Record<TypeId, Params>> = {
  sudoku: P(4, 4, 2, 0), futoshiki: P(4, 4, 2, 0), skyscrapers: P(4, 4, 2, 0), kenken: P(4, 4, 2, 0, 3),
  nonogram: P(4, 4, 2, 0), binairo: P(4, 6, 2, 0), hitori: P(4, 4, 2, 0), mosaic: P(4, 4, 2, 0),
  slitherlink: P(3, 3, 2, 0), bridges: P(5, 5, 2, 0), pipes: P(3, 3, 2, 0), masyu: P(4, 4, 2, 0),
  tents: P(4, 5, 2, 0.5), stars: P(5, 5, 2, 0, 1), lightup: P(4, 5, 2, 0),
  shikaku: P(4, 4, 2, 0, 5), fillomino: P(4, 4, 2, 0, 5), numberlink: P(4, 4, 2, 0),
}

test.each(Object.keys(SMALL) as TypeId[])('%s: trying everything finds only the printed answer', (t) => {
  const rng = new Rng(77)
  for (let k = 0; k < 8; k++) {
    const p = generate(t, SMALL[t]!, rng.seed())
    const all = search(p)
    expect(all.length).toBe(1)
    expect(all[0].every((v, s) => rightAt(DEFS[t], p, s, v))).toBe(true)
  }
})

test.each([['mines', near8], ['hexmines', near6]] as const)('%s can always be finished without a guess', (t, near) => {
  const rng = new Rng(4)
  for (let k = 0; k < 6; k++) {
    const p = generate(t, P(5, 6, 2, 0, 0.17), rng.seed())
    const n = (p.c as { n: number[] }).n
    const open = new Set(p.g)
    for (let guard = 0; open.size < p.a.filter((v) => v === 1).length; guard++) {
      expect(guard).toBeLessThan(60)
      // Every way to place mines on the rim that fits all open numbers.
      const rim = p.a.flatMap((_, i) => (!open.has(i) && near(p.w, p.h, i).some((j) => open.has(j)) ? [i] : []))
      const ever = new Set<number>()
      const mine = new Set<number>()
      const nums = [...open].filter((i) => near(p.w, p.h, i).some((j) => !open.has(j)))
      const go = (at: number): void => {
        for (const i of nums) {
          const ns = near(p.w, p.h, i).filter((j) => !open.has(j))
          const on = ns.filter((j) => mine.has(j)).length
          if (on > n[i] || on + ns.filter((j) => rim.indexOf(j) >= at).length < n[i]) return
        }
        if (at === rim.length) return void mine.forEach((j) => ever.add(j))
        go(at + 1)
        mine.add(rim[at])
        go(at + 1)
        mine.delete(rim[at])
      }
      go(0)
      const safe = rim.filter((i) => !ever.has(i))
      expect(safe.length).toBeGreaterThan(0)
      for (const i of safe) {
        expect(p.a[i]).toBe(1)
        open.add(i)
      }
    }
  }
})

test('no type was left out of the check', () => {
  expect(TYPES.filter((t) => !SMALL[t]).sort()).toEqual(['hexmines', 'lights', 'mines'])
})
