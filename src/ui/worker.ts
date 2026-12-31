// dte:B7 browserOnly
import { generate } from '../puzzles'
import type { Params, TypeId } from '../puzzles/types'

self.onmessage = (e: MessageEvent<{ id: number; t: TypeId; p: Params; seed: number }>) => {
  const { id, t, p, seed } = e.data
  try {
    self.postMessage({ id, puzzle: generate(t, p, seed) })
  } catch (err) {
    self.postMessage({ id, error: String(err) })
  }
}
