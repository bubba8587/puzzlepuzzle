// dte:B4 oneAnswer
import type { Lit, Sat } from './sat'

/** Building blocks for writing puzzle rules as clauses. A `guard` literal switches a rule on. */

const guarded = (guard: Lit | undefined, c: Lit[]): Lit[] => (guard ? [-guard, ...c] : c)

function subsets<T>(xs: readonly T[], k: number, f: (s: T[]) => void): void {
  const pick: T[] = []
  const go = (i: number): void => {
    if (pick.length === k) return f(pick)
    for (let j = i; j <= xs.length - (k - pick.length); j++) {
      pick.push(xs[j])
      go(j + 1)
      pick.pop()
    }
  }
  go(0)
}

export function atMostOne(s: Sat, xs: readonly Lit[], guard?: Lit): void {
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) s.add(guarded(guard, [-xs[i], -xs[j]]))
}

export function exactlyOne(s: Sat, xs: readonly Lit[]): void {
  s.add(xs)
  atMostOne(s, xs)
}

/** Counters for long lists: `out[j]` is true exactly when at least j+1 of xs are true. */
export function count(s: Sat, xs: readonly Lit[], top: number): Lit[] {
  let prev: Lit[] = []
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i]
    const now: Lit[] = []
    for (let j = 0; j < Math.min(i + 1, top); j++) {
      const v = s.newVar()
      const stay = prev[j]
      const up = j === 0 ? 0 : prev[j - 1]
      // v <-> stay or (x and up); a missing `stay` is false, and `up` for j = 0 is true.
      if (stay) s.add([-stay, v])
      s.add(j === 0 ? [-x, v] : [-x, -up, v])
      s.add(stay ? [-v, stay, x] : [-v, x])
      if (j > 0) s.add(stay ? [-v, stay, up] : [-v, up])
      now.push(v)
    }
    prev = now
  }
  return prev
}

export function exactly(s: Sat, xs: readonly Lit[], k: number, guard?: Lit): void {
  if (k < 0 || k > xs.length) return void s.add(guarded(guard, []))
  if (xs.length <= 9) {
    subsets(xs, k + 1, (c) => s.add(guarded(guard, c.map((l) => -l))))
    subsets(xs, xs.length - k + 1, (c) => s.add(guarded(guard, c.slice())))
    return
  }
  const c = count(s, xs, k + 1)
  if (k > 0) s.add(guarded(guard, [c[k - 1]]))
  if (k < xs.length) s.add(guarded(guard, [-c[k]]))
}

/**
 * The line `xs` (one list of literals per position, one literal per symbol) must be accepted by
 * a small state machine. Returns nothing; `done(state)` says whether a final state is accepted.
 */
export function machine<S extends string | number>(
  s: Sat,
  xs: readonly (readonly Lit[])[],
  start: S,
  next: (state: S, symbol: number, at: number) => S | null,
  done: (state: S) => boolean | Lit,
): void {
  let layer = new Map<S, Lit>()
  const yes = s.newVar()
  s.add([yes])
  layer.set(start, yes)
  for (let i = 0; i < xs.length; i++) {
    const after = new Map<S, Lit>()
    const into = new Map<S, Lit[]>()
    const bySymbol: Lit[][] = xs[i].map(() => [])
    for (const [st, v] of layer) {
      const outs: Lit[] = []
      xs[i].forEach((x, a) => {
        const to = next(st, a, i)
        if (to === null) return void s.add([-v, -x])
        let w = after.get(to)
        if (!w) {
          w = s.newVar()
          after.set(to, w)
          into.set(to, [])
        }
        const t = s.newVar()
        s.add([-t, v])
        s.add([-t, x])
        s.add([-t, w])
        s.add([-v, -x, t])
        outs.push(t)
        into.get(to)!.push(t)
        bySymbol[a].push(t)
      })
      s.add([-v, ...outs])
    }
    for (const [to, ts] of into) s.add([-after.get(to)!, ...ts])
    xs[i].forEach((x, a) => s.add([-x, ...bySymbol[a]]))
    layer = after
  }
  for (const [st, v] of layer) {
    const d = done(st)
    if (d === false) s.add([-v])
    else if (typeof d === 'number') s.add([-v, d])
  }
}
