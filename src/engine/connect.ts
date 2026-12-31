// dte:B4 oneAnswer
/**
 * Connectivity reasoning on a graph whose nodes are in (1), undecided (0) or out (-1). Each result says:
 * `a` and `b` are both in, so at least one node of `cut` has to be in as well.
 */
export interface Cut {
  a: number
  b: number
  cut: number[]
}

export function cuts(n: number, near: (i: number) => readonly number[], state: (i: number) => number): Cut[] {
  const st = new Int8Array(n)
  for (let i = 0; i < n; i++) st[i] = state(i)
  const out: Cut[] = []
  const disc = new Int32Array(n)
  const low = new Int32Array(n)
  const need = new Int32Array(n)
  const parent = new Int32Array(n).fill(-1)
  const order: number[] = []
  const roots: number[] = []
  let time = 0
  for (let s = 0; s < n; s++) {
    if (st[s] !== 1 || disc[s]) continue
    roots.push(s)
    // Depth-first walk without recursion, so giant boards are safe.
    const stack: [number, number][] = [[s, 0]]
    disc[s] = low[s] = ++time
    need[s] = 1
    order.push(s)
    while (stack.length) {
      const top = stack[stack.length - 1]
      const u = top[0]
      const ns = near(u)
      if (top[1] < ns.length) {
        const v = ns[top[1]++]
        if (st[v] === -1) continue
        if (!disc[v]) {
          parent[v] = u
          disc[v] = low[v] = ++time
          need[v] = st[v] === 1 ? 1 : 0
          order.push(v)
          stack.push([v, 0])
        } else if (v !== parent[u]) low[u] = Math.min(low[u], disc[v])
      } else {
        stack.pop()
        const p = parent[u]
        if (p >= 0) {
          low[p] = Math.min(low[p], low[u])
          need[p] += need[u]
        }
      }
    }
  }
  const surround = (set: Set<number>, extra: number): number[] => {
    const cut = new Set<number>()
    if (extra >= 0) cut.add(extra)
    for (const u of set) for (const v of near(u)) if (st[v] === -1) cut.add(v)
    return [...cut]
  }
  if (roots.length > 1) {
    // The parts can never meet again.
    for (const r of roots.slice(0, -1)) {
      const set = new Set<number>()
      const todo = [r]
      set.add(r)
      while (todo.length) for (const v of near(todo.pop()!)) if (st[v] !== -1 && !set.has(v)) set.add(v), todo.push(v)
      out.push({ a: r, b: roots[roots.length - 1], cut: surround(set, -1) })
    }
    return out
  }
  if (!roots.length) return out
  const total = need[roots[0]]
  const kids: number[][] = Array.from({ length: n }, () => [])
  for (const u of order) if (parent[u] >= 0) kids[parent[u]].push(u)
  const done = new Uint8Array(n)
  for (const u of order) {
    const c = parent[u]
    if (c < 0 || st[c] !== 0 || done[c] || low[u] < disc[c] || need[u] === 0 || need[u] === total) continue
    done[c] = 1
    const set = new Set<number>([u])
    const todo = [u]
    while (todo.length) for (const v of kids[todo.pop()!]) set.add(v), todo.push(v)
    let a = -1
    for (const v of set) if (st[v] === 1) a = v
    out.push({ a, b: roots[0], cut: surround(set, c) })
  }
  return out
}
