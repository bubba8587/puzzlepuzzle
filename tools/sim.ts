// dte:C1 windOrUnpick, dte:A3 grindTheImpossible
// Plays two laps with made-up players and prints when each Knot falls: npm run sim
import { coilCost, hintCost, lapBoost, mixOf, pay, rate, tileRate, TUNE, worth } from '../src/world/economy'
import { openRegion, tick } from '../src/world/play'
import { isLit, newLap, undone, type State, type Work } from '../src/world/state'
import { centreTile, isCentre, petalsOf, SIZE } from '../src/world/torus'

interface Player {
  name: string
  /** Multiplies typical solve times. */
  pace: number
  /** Hardest level they enjoy at the start, and at the end. */
  from: number
  to: number
  /** Share of a Knot they buy with hints, and minutes of thinking on the rest. */
  buy: number
  think: number
  /** Minutes per sitting, and sittings per day. */
  sit: number
  sits: number
}
const PLAYERS: Player[] = [
  { name: 'casual', pace: 1.3, from: 2, to: 5, buy: 0.6, think: 20, sit: 15, sits: 3 },
  { name: 'regular', pace: 1, from: 3, to: 6, buy: 0.42, think: 30, sit: 30, sits: 3 },
  { name: 'expert', pace: 0.6, from: 5, to: 8, buy: 0.2, think: 45, sit: 45, sits: 3 },
]
/** Slots to find in the Knots met first, second, and so on (measured from the generators). */
const TOTAL = [95, 150, 190, 230, 260, 300, 330]

function run(p: Player, lapNo = 1, wound = 1): number {
  const s: State = newLap(7, lapNo, 0)
  s.wound = wound
  let now = 0
  let active = 0
  const lines: string[] = []
  const wait = (sec: number): void => {
    for (let left = sec; left > 0; left -= 60) tick(s, (now += Math.min(60, left) * 1000))
  }
  const spendTime = (sec: number): void => {
    for (let left = sec; left > 0; ) {
      const room = p.sit * 60 - (active % (p.sit * 60))
      const now1 = Math.min(left, room)
      wait(now1)
      active += now1
      left -= now1
      // A sitting is over: away until the next one.
      if (now1 === room) tick(s, (now += ((24 * 60) / p.sits - p.sit) * 60_000))
    }
  }
  const lit = (): number[] => Array.from({ length: SIZE }, (_, i) => i).filter((i) => !isCentre(i) && isLit(s, i))
  while (undone(s) < 7 && active < 3600 * 120) {
    const k = undone(s)
    const region = s.regions.findIndex((r) => r.open && !r.done)
    if (region < 0) break
    const knot = centreTile(region)
    const total = TOTAL[k]
    const fake = { d: 0, h: [] as number[], total } as unknown as Work
    s.work[knot] = fake
    let need = 0
    for (let i = 0; i < total * p.buy; i++) (need += hintCost(s, knot)), fake.h.push(i)
    delete s.work[knot]
    // Wind tiles while the windings pay for themselves soon, unless the Knot is nearly paid for.
    for (let bought = true; bought && s.hints < need * 0.6; ) {
      bought = false
      let best = -1
      let back = 45 * 60
      for (const t of lit()) {
        const r = tileRate(s, t)
        s.tiles[t].coils++
        const more = tileRate(s, t) - r
        s.tiles[t].coils--
        const q = coilCost(s, s.tiles[t].coils) / more
        if (q < back) (back = q), (best = t)
      }
      if (best >= 0 && s.hints >= coilCost(s, s.tiles[best].coils)) (s.hints -= coilCost(s, s.tiles[best].coils)), s.tiles[best].coils++, (bought = true)
    }
    if (s.hints >= need) {
      s.hints -= need
      spendTime(p.think * 60 * (1 + k * 0.25))
      s.regions[region].done = true
      s.keys++
      const next = s.regions.findIndex((r) => !r.open)
      if (next >= 0) openRegion(s, next)
      lines.push(`  Knot ${k + 1}: ${(active / 3600).toFixed(1).padStart(5)} h played, day ${(now / 86_400_000).toFixed(1).padStart(4)}, solves ${String(s.solves).padStart(3)}, cost ${need.toExponential(1)}, income ${rate(s).toExponential(1)}/s`)
      continue
    }
    const top = Math.min(p.to, Math.round(p.from + ((p.to - p.from) * k) / 4))
    let best = -1
    let level = 1
    let score = 0
    for (const t of s.regions.flatMap((r, i) => (r.open ? petalsOf(i) : [])))
      for (let d = 1; d <= Math.min(top, s.tiles[t].rank + 1); d++) {
        const got = pay(s, t, d).total + (d > s.tiles[t].rank ? worth(d) * 40 * TUNE.knot ** k : 0)
        const q = got / (TUNE.time[d - 1] * p.pace + 20)
        if (q > score) (score = q), (best = t), (level = d)
      }
    spendTime(TUNE.time[level - 1] * p.pace + 20)
    s.hints += pay(s, best, level).total
    s.solves++
    s.recent = [...s.recent, s.tiles[best].type].slice(-6)
    s.tiles[best].rank = Math.max(s.tiles[best].rank, level)
  }
  const again = lapBoost(s)
  console.log(`${p.name}, lap ${lapNo}, next lap ×${(wound * again).toFixed(1)} (mix ${mixOf(s.recent).toFixed(1)}, ${s.solves} solves)\n${lines.join('\n')}`)
  return wound * again
}
for (const p of PLAYERS) run(p, 2, run(p))
