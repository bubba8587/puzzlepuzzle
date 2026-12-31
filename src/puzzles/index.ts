// dte:B6 sixFamilies, dte:A4 knownAndEndless
import { Rng } from '../engine/rng'
import { binairo } from './binairo'
import { bridges } from './bridges'
import { fillomino } from './fillomino'
import { futoshiki } from './futoshiki'
import { hitori } from './hitori'
import { kenken } from './kenken'
import { lights } from './lights'
import { lightup } from './lightup'
import { masyu } from './masyu'
import { hexmines, mines } from './mines'
import { mosaic } from './mosaic'
import { nonogram } from './nonogram'
import { numberlink } from './numberlink'
import { pipes } from './pipes'
import { shikaku } from './shikaku'
import { skyscrapers } from './skyscrapers'
import { slitherlink } from './slitherlink'
import { stars } from './stars'
import { sudoku } from './sudoku'
import { tents } from './tents'
import type { Def, FamilyId, Params, Puzzle, TypeId } from './types'

export const DEFS: Record<TypeId, Def> = {
  sudoku, futoshiki, skyscrapers, kenken,
  nonogram, binairo, hitori, mosaic,
  slitherlink, bridges, pipes, masyu,
  tents, stars, lightup,
  shikaku, fillomino, numberlink,
  mines, hexmines, lights,
}
export const TYPES = Object.keys(DEFS) as TypeId[]

export const FAMILIES: FamilyId[] = ['digits', 'shade', 'lines', 'place', 'carve', 'probe']
export const typesIn = (f: FamilyId): TypeId[] => TYPES.filter((t) => DEFS[t].family === f)

/**
 * Make one puzzle. Tries fresh attempts until one works, easing off if the size is stubborn. When deep
 * reasoning is asked for, a few candidates are compared and the deepest is kept.
 */
export function generate(t: TypeId, params: Params, seed: number): Puzzle {
  const rng = new Rng(seed)
  let p = { ...params }
  let best: Puzzle | null = null
  let extra = params.w * params.h > 260 ? 2 : 10
  for (let i = 1; ; i++) {
    const z = DEFS[t].make(p, new Rng(rng.seed()))
    if (z) {
      if (!best || z.grade > best.grade) best = z
      if (best.grade >= params.grade || extra-- <= 0) return best
    } else if (best && extra-- <= 0) return best
    else if (!best && i % 40 === 0) {
      // Better a slightly smaller or deeper puzzle than an endless wait.
      if (p.grade < 2) p = { ...p, grade: (p.grade + 1) as Params['grade'] }
      else p = { ...params, h: Math.max(4, p.h - (t === 'binairo' ? 2 : 1)), grade: 2 }
      if (SQUARE.has(t)) p.h = p.w
    }
  }
}
const SQUARE = new Set<TypeId>(['sudoku', 'futoshiki', 'skyscrapers', 'kenken', 'hitori', 'stars'])
