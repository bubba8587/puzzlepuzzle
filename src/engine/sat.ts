// dte:B4 oneAnswer
import type { Rng } from './rng'

/** Literals are signed variable numbers: 7 is "variable 7 is true", -7 is "variable 7 is false". */
export type Lit = number

type Clause = { lits: number[]; learnt: boolean; act: number; dead: boolean }

const enc = (l: Lit): number => (l > 0 ? l * 2 : -l * 2 + 1)
const dec = (i: number): Lit => (i & 1 ? -(i >> 1) : i >> 1)

/**
 * A small conflict-driven SAT solver with assumptions and cores. Every puzzle type is
 * checked by writing its rules as clauses and asking for a second answer.
 */
export class Sat {
  vars = 0
  /** False once the clauses contradict each other outright. */
  ok = true
  /** After an UNSAT solve: the assumptions that caused it. */
  core: Lit[] = []
  conflicts = 0

  private val: number[] = [0, 0]
  private watches: Clause[][] = [[], []]
  private level: number[] = [0]
  private reason: (Clause | null)[] = [null]
  private activity: number[] = [0]
  private phase: number[] = [0]
  private seen: number[] = [0]
  private heap: number[] = []
  private heapPos: number[] = [-1]
  private trail: number[] = []
  private lims: number[] = []
  private qhead = 0
  private inc = 1
  private cinc = 1
  private learnts: Clause[] = []
  private saved: number[] = []

  constructor(private rng?: Rng) {}

  newVar(): number {
    const v = ++this.vars
    this.val.push(0, 0)
    this.watches.push([], [])
    this.level.push(0)
    this.reason.push(null)
    this.activity.push(this.rng ? this.rng.next() * 1e-4 : 0)
    this.phase.push(this.rng && this.rng.next() < 0.5 ? 1 : 0)
    this.seen.push(0)
    this.heapPos.push(-1)
    this.heapInsert(v)
    return v
  }

  newVars(n: number): number[] {
    const out: number[] = []
    for (let i = 0; i < n; i++) out.push(this.newVar())
    return out
  }

  add(lits: readonly Lit[]): boolean {
    if (!this.ok) return false
    if (this.lims.length) this.cancel(0)
    const out: number[] = []
    for (const l of lits) {
      const e = enc(l)
      if (this.val[e] === 1 || out.includes(e ^ 1)) return true
      if (this.val[e] === -1 || out.includes(e)) continue
      out.push(e)
    }
    if (out.length === 0) return (this.ok = false)
    if (out.length === 1) {
      this.enqueue(out[0], null)
      if (this.propagate()) this.ok = false
      return this.ok
    }
    this.attach({ lits: out, learnt: false, act: 0, dead: false })
    return true
  }

  /** true: satisfiable (read with `model`). false: not (read `core`). null: gave up after `budget` conflicts. */
  solve(assumptions: readonly Lit[] = [], budget = Infinity): boolean | null {
    this.core = []
    if (!this.ok) return false
    this.cancel(0)
    const as = assumptions.map(enc)
    const stop = this.conflicts + budget
    let restart = 0
    for (;;) {
      const r = this.search(as, 100 * luby(restart++), stop)
      if (r !== undefined) {
        if (r === true) {
          this.saved = this.val.slice()
        }
        this.cancel(0)
        return r
      }
    }
  }

  model(l: Lit): boolean {
    return this.saved[enc(l)] === 1
  }

  /** Assume these and follow the direct consequences only. False on contradiction. Undo with `release`. */
  assume(lits: readonly Lit[]): boolean {
    this.cancel(0)
    if (!this.ok) return false
    this.lims.push(this.trail.length)
    for (const l of lits) {
      const e = enc(l)
      if (this.val[e] === -1) return false
      if (this.val[e] === 0) this.enqueue(e, null)
    }
    return !this.propagate()
  }

  /** Current value after `assume`: 1 true, -1 false, 0 not settled. */
  value(l: Lit): number {
    return this.val[enc(l)]
  }

  /** Would adding this literal contradict directly? Leaves the state as it was. */
  probe(l: Lit): boolean {
    const e = enc(l)
    if (this.val[e] !== 0) return this.val[e] === 1
    const depth = this.lims.length
    this.lims.push(this.trail.length)
    this.enqueue(e, null)
    const bad = this.propagate()
    this.cancel(depth)
    return !bad
  }

  /** Settle a literal at the current depth and follow its consequences. */
  imply(l: Lit): boolean {
    const e = enc(l)
    if (this.val[e] === 1) return true
    if (this.val[e] === -1) return false
    this.enqueue(e, null)
    return !this.propagate()
  }

  release(): void {
    this.cancel(0)
  }

  private attach(c: Clause): void {
    this.watches[c.lits[0]].push(c)
    this.watches[c.lits[1]].push(c)
    if (c.learnt) this.learnts.push(c)
  }

  private enqueue(e: number, why: Clause | null): void {
    this.val[e] = 1
    this.val[e ^ 1] = -1
    const v = e >> 1
    this.level[v] = this.lims.length
    this.reason[v] = why
    this.trail.push(e)
  }

  private cancel(depth: number): void {
    if (this.lims.length <= depth) return
    const at = this.lims[depth]
    for (let i = this.trail.length - 1; i >= at; i--) {
      const e = this.trail[i]
      const v = e >> 1
      this.val[e] = 0
      this.val[e ^ 1] = 0
      this.phase[v] = e & 1 ? 0 : 1
      this.reason[v] = null
      if (this.heapPos[v] < 0) this.heapInsert(v)
    }
    this.trail.length = at
    this.lims.length = depth
    this.qhead = at
  }

  private propagate(): Clause | null {
    const val = this.val
    while (this.qhead < this.trail.length) {
      const np = this.trail[this.qhead++] ^ 1
      const ws = this.watches[np]
      const n = ws.length
      let j = 0
      for (let i = 0; i < n; i++) {
        const c = ws[i]
        if (c.dead) continue
        const L = c.lits
        if (L[0] === np) {
          L[0] = L[1]
          L[1] = np
        }
        const first = L[0]
        if (val[first] === 1) {
          ws[j++] = c
          continue
        }
        let moved = false
        for (let k = 2; k < L.length; k++) {
          const lk = L[k]
          if (val[lk] !== -1) {
            L[1] = lk
            L[k] = np
            this.watches[lk].push(c)
            moved = true
            break
          }
        }
        if (moved) continue
        ws[j++] = c
        if (val[first] === -1) {
          while (++i < n) ws[j++] = ws[i]
          ws.length = j
          this.qhead = this.trail.length
          return c
        }
        this.enqueue(first, c)
      }
      ws.length = j
    }
    return null
  }

  private search(as: number[], limit: number, stop: number): boolean | null | undefined {
    let count = 0
    for (;;) {
      const confl = this.propagate()
      if (confl) {
        this.conflicts++
        count++
        if (this.lims.length === 0) {
          this.ok = false
          return false
        }
        this.learn(confl)
        this.inc /= 0.95
        this.cinc /= 0.999
        if (this.learnts.length > 4000 + this.conflicts * 0.1) this.reduceDb()
        continue
      }
      if (this.conflicts >= stop) return null
      if (count >= limit) {
        this.cancel(0)
        return undefined
      }
      let next = -1
      while (this.lims.length < as.length) {
        const a = as[this.lims.length]
        if (this.val[a] === 1) this.lims.push(this.trail.length)
        else if (this.val[a] === -1) {
          this.explain(a)
          return false
        } else {
          next = a
          break
        }
      }
      if (next < 0) {
        let v = 0
        while (this.heap.length) {
          v = this.heapPop()
          if (this.val[v * 2] === 0) break
          v = 0
        }
        if (!v) return true
        next = this.phase[v] ? v * 2 : v * 2 + 1
      }
      this.lims.push(this.trail.length)
      this.enqueue(next, null)
    }
  }

  private learn(confl: Clause): void {
    const { seen, level, reason, trail } = this
    const here = this.lims.length
    const out: number[] = [0]
    const clear: number[] = []
    let open = 0
    let p = -1
    let idx = trail.length - 1
    let c: Clause | null = confl
    do {
      const L = c!.lits
      if (c!.learnt) this.bumpClause(c!)
      for (let k = p < 0 ? 0 : 1; k < L.length; k++) {
        const q = L[k]
        const v = q >> 1
        if (seen[v] || level[v] === 0) continue
        seen[v] = 1
        clear.push(v)
        this.bump(v)
        if (level[v] >= here) open++
        else out.push(q)
      }
      while (!seen[trail[idx] >> 1]) idx--
      p = trail[idx--]
      c = reason[p >> 1]
      open--
    } while (open > 0)
    out[0] = p ^ 1
    let j = 1
    for (let i = 1; i < out.length; i++) {
      const r = reason[out[i] >> 1]
      let keep = !r
      if (r) for (const q of r.lits) if (q !== (out[i] ^ 1) && !seen[q >> 1] && level[q >> 1] > 0) keep = true
      if (keep) out[j++] = out[i]
    }
    out.length = j
    for (const v of clear) seen[v] = 0
    if (out.length === 1) {
      this.cancel(0)
      this.enqueue(out[0], null)
      return
    }
    let m = 1
    for (let i = 2; i < out.length; i++) if (level[out[i] >> 1] > level[out[m] >> 1]) m = i
    const t = out[1]
    out[1] = out[m]
    out[m] = t
    this.cancel(level[out[1] >> 1])
    const cl: Clause = { lits: out, learnt: true, act: this.cinc, dead: false }
    this.attach(cl)
    this.enqueue(out[0], cl)
  }

  /** Which assumptions force `a` to be false. */
  private explain(a: number): void {
    const core = [dec(a)]
    const { seen, level, reason, trail } = this
    if (this.lims.length) {
      seen[a >> 1] = 1
      for (let i = trail.length - 1; i >= this.lims[0]; i--) {
        const v = trail[i] >> 1
        if (!seen[v]) continue
        const r = reason[v]
        if (!r) core.push(dec(trail[i]))
        else for (const q of r.lits) if (level[q >> 1] > 0) seen[q >> 1] = 1
        seen[v] = 0
      }
      seen[a >> 1] = 0
    }
    this.core = core
  }

  private reduceDb(): void {
    const ls = this.learnts
    ls.sort((x, y) => x.act - y.act)
    const half = ls.length >> 1
    const kept: Clause[] = []
    for (let i = 0; i < ls.length; i++) {
      const c = ls[i]
      const locked = this.reason[c.lits[0] >> 1] === c && this.val[c.lits[0]] === 1
      if (i < half && c.lits.length > 2 && !locked) c.dead = true
      else kept.push(c)
    }
    this.learnts = kept
  }

  private bumpClause(c: Clause): void {
    if ((c.act += this.cinc) > 1e20) {
      for (const d of this.learnts) d.act *= 1e-20
      this.cinc *= 1e-20
    }
  }

  private bump(v: number): void {
    if ((this.activity[v] += this.inc) > 1e100) {
      for (let i = 1; i <= this.vars; i++) this.activity[i] *= 1e-100
      this.inc *= 1e-100
    }
    if (this.heapPos[v] >= 0) this.heapUp(this.heapPos[v])
  }

  private heapInsert(v: number): void {
    this.heapPos[v] = this.heap.length
    this.heap.push(v)
    this.heapUp(this.heap.length - 1)
  }

  private heapUp(i: number): void {
    const { heap, heapPos, activity } = this
    const v = heap[i]
    while (i > 0) {
      const p = (i - 1) >> 1
      if (activity[heap[p]] >= activity[v]) break
      heap[i] = heap[p]
      heapPos[heap[i]] = i
      i = p
    }
    heap[i] = v
    heapPos[v] = i
  }

  private heapPop(): number {
    const { heap, heapPos, activity } = this
    const top = heap[0]
    const last = heap.pop()!
    heapPos[top] = -1
    if (heap.length) {
      let i = 0
      for (;;) {
        let c = i * 2 + 1
        if (c >= heap.length) break
        if (c + 1 < heap.length && activity[heap[c + 1]] > activity[heap[c]]) c++
        if (activity[heap[c]] <= activity[last]) break
        heap[i] = heap[c]
        heapPos[heap[i]] = i
        i = c
      }
      heap[i] = last
      heapPos[last] = i
    }
    return top
  }
}

function luby(i: number): number {
  let size = 1
  let seq = 0
  while (size < i + 1) {
    seq++
    size = 2 * size + 1
  }
  while (size - 1 !== i) {
    size = (size - 1) >> 1
    seq--
    i = i % size
  }
  return 2 ** seq
}
