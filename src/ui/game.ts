// dte:B11 mobileFirst, dte:B2 knotsAreGates, dte:B5 tilesPlayThemselves, dte:C1 windOrUnpick, dte:C4 regionPerks
import { DEFS, TYPES, typesIn } from '../puzzles'
import type { FamilyId, Palette, Puzzle, TypeId } from '../puzzles/types'
import { DARK, inkOf, LIGHT, paint } from '../theme/palette'
import { trefoil } from '../theme/pen'
import { affordable, boost, closedLines, coilPower, coilsFor, hasPerk, homeOf, lapBoost, mixOf, pay, PERKS, rate, tileRate, TUNE } from '../world/economy'
import { begin, canLap, lap, openRegion, tick, touched, wind, type Win } from '../world/play'
import { exportSave, importSave, KEY, load, store } from '../world/save'
import { isLit, isOpen, MAX_RANK, newLap, paramsFor, undone, type State } from '../world/state'
import { centreTile, isCentre, LINES, linesThrough, regionOf } from '../world/torus'
import { clock, fmt, h, icon, span } from './dom'
import { doodle, order } from './gen'
import { FAMILY, WorldMap } from './map'
import { example, LEVELS, PlayScreen } from './play'
import { sound } from './sound'

const seedNow = (): number => (Math.random() * 4294967296) >>> 0

export class Game {
  s: State
  private pal: Palette = LIGHT
  private map: WorldMap
  private play: PlayScreen
  private hud = {
    pot: h('b', { class: 'count' }),
    rate: h('span', { class: 'rate' }),
    mix: h('span', { class: 'mix' }),
  }
  private sheet = h('section', { class: 'sheet', 'aria-label': 'Tile' })
  private card = h('div', { class: 'card', role: 'dialog', 'aria-modal': 'true' })
  private toast = h('p', { class: 'toast', role: 'status' })
  private curl = h('button', { class: 'round', 'aria-label': 'See the whole world', onclick: () => this.flip() }, icon('torus', 28))
  private lapBtn = h('button', { class: 'lap', onclick: () => this.askLap() }, 'Take a lap')
  private level = 1
  private choosing = false
  private live: (() => void)[] = []
  private shut: (() => void) | null = null
  private dark = matchMedia('(prefers-color-scheme: dark)')

  constructor(root: HTMLElement) {
    const saved = load()
    this.s = saved ?? newLap(seedNow(), 1, Date.now())
    this.map = new WorldMap(() => this.s, () => this.pal, { pick: (t) => this.pick(t) })
    this.play = new PlayScreen(() => this.s, () => this.pal, (t) => this.spot(t), {
      leave: () => this.leave(),
      banked: () => this.save(),
      won: (w) => this.won(w),
      changed: () => this.save(),
      help: (t) => void this.help(t),
    })
    root.append(
      this.map.canvas,
      this.top = h('header', { class: 'hud' },
        h('button', { class: 'pot', 'aria-label': 'Hints', onclick: () => this.menu() }, icon('hint', 30), h('span', null, this.hud.pot, this.hud.rate)),
        this.hud.mix,
        h('button', { class: 'icon', 'aria-label': 'Menu', onclick: () => this.menu() }, icon('menu')),
      ),
      this.dock = h('div', { class: 'dock' }, this.lapBtn, this.curl),
      this.aside, this.sheet, this.play.root, this.card, this.toast,
    )
    this.card.addEventListener('click', (e) => e.target === this.card && this.shut?.())
    window.addEventListener('keydown', (e) => e.key === 'Escape' && (this.shut ? this.shut() : !this.play.open && this.pick(null)))
    this.dark.addEventListener('change', () => this.theme())
    this.theme()
    sound.on = this.s.options.sound
    new ResizeObserver(() => this.map.resize()).observe(this.map.canvas)
    this.map.resize()
    document.fonts?.ready.then(() => (this.map.reset(), this.play.redraw()))
    if (document.fonts) void document.fonts.load("700 20px 'Atkinson'").then(() => this.map.reset())

    const back = tick(this.s, Date.now())
    if (!saved) this.welcome()
    else if (back.away > 300 && back.gained >= 1) this.returned(back.away, back.gained)
    else if (this.s.keys > 0) this.next()
    setInterval(() => this.beat(), 250)
    setInterval(() => this.save(), 10_000)
    document.addEventListener('visibilitychange', () => (document.hidden ? this.save() : this.beat()))
    window.addEventListener('pagehide', () => this.save())
    window.addEventListener('storage', (e) => e.key === KEY && e.newValue && !this.asleep && this.sleep())
    this.save()
    setTimeout(() => this.prepare(), 2500)
    this.update()
  }

  private spot(tile: number): string {
    return inkOf(this.pal, this.s.regions[regionOf(tile)].family)
  }
  private save(): void {
    if (!this.asleep) store(this.s)
  }
  private sleep(): void {
    this.asleep = true
    const wake = (): void => {
      this.asleep = false
      this.play.hide()
      this.map.hide(false)
      const s = load()
      if (s) tick(s, Date.now())
      this.swap(s ?? this.s)
    }
    this.show([h('h2', null, 'Open in another tab'), h('p', { class: 'big' }, 'Your game is being played there. This tab has stopped so the two do not fight over your save.'), this.button('Play here instead', wake)], null)
  }
  /** Whatever is underneath must not take focus or keys. */
  private cover(): void {
    const card = this.card.classList.contains('on')
    for (const el of [this.top, this.dock, this.sheet]) el.inert = card || this.play.open
    this.play.root.inert = card
  }
  /** Something is waiting to be opened. */
  private next(): void {
    if (this.s.told.includes('torus')) this.choose()
    else this.reveal()
  }
  /** Make the Knot of the newest open region in the background. */
  private prepare(): void {
    const s = this.s
    const tile = s.regions.flatMap((r, i) => (r.open && !r.done && !s.work[centreTile(i)] ? [centreTile(i)] : [])).pop()
    if (tile === undefined) return
    const key = this.knotKey(tile)
    if (this.ahead?.key === key) return
    const made = doodle(s.tiles[tile].type, paramsFor(s, tile, 0), seedNow())
    made.catch(() => (this.ahead = null))
    this.ahead = { key, made }
  }
  private knotKey(tile: number): string {
    return `${this.s.seed}:${tile}:${undone(this.s)}`
  }
  /** The map is a picture, so keyboards and screen readers get the tiles as a list. */
  private list(): void {
    const s = this.s
    const open = this.play.open || this.card.classList.contains('on')
    const tiles = s.tiles.flatMap((_, i) => (isOpen(s, i) ? [i] : []))
    const key = `${open}${s.seed}${tiles.map((i) => `${i}.${isLit(s, i) ? s.tiles[i].rank : '-'}${s.work[i] ? 'w' : ''}`)}`
    if (key === this.asideKey || (!open && this.aside.contains(document.activeElement))) return
    this.asideKey = key
    this.aside.hidden = open
    this.aside.replaceChildren(...tiles.map((i) => {
      const name = DEFS[s.tiles[i].type].name
      const about = isCentre(i) ? (isLit(s, i) ? 'Knot, undone' : `Knot, ${name}`) : `${name}, ${s.tiles[i].rank ? `level ${s.tiles[i].rank} solved` : 'not solved yet'}`
      return h('button', { onclick: () => (this.map.sel === i || this.pick(i), (this.sheet.querySelector('.main, button') as HTMLElement | null)?.focus()) }, `${FAMILY[s.regions[regionOf(i)].family]}: ${about}${s.work[i] ? ', in progress' : ''}`)
    }))
  }
  private theme(): void {
    const t = this.s.options.theme
    this.pal = t === 'dark' || (t === 'auto' && this.dark.matches) ? DARK : LIGHT
    paint(this.pal)
    this.map.reset()
    this.play.redraw()
  }
  private beat(): void {
    const g = tick(this.s, Date.now())
    if (this.play.open && this.play.work && !document.hidden) this.play.work.t += 0.25
    if (g.away > 300 && !this.play.open) this.returned(g.away, g.gained)
    this.update()
  }
  private update(): void {
    const s = this.s
    const r = rate(s)
    this.hud.pot.textContent = fmt(s.hints)
    this.hud.rate.textContent = r > 0 ? `+${fmt(r, true)} a second` : 'hints'
    const mix = mixOf(s.recent)
    this.hud.mix.textContent = mix > 1 ? `Variety ×${mix.toFixed(1)}` : ''
    this.curl.hidden = !s.told.includes('torus')
    this.lapBtn.hidden = !canLap(s) || this.play.open
    for (const f of this.live) f()
    this.list()
    this.cover()
    if (this.play.open) this.play.refresh()
  }
  private say(text: string, ms = 4200): void {
    this.toast.textContent = text
    this.toast.classList.add('on')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('on'), ms)
  }
  private toastTimer = 0
  /** Another tab is playing this save; this one must not write over it. */
  private asleep = false
  /** The puzzle being made for the player. */
  private pending: { tile: number; d: number; s: State; made: Promise<Puzzle> } | null = null
  /** The next Knot, made ahead of time because big ones take a while. */
  private ahead: { key: string; made: Promise<Puzzle> } | null = null
  private aside = h('nav', { class: 'aside', 'aria-label': 'Tiles' })
  private asideKey = ''
  private top: HTMLElement
  private dock: HTMLElement
  private once(key: string, f: () => void): void {
    if (this.s.told.includes(key)) return
    this.s.told.push(key)
    f()
  }

  /* Cards over everything. */

  private show(kids: (Node | null)[], close: (() => void) | null, tone = 'var(--ink)'): void {
    this.card.replaceChildren(h('div', { class: 'body', style: `--spot:${tone}` }, ...kids))
    this.card.classList.add('on')
    this.cover()
    this.shut = close && (() => (this.hideCard(), close()))
    if (matchMedia('(pointer: fine)').matches) (this.card.querySelector('.main') as HTMLElement | null)?.focus({ preventScroll: true })
  }
  private hideCard(): void {
    this.card.classList.remove('on')
    this.shut = null
    this.cover()
  }
  private button(text: string, f: () => void, kind = 'main'): HTMLButtonElement {
    return h('button', { class: kind, onclick: f }, text)
  }

  private welcome(): void {
    this.show([
      h('h2', { class: 'logo' }, 'puzzle', h('span', null, 'puzzle')),
      h('p', { class: 'big' }, 'Solve a puzzle and its tile goes on solving by itself, earning hints.'),
      h('p', { class: 'big' }, 'You will need them. The black one in the middle is not meant to be fair.'),
      this.button('Start', () => (this.hideCard(), sound.wake())),
    ], () => undefined, 'var(--home)')
  }
  private returned(sec: number, got: number): void {
    this.show([
      h('h2', null, `You were away ${span(sec)}`),
      h('p', { class: 'big' }, 'Your tiles kept busy and earned'),
      h('p', { class: 'sum' }, icon('hint', 34), h('b', null, fmt(got))),
      h('p', { class: 'fine' }, hasPerk(this.s, 'shade') ? 'Afterglow keeps them at full speed for up to 24 hours.' : `They work slower without you, for up to ${TUNE.awayHours} hours.`),
      this.button('Collect', () => this.shut?.()),
    ], () => (this.s.keys > 0 ? this.next() : undefined))
  }

  /* The map and its sheet. */

  private flip(): void {
    const up = !this.map.rolled
    this.map.roll(up)
    this.curl.replaceChildren(icon(up ? 'page' : 'torus', 28))
    this.curl.setAttribute('aria-label', up ? 'Back to the flat map' : 'See the whole world')
  }
  private pick(tile: number | null): void {
    if (tile === null || tile === this.map.sel) {
      if (!this.choosing) {
        const last = this.map.sel
        this.map.sel = -1
        this.paper(null)
        if (last >= 0 && !this.map.rolled) this.map.home(homeOf(last))
      }
      return
    }
    sound.tap()
    this.map.sel = tile
    if (this.choosing || (this.s.keys > 0 && !isOpen(this.s, tile))) return this.choose(regionOf(tile))
    if (this.map.rolled) this.flip()
    const t = this.s.tiles[tile]
    this.level = this.s.work[tile]?.d || Math.min(MAX_RANK, t.rank + 1)
    this.paper(this.tileSheet(tile))
    this.map.home(homeOf(tile))
  }
  /** Swap what the bottom sheet shows; null puts it away. */
  private paper(kids: Node[] | null): void {
    if (!kids) {
      this.live = []
      this.sheet.classList.remove('on')
      this.map.setCover(0)
      return
    }
    this.sheet.replaceChildren(...kids)
    this.sheet.classList.add('on')
    this.map.setCover(innerWidth > 820 ? 0 : this.sheet.offsetHeight - 20)
  }
  private redo(): void {
    if (this.map.sel >= 0 && !this.choosing) this.paper(this.tileSheet(this.map.sel))
  }

  private tileSheet(tile: number): Node[] {
    const s = this.s
    this.live = []
    const region = s.regions[regionOf(tile)]
    const type = s.tiles[tile].type
    this.sheet.style.setProperty('--spot', this.spot(tile))
    const top = (title: string, sub: Node | string): HTMLElement =>
      h('header', null, h('div', null, h('h2', null, title), h('p', { class: 'sub' }, sub)), h('button', { class: 'icon', 'aria-label': 'Close', onclick: () => this.pick(null) }, icon('close')))
    if (!region.open) {
      if (!s.told.includes('torus')) return [top('Nothing printed here yet', 'Undo the Knot in the middle to change that.')]
      return [top(`${FAMILY[region.family]}, closed`, 'Undo another Knot to open a region.'), this.perk(region.family), this.loops(tile)]
    }
    if (isCentre(tile)) {
      const w = s.work[tile]
      if (region.done) return [top('Undone', `This Knot was ${DEFS[type].name}. Everything earns ×${TUNE.knot} because of it.`), this.perk(region.family, true), this.loops(tile)]
      const p = paramsFor(s, tile, 0)
      return [
        top('The Knot', `${DEFS[type].name}, ${p.w} by ${p.h}. Not meant to be fair.`),
        this.perk(region.family),
        ...(s.told.includes('torus') ? [this.loops(tile)] : []),
        h('div', { class: 'row' }, this.button(w ? 'Keep at it' : 'Open the Knot', () => this.start(tile, 0))),
      ]
    }
    const t = s.tiles[tile]
    const w = s.work[tile]
    const earns = h('span', null)
    const live = (f: () => void): void => {
      f()
      this.live.push(f)
    }
    live(() => (earns.textContent = t.rank ? `Earns ${fmt(tileRate(s, tile), true)} a second` : 'Solve it once and it starts earning'))
    const go = this.button('', () => this.start(tile, this.level))
    const picks = h('div', { class: 'levels', role: 'group', 'aria-label': 'Level' })
    const levels = (): void => {
      picks.replaceChildren(
        ...Array.from({ length: MAX_RANK }, (_, i) => {
          const d = i + 1
          return h('button', { class: d <= t.rank ? 'met' : undefined, disabled: d > t.rank + 1, 'aria-pressed': String(d === this.level), 'aria-label': `Level ${d}, ${LEVELS[d]}`, onclick: () => ((this.level = d), sound.tap(), levels(), this.update()) }, String(d))
        }),
      )
    }
    levels()
    live(() => {
      const keep = w && w.d === this.level
      go.replaceChildren(h('span', null, keep ? `Continue level ${w.d}` : `Level ${this.level}, ${LEVELS[this.level].toLowerCase()}`), h('b', null, icon('hint', 18), `${fmt(pay(s, tile, this.level, keep ? w.slips : 0).total)}`))
    })
    const kids: Node[] = [top(DEFS[type].name, earns), picks, h('div', { class: 'row' }, go)]
    if (t.rank) {
      const one = h('button', { class: 'buy', onclick: () => this.wind(tile, 1) })
      const many = h('button', { class: 'buy', onclick: () => this.wind(tile, affordable(s, tile)) })
      const info = h('p', null)
      live(() => {
        info.replaceChildren(h('b', null, 'Winding'), ` ${t.coils ? `${t.coils} turn${t.coils === 1 ? '' : 's'}, ×${coilPower(t.coils).toFixed(coilPower(t.coils) < 10 ? 2 : 0)}` : 'spend hints, earn faster'}`)
        const c = coilsFor(s, tile, 1)
        one.replaceChildren('+1', h('b', null, icon('hint', 15), fmt(c)))
        one.toggleAttribute('disabled', s.hints < c)
        const n = affordable(s, tile)
        many.hidden = n < 2
        many.replaceChildren(`+${n}`, h('b', null, icon('hint', 15), fmt(coilsFor(s, tile, Math.max(1, n)))))
      })
      kids.push(h('div', { class: 'row wind' }, info, one, many))
    }
    if (s.told.includes('torus')) kids.push(this.loops(tile))
    return kids
  }
  private perk(f: FamilyId | 'home', on = false): HTMLElement {
    if (f === 'home') return h('p', { class: 'perk' }, on ? 'It let you off the page.' : 'Nobody expects you to do it alone. Spend hints inside to fill in pieces of the answer.')
    return h('p', { class: 'perk' }, h('b', null, PERKS[f].name), ` ${PERKS[f].text}`, on ? h('i', null, ' On') : null)
  }
  /** How full the three lines through this tile are. */
  private loops(tile: number): HTMLElement {
    const bars = linesThrough(tile).map((k) => {
      const n = LINES[k].filter((t) => isLit(this.s, t)).length
      return h('span', { class: n === 7 ? 'loop shut' : 'loop', 'aria-label': `${n} of 7` }, ...Array.from({ length: 7 }, (_, i) => h('i', { class: i < n ? 'on' : undefined })))
    })
    return h('div', { class: 'loops' }, h('p', null, h('b', null, 'Loops'), ` light all seven for ×${TUNE.loop}`), ...bars)
  }
  private wind(tile: number, n: number): void {
    if (!wind(this.s, tile, n)) return
    sound.buy()
    this.map.burst(tile)
    this.update()
    this.save()
  }

  /* Playing. */

  private start(tile: number, d: number, sure = false): void {
    sound.wake()
    const s = this.s
    const knot = isCentre(tile)
    const type = s.tiles[tile].type
    const have = s.work[tile]
    if (have && (knot || have.d === d)) return this.enter(tile)
    if (have && !sure && touched(have))
      return this.show([
        h('h2', null, `Level ${have.d} is half done`),
        h('p', { class: 'big' }, `This tile holds one board at a time. Starting level ${d} throws the other one away.`),
        h('div', { class: 'row' }, this.button(`Start level ${d}`, () => (this.hideCard(), this.start(tile, d, true)), 'plain'), this.button('Keep it', () => this.shut?.())),
      ], () => undefined, this.spot(tile))
    this.play.wait(tile, type, knot)
    this.map.hide(true)
    const began = performance.now()
    // Coming back to a puzzle that is still being made picks up the same one.
    let job = this.pending
    if (job?.tile !== tile || job.d !== d || job.s !== s) {
      const made = knot && this.ahead?.key === this.knotKey(tile) ? this.ahead.made : order(type, paramsFor(s, tile, d), seedNow())
      job = this.pending = { tile, d, s, made }
    }
    const mine = job
    job.made.then(
      (p) => {
        // Long enough to read as a press, never long enough to annoy.
        setTimeout(() => {
          if (this.pending !== mine || this.play.tile !== tile || this.s !== s) return
          this.pending = null
          begin(s, tile, d, p)
          this.map.forget(tile)
          this.enter(tile)
          this.save()
        }, Math.max(0, 260 - (performance.now() - began)))
      },
      () => {
        if (this.pending !== mine) return
        this.pending = this.ahead = null
        this.leave()
        this.say('The press jammed. Try that one again.')
      },
    )
  }
  private enter(tile: number): void {
    // Keys belong to the board now, not to whichever button opened it.
    ;(document.activeElement as HTMLElement | null)?.blur()
    this.map.hide(true)
    this.play.show(tile)
    this.update()
    const type = this.s.work[tile].p.t
    this.once(`type:${type}`, () => void this.help(type))
    if (isCentre(tile)) this.once('knot', () => this.play.say('Do what you can, then buy hints. Your progress is kept.', 7000))
  }
  private leave(): void {
    this.play.hide()
    this.map.hide(false)
    this.map.touch()
    this.save()
    this.redo()
    this.update()
  }

  private won(w: Win): void {
    this.save()
    if (w.knot) return this.undoneKnot(w)
    const s = this.s
    const t = s.tiles[w.tile]
    const p = w.pay!
    const again = (d: number): (() => void) => () => {
      this.hideCard()
      this.level = d
      this.start(w.tile, d)
    }
    const done = (): void => {
      this.level = Math.min(MAX_RANK, t.rank + 1)
      this.leave()
      if (w.fresh || w.up) this.map.burst(w.tile)
      if (w.fresh) this.once('first', () => this.say('It solves itself now. It earns hints even while you are away.', 6000))
      if (w.loops.length) this.looped(w.loops.length)
    }
    const sum = h('b', null, '0')
    const line = (a: string, b: string): HTMLElement => h('li', null, h('span', null, a), h('b', null, b))
    const next = Math.min(MAX_RANK, t.rank + 1)
    this.show([
      h('h2', null, w.fastest ? 'Solved, your fastest yet' : 'Solved'),
      h('p', { class: 'sum' }, icon('hint', 34), sum),
      h('ul', { class: 'bill' },
        line('The puzzle', fmt(p.solve)),
        p.bonus >= 1 ? line('Your map, cheering', fmt(p.bonus)) : null,
        p.mix > 1 ? line('Variety', `×${p.mix.toFixed(1)}`) : null,
        p.windfall ? line('Windfall', '×5') : null,
        p.slips ? line(`${p.slips} slip${p.slips > 1 ? 's' : ''}`, `×${Math.max(0.2, TUNE.slip ** p.slips).toFixed(2)}`) : null,
      ),
      w.up ? h('p', { class: 'fine' }, `This tile now earns ${fmt(tileRate(s, w.tile), true)} a second.`) : null,
      h('div', { class: 'row' },
        this.button('To the map', () => this.shut?.(), 'plain'),
        this.button(next > w.up && w.up === 0 ? 'Another one' : next === t.rank ? 'Another one' : `Try level ${next}`, again(w.up ? next : this.level || next)),
      ),
    ], done, this.spot(w.tile))
    // Count the total up.
    const t0 = performance.now()
    const count = (): void => {
      const k = Math.min(1, (performance.now() - t0) / 700)
      sum.textContent = fmt(p.total * (1 - (1 - k) ** 3))
      if (k < 1 && sum.isConnected) requestAnimationFrame(count)
    }
    count()
  }
  private looped(n: number): void {
    sound.knot()
    this.say(n === 1 ? `A loop closed. It runs all the way round and boosts everything by ${Math.round((TUNE.loop - 1) * 100)}%.` : `${n} loops closed at once.`, 6000)
  }

  private undoneKnot(w: Win): void {
    const c = h('canvas', { width: 480, height: 480, class: 'knotted', 'aria-hidden': 'true' })
    const region = this.s.regions[regionOf(w.tile)]
    const first = !this.s.told.includes('torus')
    this.show([
      c,
      h('h2', null, 'Undone'),
      h('p', { class: 'big' }, `Every tile now earns ×${TUNE.knot}.`),
      region.family === 'home' ? null : this.perk(region.family, true),
      this.button(first ? 'Hold on, what is the page doing' : 'Back to the map', () => this.shut?.()),
    ], () => {
      this.map.sel = -1
      this.paper(null)
      this.leave()
      this.map.burst(w.tile)
      if (w.loops.length) this.looped(w.loops.length)
      if (first) this.reveal()
      else if (this.s.keys > 0) this.choose()
    }, this.spot(w.tile))
    const g = c.getContext('2d')!
    const t0 = performance.now()
    const go = (): void => {
      const k = Math.max(0, Math.min(1, (performance.now() - t0 - 500) / 1900))
      g.clearRect(0, 0, 480, 480)
      trefoil(g, 240, 240, 190, this.spot(w.tile), this.pal.raised, k * k * (3 - 2 * k), k * 2)
      if (k < 1 && c.isConnected) requestAnimationFrame(go)
    }
    go()
  }

  /** The first Knot is undone and the map turns out not to be flat. */
  private reveal(): void {
    this.map.wide(0)
    setTimeout(() => {
      this.flip()
      this.s.told.push('torus')
      this.save()
      setTimeout(() => {
        this.say('The page was never flat. Seven regions, and every one touches all the others.', 7000)
        this.choose()
      }, 3600)
    }, 1300)
  }

  private choose(region = -1): void {
    const s = this.s
    const shut = s.regions.flatMap((r, i) => (r.open ? [] : [i]))
    if (!s.keys || !shut.length) return
    this.choosing = true
    if (region < 0 || s.regions[region].open) region = shut.find((i) => regionOf(Math.max(0, this.map.sel)) === i) ?? shut[0]
    const r = s.regions[region]
    const f = r.family as FamilyId
    this.map.sel = centreTile(region)
    this.map.focus(centreTile(region))
    this.live = []
    this.sheet.style.setProperty('--spot', inkOf(this.pal, f))
    const at = shut.indexOf(region)
    const turn = (d: number) => () => (sound.tap(), this.choose(shut[(at + d + shut.length) % shut.length]))
    this.paper([
      h('header', null, h('div', null, h('p', { class: 'sub' }, 'Open one region'), h('h2', { class: 'spot' }, FAMILY[f])),
        shut.length > 1 ? h('div', { class: 'turn' }, h('button', { class: 'icon', 'aria-label': 'Previous region', onclick: turn(-1) }, icon('back')), h('button', { class: 'icon flip', 'aria-label': 'Next region', onclick: turn(1) }, icon('back'))) : null),
      h('p', { class: 'types' }, typesIn(f).map((t) => DEFS[t].name).join(', ')),
      h('p', { class: 'perk' }, h('b', null, PERKS[f].name), ` ${PERKS[f].text}`),
      h('p', { class: 'fine' }, `The perk turns on when its Knot is undone: ${DEFS[s.tiles[centreTile(region)].type].name}.`),
      h('div', { class: 'row' }, this.button(`Open ${FAMILY[f]}`, () => this.unlock(region))),
    ])
  }
  private unlock(region: number): void {
    if (!openRegion(this.s, region)) return
    this.choosing = false
    this.map.sel = -1
    this.paper(null)
    sound.win()
    if (this.map.rolled) this.flip()
    this.map.home(centreTile(region))
    setTimeout(() => {
      this.map.home(centreTile(region))
      if (this.s.keys > 0) this.choose()
      this.prepare()
    }, 1700)
    this.save()
    this.update()
  }

  private askLap(): void {
    const loops = closedLines(this.s).length
    this.show([
      h('h2', null, `Lap ${this.s.lap} complete`),
      h('p', { class: 'big' }, 'All seven Knots are undone. Go round again?'),
      h('ul', { class: 'bill' },
        h('li', null, h('span', null, 'New world, new puzzles, one step harder'), h('b', null, `lap ${this.s.lap + 1}`)),
        h('li', null, h('span', null, `For the lap and ${loops} closed loop${loops === 1 ? '' : 's'}`), h('b', null, `×${lapBoost(this.s).toFixed(1)}`)),
        h('li', null, h('span', null, 'Everything earns, for good'), h('b', null, `×${fmt(this.s.wound * lapBoost(this.s), true)}`)),
      ),
      h('p', { class: 'fine' }, 'Your hints, tiles and perks start over. Closing more loops first makes the boost bigger.'),
      h('div', { class: 'row' }, this.button('Not yet', () => this.shut?.(), 'plain'), this.button('Take the lap', () => {
        this.hideCard()
        this.s = lap(this.s, seedNow(), Date.now())
        this.map.sel = -1
        this.paper(null)
        this.map.reset()
        if (this.map.rolled) this.flip()
        this.map.home(0)
        sound.knot()
        this.save()
        this.update()
      })),
    ], () => undefined)
  }

  /* Rules and the menu. */

  private async help(t: TypeId): Promise<void> {
    const def = DEFS[t]
    const tile = this.play.open ? this.play.tile : this.s.tiles.findIndex((x) => x.type === t)
    const tone = inkOf(this.pal, def.family)
    const pics = h('div', { class: 'pics' })
    const back = this.shut
    this.show([
      h('h2', null, def.name),
      pics,
      h('ul', { class: 'rules' }, ...def.rules.map((r) => h('li', null, r))),
      h('p', { class: 'fine' }, def.play),
      this.button('Got it', () => this.shut?.()),
    ], () => (back && !this.play.open ? this.menu() : undefined), tone)
    void tile
    const p: Puzzle = await doodle(t, def.step(1), 11)
    const w = Math.min(150, (Math.min(innerWidth, 480) - 90) / 2)
    pics.replaceChildren(example(p, this.pal, tone, false, w), h('span', { 'aria-hidden': 'true' }, '→'), example(p, this.pal, tone, true, w))
  }

  private menu(): void {
    const s = this.s
    const o = s.options
    const row = (name: string, ...kids: Node[]): HTMLElement => h('div', { class: 'opt' }, h('span', null, name), ...kids)
    const seg = <T extends string>(now: T, all: [T, string][], f: (v: T) => void): HTMLElement =>
      h('div', { class: 'switch' }, ...all.map(([v, n]) => h('button', { 'aria-pressed': String(v === now), onclick: () => (f(v), this.save(), this.menu()) }, n)))
    const met = TYPES.filter((t) => s.stats[t]?.n)
    const total = met.reduce((a, t) => a + s.stats[t].n, 0)
    const loops = closedLines(s).length
    this.show([
      h('header', null, h('h2', { class: 'logo' }, 'puzzle', h('span', null, 'puzzle')), h('button', { class: 'icon', 'aria-label': 'Close', onclick: () => this.shut?.() }, icon('close'))),
      h('ul', { class: 'bill' },
        h('li', null, h('span', null, 'Income'), h('b', null, `${fmt(rate(s), true)} a second`)),
        h('li', null, h('span', null, `Boost from ${undone(s)} Knot${undone(s) === 1 ? '' : 's'}${loops ? `, ${loops} loop${loops === 1 ? '' : 's'}` : ''}${s.lap > 1 ? ', earlier laps' : ''}`), h('b', null, `×${fmt(boost(s), true)}`)),
        h('li', null, h('span', null, 'Puzzles solved'), h('b', null, fmt(total))),
        s.lap > 1 ? h('li', null, h('span', null, 'Lap'), h('b', null, String(s.lap))) : null,
      ),
      row('Sound', seg(o.sound ? 'on' : 'off', [['on', 'On'], ['off', 'Off']], (v) => ((o.sound = sound.on = v === 'on'), sound.wake()))),
      row('Paper', seg(o.theme, [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], (v) => ((o.theme = v), this.theme()))),
      h('h3', null, `Puzzle types, ${met.length} of ${TYPES.length} met`),
      h('div', { class: 'index' }, ...TYPES.map((t) => {
        const st = s.stats[t]
        if (!st?.n) return h('span', { class: 'unmet' }, '?')
        const fast = Object.entries(st.fast).map(([d, x]) => [+d, x] as const).sort((a, b) => b[0] - a[0])[0]
        return h('button', { style: `--spot:${inkOf(this.pal, DEFS[t].family)}`, onclick: () => void this.help(t) }, h('b', null, DEFS[t].name), h('span', null, `${st.n} solved`), h('span', null, fast ? `level ${fast[0]} in ${clock(fast[1])}` : st.best ? `best level ${st.best}` : 'as a Knot'))
      })),
      h('h3', null, 'Your save'),
      h('p', { class: 'fine' }, 'Progress lives in this browser only. Copy it to move to another device.'),
      h('div', { class: 'row' }, this.button('Copy save', () => this.copy(), 'plain'), this.button('Load save', () => this.paste(), 'plain'), this.button('Start over', () => this.wipe(), 'plain')),
    ], () => undefined)
  }
  private copy(): void {
    const code = exportSave(this.s)
    const box = h('textarea', { readonly: true, rows: 5, 'aria-label': 'Your save' }, code)
    this.show([h('h2', null, 'Your save'), box, h('div', { class: 'row' }, this.button('Done', () => this.shut?.()))], () => this.menu())
    box.select()
    navigator.clipboard?.writeText(code).then(() => this.say('Copied.'), () => undefined)
  }
  private paste(): void {
    const box = h('textarea', { rows: 5, placeholder: 'Paste a save here', 'aria-label': 'Paste a save' })
    this.show([h('h2', null, 'Load a save'), box, h('p', { class: 'fine' }, 'This replaces your current game.'), h('div', { class: 'row' }, this.button('Cancel', () => this.shut?.(), 'plain'), this.button('Load', () => {
      const got = importSave(box.value)
      if (!got) return this.say('That does not look like a save.')
      this.swap(got)
    }))], () => this.menu())
  }
  private wipe(): void {
    this.show([h('h2', null, 'Start over?'), h('p', { class: 'big' }, 'Everything goes: tiles, hints, laps, records.'), h('div', { class: 'row' }, this.button('Keep playing', () => this.shut?.()), this.button('Erase it all', () => this.swap(newLap(seedNow(), 1, Date.now())), 'plain'))], () => this.menu())
  }
  private swap(s: State): void {
    this.hideCard()
    this.s = s
    this.choosing = false
    sound.on = s.options.sound
    this.theme()
    this.map.sel = -1
    this.paper(null)
    if (this.map.rolled) this.flip()
    this.map.home(0)
    this.save()
    this.update()
    if (s.keys > 0) this.next()
    this.prepare()
  }

  /** For tests and tinkering from the console. */
  get debug() {
    return { map: this.map, play: this.play, defs: DEFS }
  }
}
