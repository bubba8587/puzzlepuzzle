// dte:B1 hexTorus, dte:B2 knotsAreGates, dte:B3 hintIsAnswer, dte:B5 tilesPlayThemselves, dte:B9 neverPunished, dte:B10 lapsForever, dte:C1 windOrUnpick, dte:C2 mixPays, dte:C3 closedLoops, dte:C4 regionPerks
import { describe, expect, test } from 'vitest'
import { Rng, range } from '../src/engine/rng'
import { DEFS, FAMILIES, generate } from '../src/puzzles'
import { affordable, away, boost, closedLines, coilCost, hintCost, lapBoost, mixOf, pay, rate, tileRate } from '../src/world/economy'
import { begin, canLap, hint, lap, lockOf, openRegion, solved, tick, win, wind } from '../src/world/play'
import { exportSave, importSave, parse } from '../src/world/save'
import { knotTypes, newLap, paramsFor, type State } from '../src/world/state'
import { centreOf, centreTile, isCentre, LINES, linesThrough, neighbours, petalsOf, regionOf, SIZE } from '../src/world/torus'

const fresh = (lapNo = 1): State => newLap(3, lapNo, 0)
const HOME = petalsOf(0)
/** Solve a tile the honest way: generate, fill in the answer, bank it. */
const play = (s: State, tile: number, d = 1) => {
  const w = begin(s, tile, d, generate(s.tiles[tile].type, paramsFor(s, tile, d), tile + d))
  w.v = w.p.a.slice()
  return win(s, tile)!
}

describe('the torus', () => {
  test('neighbours go both ways and there are always six', () => {
    for (const i of range(SIZE)) {
      expect(new Set(neighbours(i)).size).toBe(6)
      for (const j of neighbours(i)) expect(neighbours(j)).toContain(i)
    }
  })
  test('seven regions of seven, each touching the other six', () => {
    const regions = range(7).map((r) => range(SIZE).filter((i) => regionOf(i) === r))
    for (const [r, tiles] of regions.entries()) {
      expect(tiles.length).toBe(7)
      expect(tiles.filter(isCentre)).toEqual([centreTile(r)])
      expect(petalsOf(r).every((p) => centreOf(p) === centreTile(r))).toBe(true)
      expect(new Set(tiles.flatMap(neighbours).map(regionOf)).size).toBe(7)
    }
  })
  test('21 lines, each through three regions and exactly one centre', () => {
    expect(LINES.length).toBe(21)
    for (const l of LINES) {
      expect(new Set(l).size).toBe(7)
      expect(new Set(l.map(regionOf)).size).toBe(3)
      expect(l.filter(isCentre).length).toBe(1)
      l.forEach((t, k) => expect(neighbours(t)).toContain(l[(k + 1) % 7]))
    }
    for (const i of range(SIZE)) expect(linesThrough(i).length).toBe(3)
  })
})

describe('a new world', () => {
  test('home samples every family and each other region keeps to one', () => {
    for (const n of [1, 2, 5]) {
      const s = newLap(n * 11, n, 0)
      expect(new Set(HOME.map((t) => DEFS[s.tiles[t].type].family)).size).toBe(6)
      expect(s.regions.slice(1).map((r) => r.family).sort()).toEqual(FAMILIES.slice().sort())
      for (let r = 1; r < 7; r++) for (const t of petalsOf(r)) expect(DEFS[s.tiles[t].type].family).toBe(s.regions[r].family)
      for (let r = 0; r < 7; r++) expect(DEFS[s.tiles[centreTile(r)].type].knot).toBeDefined()
      expect(s.regions.filter((r) => r.open).length).toBe(1)
    }
    for (const f of FAMILIES) expect(knotTypes(f).length).toBeGreaterThan(0)
  })
})

describe('money', () => {
  test('nothing is earned until something is solved, and harder solves earn more', () => {
    const s = fresh()
    expect(rate(s)).toBe(0)
    play(s, HOME[0], 1)
    const easy = rate(s)
    expect(easy).toBeGreaterThan(0)
    play(s, HOME[0], 2)
    expect(rate(s)).toBeGreaterThan(easy * 2)
    for (let d = 1; d < 8; d++) expect(pay(s, HOME[1], d + 1).total).toBeGreaterThan(pay(s, HOME[1], d).total * 1.5)
  })
  test('replaying an easier level never lowers a tile', () => {
    const s = fresh()
    play(s, HOME[0], 3)
    play(s, HOME[0], 1)
    expect(s.tiles[HOME[0]].rank).toBe(3)
  })
  test('lit neighbours help, and variety pays', () => {
    const s = fresh()
    play(s, HOME[0])
    const alone = tileRate(s, HOME[0])
    play(s, neighbours(HOME[0]).find((t) => HOME.includes(t))!)
    expect(tileRate(s, HOME[0])).toBeGreaterThan(alone)
    expect(mixOf(['sudoku', 'sudoku'], 'sudoku')).toBe(1)
    expect(mixOf(['sudoku', 'tents'], 'mines')).toBeGreaterThan(mixOf(['sudoku', 'sudoku'], 'mines'))
  })
  test('winding costs hints, raises income, and never overspends', () => {
    const s = fresh()
    play(s, HOME[0], 2)
    s.hints = 5000
    const n = affordable(s, HOME[0])
    const r = rate(s)
    expect(n).toBeGreaterThan(1)
    expect(wind(s, HOME[0], 999)).toBe(n)
    expect(s.hints).toBeGreaterThanOrEqual(0)
    expect(s.hints).toBeLessThan(coilCost(s, n))
    expect(rate(s)).toBeGreaterThan(r)
    expect(wind(s, HOME[1])).toBe(0)
  })
  test('away income is slower and capped, and Afterglow lifts both', () => {
    const s = fresh()
    play(s, HOME[0], 4)
    const hour = away(s, 3600).hints
    expect(hour).toBeLessThan(rate(s) * 3600)
    expect(away(s, 1e6).counted).toBe(8 * 3600)
    s.regions.find((r) => r.family === 'shade')!.done = true
    expect(away(s, 1e6).counted).toBe(24 * 3600)
    const before = s.hints
    s.seen = 0
    const t = tick(s, 3_600_000)
    expect(t.away).toBe(3600)
    expect(s.hints - before).toBeCloseTo(t.gained)
    // A clock that jumps backwards takes nothing away.
    expect(tick(s, 0).gained).toBe(0)
  })
})

describe('hints', () => {
  test('a hint fixes a mistake first, locks it, and enough of them finish anything', () => {
    for (const type of ['sudoku', 'pipes', 'mines', 'shikaku', 'bridges', 'lights', 'numberlink'] as const) {
      const s = fresh()
      const tile = HOME[0]
      s.tiles[tile].type = type
      const w = begin(s, tile, 2, generate(type, paramsFor(s, tile, 2), 5))
      s.hints = 1e9
      const rng = new Rng(1)
      if (type === 'sudoku') {
        const wrong = w.v.findIndex((v) => !v)
        w.v[wrong] = (w.p.a[wrong] % 6) + 1
        expect(hint(s, tile, rng)).toBe(wrong)
        expect(w.v[wrong]).toBe(w.p.a[wrong])
        expect(lockOf(w, wrong)).toBe(2)
      }
      for (let i = 0; i < w.p.a.length + 1 && !solved(w); i++) expect(hint(s, tile, rng)).toBeGreaterThanOrEqual(0)
      expect(solved(w), type).toBe(true)
    }
  })
  test('the first one is free, later ones climb, and they cannot be bought on credit', () => {
    const s = fresh()
    const tile = HOME[0]
    begin(s, tile, 5, generate('sudoku', paramsFor(s, tile, 5), 5))
    const rng = new Rng(1)
    expect(hintCost(s, tile)).toBe(0)
    expect(hint(s, tile, rng)).toBeGreaterThanOrEqual(0)
    const second = hintCost(s, tile)
    expect(second).toBeGreaterThan(0)
    expect(hint(s, tile, rng)).toBe(-1)
    s.hints = second
    expect(hint(s, tile, rng)).toBeGreaterThanOrEqual(0)
    expect(s.hints).toBe(0)
    expect(hintCost(s, tile)).toBeGreaterThan(second)
  })
  test('a slip lowers the pay and never takes the puzzle', () => {
    const s = fresh()
    expect(pay(s, HOME[0], 3, 1).total).toBeLessThan(pay(s, HOME[0], 3).total)
    expect(pay(s, HOME[0], 3, 99).total).toBeGreaterThan(0)
  })
})

describe('knots, keys and laps', () => {
  test('undoing a Knot gives one key, one key opens one region, and all seven allow a lap', () => {
    const s = fresh()
    for (let k = 0; k < 7; k++) {
      expect(canLap(s)).toBe(false)
      const region = s.regions.findIndex((r) => r.open && !r.done)
      const b = boost(s)
      const tile = centreTile(region)
      // A tiny stand-in, since only the bookkeeping matters here.
      const w = begin(s, tile, 0, generate('sudoku', DEFS.sudoku.step(1), k))
      expect(win(s, tile)).toBe(null)
      w.v = w.p.a.slice()
      expect(win(s, tile)!.knot).toBe(true)
      expect(boost(s)).toBeGreaterThan(b)
      if (k === 6) break
      expect(s.keys).toBe(1)
      const next = s.regions.findIndex((r) => !r.open)
      expect(openRegion(s, next)).toBe(true)
      expect(openRegion(s, s.regions.findIndex((r) => !r.open))).toBe(false)
    }
    expect(s.keys).toBe(0)
    expect(canLap(s)).toBe(true)
    const n = lap(s, 99, 5)
    expect([n.lap, n.hints]).toEqual([2, 0])
    expect(boost(n)).toBeCloseTo(lapBoost(s))
    // A second lap stacks on the first instead of fading beside it.
    n.regions.forEach((r) => (r.open = r.done = true))
    expect(lap(n, 1, 6).wound).toBeCloseTo(n.wound * lapBoost(n))
  })
  test('lighting a whole line closes a loop', () => {
    const s = fresh()
    const line = LINES[0]
    for (const t of line) if (isCentre(t)) s.regions[regionOf(t)].done = true
    for (const t of line.filter((t) => !isCentre(t)).slice(1)) s.tiles[t].rank = 1
    expect(closedLines(s)).toEqual([])
    const last = line.filter((t) => !isCentre(t))[0]
    expect(play(s, last).loops).toEqual([0])
  })
  test('Knots get dearer, and perks change what they say they change', () => {
    const s = fresh()
    const knot = centreTile(0)
    const w = begin(s, knot, 0, generate('sudoku', DEFS.sudoku.step(3), 1))
    const first = hintCost(s, knot)
    expect(hintCost(s, knot, true)).toBeGreaterThan(first * 2)
    w.h = w.p.a.map((_, i) => i).slice(0, 20)
    const plain = hintCost(s, knot)
    expect(plain).toBeGreaterThan(first)
    const on = (f: string, v: boolean): void => void (s.regions.find((r) => r.family === f)!.done = v)
    const steps = plain / first
    on('digits', true)
    const at20 = hintCost(s, knot)
    w.h = []
    expect(at20 / hintCost(s, knot)).toBeLessThan(steps)
    on('digits', false)
    on('probe', true)
    w.h = [1, 2]
    expect(hintCost(s, knot)).toBe(0)
  })
})

test('a save survives the round trip, and junk is refused', () => {
  const s = fresh()
  play(s, HOME[0], 2)
  begin(s, HOME[1], 1, generate(s.tiles[HOME[1]].type, paramsFor(s, HOME[1], 1), 1))
  expect(importSave(exportSave(s))).toEqual(s)
  for (const bad of ['', 'nope', '{}', 'null', '{"version":1}', btoa('{"version":2}')]) {
    expect(importSave(bad)).toBe(null)
    expect(parse(bad)).toBe(null)
  }
})

describe('found in review', () => {
  test('buying every piece of a normal puzzle always costs more than it pays', () => {
    for (const type of Object.keys(DEFS) as (keyof typeof DEFS)[])
      for (const [rank, d] of [[2, 1], [6, 3], [8, 8]]) {
        const s = fresh()
        HOME.forEach((t) => (s.tiles[t].rank = rank))
        s.recent = ['tents', 'mines', 'pipes', 'shikaku', 'hitori']
        s.solves = 4
        s.regions.find((r) => r.family === 'place')!.done = true
        const tile = HOME[0]
        s.tiles[tile].type = type
        const w = begin(s, tile, d, generate(type, paramsFor(s, tile, d), 9))
        s.hints = 1e12
        const rng = new Rng(2)
        while (!solved(w)) expect(hint(s, tile, rng)).toBeGreaterThanOrEqual(0)
        expect(1e12 - s.hints, `${type} level ${d}, ${w.total} pieces`).toBeGreaterThan(pay(s, tile, d).total)
      }
  })
  test('a hint goes to a planted mistake first in every type that can have one', () => {
    for (const type of ['binairo', 'shikaku', 'hitori', 'slitherlink', 'fillomino', 'lights'] as const) {
      const s = fresh()
      const tile = HOME[0]
      s.tiles[tile].type = type
      const w = begin(s, tile, 3, generate(type, paramsFor(s, tile, 3), 4))
      const at = w.p.a.findIndex((a, i) => !w.p.g.includes(i) && a !== 1)
      w.v[at] = 1
      expect(hint(s, tile, new Rng(3)), type).toBe(at)
      expect(w.v[at]).toBe(w.p.a[at])
    }
  })
  test('a Shikaku hint clears rectangles drawn across it', () => {
    const s = fresh()
    const tile = HOME[0]
    s.tiles[tile].type = 'shikaku'
    const p = generate('shikaku', paramsFor(s, tile, 3), 4)
    const w = begin(s, tile, 3, p)
    s.hints = 1e9
    // The right answer for one number, given to its neighbours, covers cells that belong to others.
    const [a, b] = [0, 1]
    w.v[a] = p.a[b]
    expect(hint(s, tile, new Rng(1), b)).toBe(b)
    expect(w.v[b]).toBe(p.a[b])
    expect(w.v[a]).toBe(0)
  })
})
