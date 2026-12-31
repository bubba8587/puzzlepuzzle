// dte:B11 mobileFirst, dte:B3 hintIsAnswer, dte:A3 grindTheImpossible
import { Rng } from '../engine/rng'
import { DEFS } from '../puzzles'
import type { Palette, Puzzle, TypeId } from '../puzzles/types'
import { pen } from '../theme/pen'
import { hintCost, pay } from '../world/economy'
import { hint, slip, solved, win, type Win } from '../world/play'
import type { State, Work } from '../world/state'
import { isCentre } from '../world/torus'
import { BoardView } from './board'
import { fmt, h, icon } from './dom'
import { sound } from './sound'

export const LEVELS = ['', 'Warm-up', 'Easy', 'Fair', 'Tricky', 'Hard', 'Nasty', 'Brutal', 'Unkind']

export interface PlayEvents {
  leave(): void
  /** The solve is in the books; the card can wait for the animation. */
  banked(): void
  won(w: Win): void
  changed(): void
  help(t: TypeId, example: Puzzle | null): void
}

/** The puzzle screen: board in the middle, everything you press at the bottom. */
export class PlayScreen {
  readonly root = h('section', { class: 'play', 'aria-label': 'Puzzle' })
  tile = -1
  private view: BoardView | null = null
  private bits: Record<string, HTMLElement> = {}
  private rng = new Rng(Date.now() >>> 0)
  private over = false
  private note = 0
  private sizes = new ResizeObserver(() => this.view?.resize())

  constructor(
    private state: () => State,
    private pal: () => Palette,
    private spot: (tile: number) => string,
    private on: PlayEvents,
  ) {
    window.addEventListener('keydown', (e) => this.key(e))
  }
  get open(): boolean {
    return this.tile >= 0
  }
  get work(): Work | null {
    return this.tile >= 0 ? (this.state().work[this.tile] ?? null) : null
  }

  /** Shown while the puzzle is being made. */
  wait(tile: number, type: TypeId, knot: boolean): void {
    this.tile = tile
    this.view = null
    this.root.style.setProperty('--spot', this.spot(tile))
    this.root.replaceChildren(
      this.head(DEFS[type].name, knot ? 'Knot' : 'One moment'),
      h('div', { class: 'printing' }, h('div', { class: 'press' }), h('p', null, knot ? 'Printing something awful' : 'Printing')),
    )
    this.root.classList.add('on')
  }
  private head(title: string, sub: string): HTMLElement {
    this.bits.sub = h('span', { class: 'sub' }, sub)
    this.bits.pot = h('span', { class: 'pot' }, icon('hint', 17), h('b', null, fmt(this.state().hints)))
    return h(
      'header', null,
      h('button', { class: 'icon', 'aria-label': 'Back to the map', onclick: () => this.on.leave() }, icon('back')),
      h('div', { class: 'title' }, h('h1', null, title), this.bits.sub),
      this.bits.pot,
      h('button', { class: 'icon', 'aria-label': 'How to play', onclick: () => this.work && this.on.help(this.work.p.t, null) }, icon('help')),
    )
  }

  show(tile: number): void {
    this.tile = tile
    this.over = false
    const w = this.work!
    const def = DEFS[w.p.t]
    const knot = isCentre(tile)
    const view = new BoardView(w, this.pal, () => this.spot(tile), {
      changed: () => this.changed(),
      selected: () => this.pad(),
      slipped: (slot) => this.slipped(slot),
      aimed: (slot) => this.buy(slot),
    })
    this.view = view
    this.root.style.setProperty('--spot', this.spot(tile))
    this.root.classList.toggle('knot', knot)
    const tools: HTMLElement[] = []
    const b = this.bits
    b.undo = h('button', { class: 'icon', 'aria-label': 'Undo', onclick: () => view.undo() }, icon('undo'))
    b.redo = h('button', { class: 'icon', 'aria-label': 'Redo', onclick: () => view.undo(false) }, icon('redo'))
    tools.push(b.undo, b.redo)
    if (def.digits) {
      b.notes = h('button', { class: 'chip', 'aria-pressed': 'false', onclick: () => this.toggle('notes') }, icon('note', 19), 'Notes')
      tools.push(b.notes)
    }
    if (def.input.tools) {
      const names = def.input.tools
      b.tools = h('div', { class: 'switch', role: 'group', 'aria-label': 'Tool' }, ...names.map((n, i) => h('button', { 'aria-pressed': String(i === 0), onclick: () => this.tool(i === 1) }, n)))
      tools.push(b.tools)
    }
    b.hand = h('button', { class: 'icon', 'aria-label': 'Drag moves the board', 'aria-pressed': 'false', onclick: () => this.toggle('hand') }, icon('hand', 21))
    b.fit = h('button', { class: 'icon', 'aria-label': 'See the whole board', onclick: () => view.fitAll() }, icon('fit', 21))
    b.hint = h('button', { class: 'hint', onclick: () => this.buy(-1) })
    b.aim = h('button', { class: 'hint aim', 'aria-pressed': 'false', onclick: () => this.aim() })
    b.pad = h('div', { class: 'pad' })
    b.say = h('p', { class: 'say', role: 'status' })
    const stage = h('div', { class: 'stage' }, view.canvas)
    this.root.replaceChildren(
      this.head(def.name, ''),
      stage,
      b.say,
      h('div', { class: 'tools' }, ...tools, h('span', { class: 'gap' }), b.fit, b.hand),
      b.pad,
      h('div', { class: 'hints' }, b.hint, b.aim),
    )
    this.root.classList.add('on')
    // The stage itself, since the lines under it can change height on their own.
    this.sizes.disconnect()
    this.sizes.observe(stage)
    view.resize()
    b.fit.hidden = b.hand.hidden = !view.dense
    if (def.input.drag === 'pan') b.hand.hidden = true
    this.pad()
    this.refresh()
    // A board that was finished but never counted, say because the page closed that second.
    if (solved(w)) this.finish()
  }
  hide(): void {
    this.sizes.disconnect()
    this.tile = -1
    this.view = null
    this.root.classList.remove('on')
  }
  redraw(): void {
    if (this.tile >= 0) this.root.style.setProperty('--spot', this.spot(this.tile))
    this.view?.draw()
  }

  say(text: string, ms = 3500): void {
    if (!this.bits.say) return
    this.bits.say.textContent = text
    clearTimeout(this.note)
    this.note = window.setTimeout(() => this.bits.say && (this.bits.say.textContent = ''), ms)
  }

  /** Costs, pay and buttons. Called on every change and every income tick. */
  refresh(): void {
    const s = this.state()
    const b = this.bits
    if (b.pot) b.pot.lastElementChild!.textContent = fmt(s.hints)
    const w = this.work
    if (!w || !this.view || this.over) return
    const knot = isCentre(this.tile)
    const cost = hintCost(s, this.tile)
    const dear = hintCost(s, this.tile, true)
    const price = (n: number): string => (n === 0 ? 'free' : fmt(n))
    b.sub.textContent = knot ? `Knot, ${w.p.w} by ${w.p.h}, ${w.h.length} hint${w.h.length === 1 ? '' : 's'} used` : `Level ${w.d}, pays ${fmt(pay(s, this.tile, w.d, w.slips).total)}`
    const label = `${cost}|${dear}|${s.hints >= cost}|${s.hints >= dear}|${this.view.aiming}`
    if (b.hint.dataset.k !== label) {
      b.hint.dataset.k = label
      b.hint.replaceChildren(icon('hint', 20), h('span', null, 'Hint'), h('b', null, price(cost)))
      b.aim.replaceChildren(icon('aim', 20), h('span', null, this.view.aiming ? 'Tap a spot' : 'Pick the spot'), h('b', null, price(dear)))
      b.hint.toggleAttribute('disabled', s.hints < cost)
      b.aim.toggleAttribute('disabled', s.hints < dear)
      b.aim.setAttribute('aria-pressed', String(this.view.aiming))
    }
    b.undo.toggleAttribute('disabled', !this.view.canUndo)
    b.redo.toggleAttribute('disabled', !this.view.canRedo)
  }

  private toggle(what: 'notes' | 'hand'): void {
    const v = this.view!
    v[what] = !v[what]
    this.bits[what].setAttribute('aria-pressed', String(v[what]))
    this.pad()
  }
  private tool(second: boolean): void {
    this.view!.second = second
    this.bits.tools.childNodes.forEach((n, i) => (n as HTMLElement).setAttribute('aria-pressed', String((i === 1) === second)))
    if (this.view!.hand) this.toggle('hand')
  }
  private aim(): void {
    const v = this.view!
    v.aiming = !v.aiming
    if (v.aiming) this.say('Tap the spot you want filled in.')
    this.refresh()
  }

  private pad(): void {
    const v = this.view
    const w = this.work
    if (!v || !w) return
    const max = v.def.digits?.(w.p) ?? 0
    if (!max) return void this.bits.pad.replaceChildren()
    const cols = max <= 9 ? max + 1 : max <= 12 ? 7 : 9
    const count = new Array<number>(max + 1).fill(0)
    for (const x of w.v) count[x]++
    const latin = w.p.t !== 'fillomino'
    this.bits.pad.style.setProperty('--cols', String(cols))
    this.bits.pad.classList.toggle('noting', v.notes)
    this.bits.pad.replaceChildren(
      ...Array.from({ length: max }, (_, i) => h('button', { class: latin && count[i + 1] >= w.p.w ? 'done' : undefined, onclick: () => v.type(i + 1) }, String(i + 1))),
      h('button', { 'aria-label': 'Erase', onclick: () => v.type(0) }, icon('erase', 22)),
    )
  }

  private changed(): void {
    const w = this.work
    if (!w || this.over) return
    this.pad()
    if (solved(w)) return this.finish()
    this.refresh()
    this.on.changed()
    const def = this.view!.def
    if (def.digits && w.v.every(Boolean)) this.say(this.view!.bad.size ? 'Full, but the red cells break a rule.' : 'Full, but something is off.')
  }
  private slipped(slot: number): void {
    const s = this.state()
    slip(s, this.tile, slot)
    sound.slip()
    navigator.vibrate?.(60)
    this.view!.judge()
    this.view!.spark(slot)
    this.say(isCentre(this.tile) ? 'That was a mine. It cost you the price of a hint.' : 'That was a mine. It is flagged now, and this one pays a bit less.')
  }
  private buy(slot: number): void {
    const s = this.state()
    const v = this.view
    if (!v || this.over) return
    const wrong = slot < 0
    let got = -1
    const before = v.work.v.slice()
    v.edit(() => (got = hint(s, this.tile, this.rng, slot)))
    v.aiming = false
    if (got < 0) {
      if (s.hints < hintCost(s, this.tile, slot >= 0)) this.say('Not enough hints. Go solve something easier.')
      return this.refresh()
    }
    sound.hint()
    if (v.sel === got) v.sel = -1
    v.spark(got)
    if (wrong && before[got] !== 0 && !v.def.same) this.say('That one was wrong. Fixed.')
    this.refresh()
  }

  private finish(): void {
    this.over = true
    const v = this.view!
    const tile = this.tile
    const w = win(this.state(), tile)
    if (!w) return void (this.over = false)
    v.frozen = true
    this.on.banked()
    v.celebrate()
    navigator.vibrate?.([15, 40, 15])
    this.root.classList.add('over')
    setTimeout(() => {
      this.root.classList.remove('over')
      this.on.won(w)
    }, 900)
    if (isCentre(tile)) sound.knot()
    else sound.win()
  }

  private key(e: KeyboardEvent): void {
    const v = this.view
    if (!v || this.over || document.querySelector('.card.on') || e.ctrlKey || e.metaKey || e.altKey) {
      if (v && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') e.preventDefault(), v.undo(!e.shiftKey)
      return
    }
    const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (move[e.key]) e.preventDefault(), v.step(...move[e.key])
    else if (/^[0-9]$/.test(e.key)) v.type(+e.key)
    else if (/^[a-g]$/i.test(e.key) && (v.def.digits?.(v.p) ?? 0) > 9) v.type(10 + e.key.toLowerCase().charCodeAt(0) - 97)
    else if (e.key === 'Backspace' || e.key === 'Delete') v.type(0)
    else if (e.key === ' ' && v.def.digits) e.preventDefault(), this.toggle('notes')
    else if (e.key === ' ' && v.def.input.tools) e.preventDefault(), this.tool(!v.second)
    else if (!v.def.digits && (e.key === 'Enter' || e.key.toLowerCase() === 'x') && !(e.target as HTMLElement).closest('button')) e.preventDefault(), v.press(e.key !== 'Enter')
    else if (e.key === 'Escape') this.on.leave()
  }
}

/** A solved little board, for the rules card. */
export function example(p: Puzzle, pal: Palette, spot: string, done: boolean, width: number): HTMLCanvasElement {
  const def = DEFS[p.t]
  const [x0, y0, x1, y1] = def.bounds(p)
  const s = Math.min(width / (x1 - x0 + 0.2), 190 / (y1 - y0 + 0.2))
  const c = document.createElement('canvas')
  const d = Math.min(window.devicePixelRatio || 1, 2.5)
  const [w, hgt] = [(x1 - x0 + 0.2) * s, (y1 - y0 + 0.2) * s]
  c.width = Math.round(w * d)
  c.height = Math.round(hgt * d)
  c.style.width = `${w}px`
  c.style.height = `${hgt}px`
  const g = c.getContext('2d')!
  g.scale(d, d)
  g.translate((0.1 - x0) * s, (0.1 - y0) * s)
  const given = new Set(p.g)
  const v = p.a.map((x, i) => (done || given.has(i) ? x : 0))
  def.draw(pen(g, s, pal, spot), p, { v, lock: p.a.map((_, i) => (given.has(i) ? 1 : 0)), notes: [], sel: -1, bad: new Set() })
  return c
}
