// dte:B7 browserOnly
import { generate } from '../puzzles'
import type { Params, Puzzle, TypeId } from '../puzzles/types'
import Maker from './worker?worker&inline'

type Job = { ok: (p: Puzzle) => void; no: (e: Error) => void; t: TypeId; p: Params; seed: number }

/** One background maker. If workers are blocked, puzzles are made on the page itself. */
class Bench {
  private worker: Worker | null = null
  private jobs = new Map<number, Job>()
  private next = 1
  constructor() {
    this.hire()
  }
  private hire(): void {
    try {
      this.worker = new Maker()
      this.worker.onmessage = (e: MessageEvent<{ id: number; puzzle?: Puzzle; error?: string }>) => {
        const j = this.jobs.get(e.data.id)
        this.jobs.delete(e.data.id)
        if (e.data.puzzle) j?.ok(e.data.puzzle)
        else j?.no(new Error(e.data.error))
      }
      this.worker.onerror = () => this.fallBack()
    } catch {
      this.worker = null
    }
  }
  /** Forget everything in the queue, including what is being made right now. */
  clear(): void {
    if (!this.jobs.size || !this.worker) return
    this.worker.terminate()
    this.jobs.clear()
    this.hire()
  }
  private fallBack(): void {
    this.worker = null
    const left = [...this.jobs.values()]
    this.jobs.clear()
    for (const j of left) this.here(j)
  }
  private here(j: Job): void {
    setTimeout(() => {
      try {
        j.ok(generate(j.t, j.p, j.seed))
      } catch (e) {
        j.no(e as Error)
      }
    }, 20)
  }
  make(t: TypeId, p: Params, seed: number): Promise<Puzzle> {
    return new Promise((ok, no) => {
      const j: Job = { ok, no, t, p, seed }
      if (!this.worker) return this.here(j)
      const id = this.next++
      this.jobs.set(id, j)
      this.worker.postMessage({ id, t, p, seed })
    })
  }
}

let front: Bench | null = null
let back: Bench | null = null
/** The puzzle the player is waiting for. Only the latest order counts; earlier ones are dropped and never answer. */
export function order(t: TypeId, p: Params, seed: number): Promise<Puzzle> {
  front ??= new Bench()
  front.clear()
  return front.make(t, p, seed)
}
/** Little puzzles for the map, kept out of the player's way. */
export const doodle = (t: TypeId, p: Params, seed: number): Promise<Puzzle> => (back ??= new Bench()).make(t, p, seed)
