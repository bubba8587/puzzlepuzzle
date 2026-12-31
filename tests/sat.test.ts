// dte:B4 oneAnswer
import { expect, test } from 'vitest'
import { cuts } from '../src/engine/connect'
import { Rng, range } from '../src/engine/rng'
import { exactly, machine } from '../src/engine/rules'
import { Sat } from '../src/engine/sat'

const brute = (n: number, cs: number[][]): number[] => range(2 ** n).filter((m) => cs.every((c) => c.some((l) => ((m >> (Math.abs(l) - 1)) & 1) === (l > 0 ? 1 : 0))))

test('agrees with brute force on random clauses, with and without assumptions', () => {
  const rng = new Rng(1)
  for (let round = 0; round < 600; round++) {
    const n = 8
    const cs = range(rng.range(18, 40)).map(() => range(rng.range(1, 3) === 1 ? 2 : 3).map(() => (rng.int(n) + 1) * (rng.chance(0.5) ? 1 : -1)))
    const s = new Sat(rng)
    s.newVars(n)
    for (const c of cs) s.add(c)
    const as = rng.shuffle(range(n)).slice(0, 3).map((v) => (v + 1) * (rng.chance(0.5) ? 1 : -1))
    const free = brute(n, cs)
    const bound = brute(n, [...cs, ...as.map((l) => [l])])
    const r = s.solve(as)
    expect(r).toBe(bound.length > 0)
    if (r) {
      const m = range(n).reduce((t, v) => t | (s.model(v + 1) ? 1 << v : 0), 0)
      expect(bound).toContain(m)
    } else {
      // The core alone must already be impossible.
      expect(s.core.every((l) => as.includes(l))).toBe(true)
      expect(brute(n, [...cs, ...s.core.map((l) => [l])]).length).toBe(0)
    }
    expect(s.solve()).toBe(free.length > 0)
  }
})

test('counting rules allow exactly the right number, short and long lists', () => {
  for (const n of [5, 11]) for (const k of [0, 1, 3, n]) {
    const s = new Sat()
    const x = s.newVars(n)
    const g = s.newVar()
    exactly(s, x, k, g)
    let seen = 0
    for (let m = 0; m < 2 ** n; m += n > 8 ? 7 : 1) {
      const ok = range(n).filter((i) => (m >> i) & 1).length === k
      const lits = x.map((v, i) => ((m >> i) & 1 ? v : -v))
      expect(s.solve([g, ...lits])).toBe(ok)
      expect(s.solve([-g, ...lits])).toBe(true)
      seen++
    }
    expect(seen).toBeGreaterThan(10)
  }
})

test('a line machine accepts the same lines as running it by hand', () => {
  const s = new Sat()
  const x = s.newVars(6)
  // No two in a row, at least two in total.
  const next = (st: number, on: number): number | null => (on ? (st % 2 ? null : Math.min(st + 2, 4) + 1) : st - (st % 2))
  machine<number>(s, x.map((v) => [-v, v]), 0, next, (st) => st >= 4)
  for (let m = 0; m < 64; m++) {
    const bits = range(6).map((i) => (m >> i) & 1)
    const want = bits.every((b, i) => !b || !bits[i + 1]) && bits.filter(Boolean).length >= 2
    expect(s.solve(x.map((v, i) => (bits[i] ? v : -v)))).toBe(want)
  }
})

test('cuts name every undecided node that has to be in', () => {
  const rng = new Rng(9)
  const [w, h] = [4, 4]
  const near = (i: number): number[] => [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w].filter((j) => j >= 0 && j < w * h)
  const joined = (st: number[]): boolean => {
    const need = st.flatMap((s, i) => (s === 1 ? [i] : []))
    const seen = new Set([need[0]])
    for (const i of seen) for (const j of near(i)) if (st[j] !== -1) seen.add(j)
    return need.every((i) => seen.has(i))
  }
  for (let round = 0; round < 400; round++) {
    const st = range(w * h).map(() => rng.pick([1, 0, 0, -1, -1]))
    if (st.filter((s) => s === 1).length < 2) continue
    const got = cuts(w * h, near, (i) => st[i])
    if (!joined(st)) {
      expect(got.length).toBeGreaterThan(0)
      for (const c of got) expect(c.cut.every((i) => st[i] === -1)).toBe(true)
      continue
    }
    const must = range(w * h).filter((i) => st[i] === 0 && !joined(st.map((s, j) => (j === i ? -1 : s))))
    const named = new Set(got.flatMap((c) => c.cut.filter((i) => st[i] === 0)))
    expect([...named].sort()).toEqual(must.sort())
  }
})
