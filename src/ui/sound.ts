// dte:C5 musicBox
/** Everything is plucked from one five-note scale, so any mix of tiles sounds all right together. */
const SCALE = [0, 2, 4, 7, 9]
const pitch = (step: number): number => 196 * 2 ** (Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5] / 12)

class Box {
  on = true
  private ctx: AudioContext | null = null
  private out: GainNode | null = null
  private last = 0

  /** Browsers only allow sound after a touch. */
  wake(): void {
    if (!this.on) return
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext()
        const g = this.ctx.createGain()
        g.gain.value = 0.5
        const lp = this.ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.value = 3200
        // A short echo stands in for a room.
        const d = this.ctx.createDelay(1)
        d.delayTime.value = 0.27
        const fb = this.ctx.createGain()
        fb.gain.value = 0.28
        g.connect(lp)
        lp.connect(this.ctx.destination)
        lp.connect(d)
        d.connect(fb)
        fb.connect(d)
        fb.connect(this.ctx.destination)
        this.out = g
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume()
    } catch {
      this.on = false
    }
  }

  pluck(step: number, vol = 0.1, delay = 0, len = 0.9, type: OscillatorType = 'triangle'): void {
    if (!this.on || !this.ctx || !this.out || this.ctx.state !== 'running') return
    const t = this.ctx.currentTime + delay
    const o = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    o.type = type
    o.frequency.value = pitch(step)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(vol, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + len)
    o.connect(g)
    g.connect(this.out)
    o.start(t)
    o.stop(t + len + 0.05)
  }

  /** A tile finished a run. Kept sparse, so a full map is music and not noise. */
  tile(i: number, rank: number): void {
    const now = performance.now()
    if (now - this.last < 140) return
    this.last = now
    this.pluck((i * 3) % 12, 0.035 + rank * 0.003, 0, 1.6, 'sine')
  }
  tap(): void {
    this.pluck(10, 0.035, 0, 0.12)
  }
  clear(): void {
    this.pluck(5, 0.03, 0, 0.12)
  }
  hint(): void {
    this.pluck(9, 0.09)
    this.pluck(14, 0.09, 0.09)
  }
  slip(): void {
    this.pluck(-4, 0.16, 0, 0.5, 'square')
  }
  buy(): void {
    this.pluck(7, 0.07, 0, 0.3)
    this.pluck(9, 0.07, 0.05, 0.3)
  }
  win(): void {
    ;[5, 7, 9, 10, 14].forEach((s, i) => this.pluck(s, 0.12, i * 0.09, 1.4))
  }
  knot(): void {
    ;[0, 3, 5, 7, 8, 10, 12, 14, 15, 17].forEach((s, i) => this.pluck(s, 0.12, i * 0.14, 2.6))
  }
}
export const sound = new Box()
