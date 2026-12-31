// dte:B7 browserOnly
import type { State } from './state'
import { SIZE } from './torus'

export const KEY = 'puzzlepuzzle'

/** Storage can be missing or full (private windows, embedded pages); the game still runs. */
export function store(s: State): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
    return true
  } catch {
    return false
  }
}

export function parse(text: string): State | null {
  try {
    const s = JSON.parse(text) as State
    const ok =
      s.version === 1 && Array.isArray(s.tiles) && s.tiles.length === SIZE && Array.isArray(s.regions) && s.regions.length === 7 &&
      Number.isFinite(s.hints) && Number.isFinite(s.seen) && typeof s.work === 'object' && s.work !== null && !!s.options
    return ok ? s : null
  } catch {
    return null
  }
}

export function load(): State | null {
  try {
    const text = localStorage.getItem(KEY)
    return text ? parse(text) : null
  } catch {
    return null
  }
}

export const exportSave = (s: State): string => btoa(unescape(encodeURIComponent(JSON.stringify(s))))
export function importSave(code: string): State | null {
  try {
    return parse(decodeURIComponent(escape(atob(code.trim()))))
  } catch {
    return null
  }
}
