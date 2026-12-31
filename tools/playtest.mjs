// dte:B11 mobileFirst, dte:B4 oneAnswer
// A robot plays the built game with real taps and drags on a phone-sized screen, and has to win every
// puzzle type. Needs Playwright on the machine; the game itself does not. Usage, after npm run build:
//   npm run playtest -- [types] [level]     every type, or the ones named
//   npm run playtest -- manners             things a careless thumb does, each once a real bug
import { createRequire } from 'node:module'
import { preview } from 'vite'

const find = () => {
  for (const base of [import.meta.url, '/opt/node22/lib/node_modules/', '/usr/lib/node_modules/']) {
    try {
      return createRequire(base)('playwright')
    } catch {}
  }
  console.error('Playwright is not installed here, so the playtest cannot run.')
  process.exit(2)
}
const { chromium } = find()
const [which = 'all', level = '2'] = process.argv.slice(2)
const server = await preview({ preview: { port: 4300 + (process.pid % 500), open: false }, logLevel: 'error' })
const home = server.resolvedUrls.local[0]
const browser = await chromium.launch()
let failed = 0
try {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const page = await phone.newPage()
  page.on('pageerror', (e) => (failed++, console.log('page error:', String(e))))
  await page.goto(`${home}#debug`)
  await page.waitForFunction(() => window.game)
  await page.click('.main')
  if (which === 'manners') await manners(page)
  else await types(page)
} finally {
  await browser.close()
  await server.close()
}
process.exit(failed ? 1 : 0)

/** Start a puzzle on the first tile and wait for its board. */
async function start(page, type, level, tile = 1) {
  await page.evaluate(([t, d, i]) => {
    const { s } = window.game
    delete s.work[i]
    s.tiles[i].type = t
    s.tiles[i].rank = 0
    for (const k of [`type:${t}`, 'knot', 'torus']) if (!s.told.includes(k)) s.told.push(k)
    window.game.start(i, d)
  }, [type, level, tile])
  await page.waitForFunction(() => window.game.debug.play.view, null, { timeout: 20_000 })
  await page.waitForTimeout(80)
}

/** Fill in the answer, all but the last slot that needs a tap. Returns where to tap, in pixels. */
function almost(page) {
  return page.evaluate(() => {
  const v = window.game.debug.play.view
  const { p } = v
  const left = p.a.flatMap((a, i) => (v.locked(i) || v.def.same(p, i, 0) ? [] : [i]))
  const last = left.pop()
  v.edit(() => left.forEach((i) => (v.work.v[i] = p.a[i])))
  let turns = 0
  while (!v.def.same(p, last, turns)) turns++
  const [x, y] = v.def.where(p, last)
  const b = v.canvas.getBoundingClientRect()
  return { x: b.left + v.ox + x * v.s, y: b.top + v.oy + y * v.s, turns }
})
}

async function manners(page) {
  const say = (name, ok) => {
    if (!ok) failed++
    console.log(`${ok ? 'fine' : 'BAD '} ${name}`)
  }
  await start(page, 'pipes', 1)
  let t = await almost(page)
  for (let i = 0; i < t.turns + 3; i++) await page.mouse.click(t.x, t.y)
  say('extra taps right after solving keep the win', await page.waitForSelector('.card.on .sum', { timeout: 3000 }).then(() => true, () => false))
  await page.click('.card .plain')

  await start(page, 'pipes', 1)
  t = await almost(page)
  for (let i = 0; i < t.turns; i++) await page.mouse.click(t.x, t.y)
  const pot = await page.evaluate(() => window.game.s.hints)
  await page.reload()
  await page.waitForFunction(() => window.game)
  say('closing the page the moment it is solved keeps the pay', pot > 0 && (await page.evaluate((p) => window.game.s.hints >= p && !window.game.s.work[1], pot)))

  await page.evaluate(() => { const g = window.game; g.hideCard(); g.ahead = null; delete g.s.work[0]; g.s.tiles[0].type = 'mosaic'; g.s.told.push('type:mosaic'); g.start(0, 0); g.leave(); g.start(0, 0) })
  await page.waitForFunction(() => window.game.debug.play.view, null, { timeout: 30_000 })
  await page.evaluate(() => { const g = window.game; g.s.hints = 1e9; for (let i = 0; i < 5; i++) g.debug.play.buy(-1) })
  await page.waitForTimeout(3000)
  say('leaving and coming back while it prints makes one board', (await page.evaluate(() => window.game.s.work[0].h.length)) === 5)
  await page.evaluate(() => window.game.leave())

  await start(page, 'sudoku', 3)
  const row = async () => {
    const at = await page.evaluate(() => { const v = window.game.debug.play.view, b = v.canvas.getBoundingClientRect(); v.sel = -1; return [b.left + v.ox + 4.5 * v.s, b.top + v.oy + 8.8 * v.s] })
    await page.mouse.click(...at)
    return page.evaluate(() => window.game.debug.play.view.sel)
  }
  const before = await row()
  await page.evaluate(() => window.game.debug.play.say('A message long enough that it has to wrap onto a second line on a phone screen, no question.'))
  await page.waitForTimeout(120)
  say('taps land on the right cell while a long message shows', before === 76 && (await row()) === 76)

  await page.keyboard.press('Escape')
  await start(page, 'stars', 4)
  const box = await page.evaluate(() => { const v = window.game.debug.play.view, b = v.canvas.getBoundingClientRect(); return [b.left + v.ox, b.top + v.oy, v.s] })
  await page.mouse.move(box[0] + box[2] * 0.5, box[1] + box[2] * 0.5)
  await page.mouse.down()
  await page.mouse.move(box[0] + box[2] * 7.5, box[1] + box[2] * 0.5, { steps: 2 })
  await page.mouse.up()
  say('a fast swipe paints dots in every cell it crosses', (await page.evaluate(() => window.game.debug.play.view.v.slice(0, 8).join(''))).match(/^[02]*2[02]*$/) !== null && (await page.evaluate(() => { const v = window.game.debug.play.view; return v.v.slice(0, 8).every((x, i) => x === 2 || v.locked(i)) })))

  await page.evaluate(() => { const g = window.game; g.leave(); g.s.tiles[1].rank = 4; g.pick(1) })
  await page.waitForTimeout(400)
  await page.evaluate(() => window.game.start(1, 2))
  say('switching level asks before throwing a board away', await page.isVisible('text=is half done'))
  await page.click('.card .main')

  let hits = 0
  for (let i = 0; i < 8; i++) {
    await page.evaluate(() => { const g = window.game; g.s.hints = 1e9; g.debug.before = g.s.tiles[1].coils })
    const b = await page.locator('.buy').first().boundingBox()
    await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.68)
    await page.mouse.down()
    await page.waitForTimeout(120)
    await page.mouse.up()
  }
  hits = await page.evaluate(() => window.game.s.tiles[1].coils)
  say(`slow clicks on a price that keeps changing all count (${hits} of 8)`, hits === 8)

  await page.evaluate(() => window.game.pick(null))
  await start(page, 'tents', 2)
  const free = await page.evaluate(() => { const v = window.game.debug.play.view; return v.p.a.findIndex((_, i) => !v.locked(i)) })
  for (let i = 0; i <= free; i++) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  say('arrow keys and Enter play a board', await page.evaluate(() => { const v = window.game.debug.play.view; return v.v[v.cursor] === 1 }))
  await page.keyboard.press('Escape')

  const other = await page.context().newPage()
  await other.goto(page.url())
  await other.waitForFunction(() => window.game)
  await page.waitForTimeout(300)
  say('a second tab puts the first one to sleep', await page.isVisible('text=Open in another tab'))
  await other.close()
}

async function types(page) {
  const all = await page.evaluate(() => Object.keys(window.game.debug.defs))
  for (const type of which === 'all' ? all : which.split(',')) {
    await start(page, type, +level)
    // Plain moves: taps [x, y], drags [x, y, x2, y2] in board units, or digits typed into a cell.
    const moves = await page.evaluate((t) => {
      const v = window.game.debug.play.view
      if (v.dense) v.fitAll()
      const { p } = v
      const def = v.def
      const at = (s) => def.where(p, s)
      const out = []
      const box = (k) => { let n = k - 1; const x = n % p.w; n = (n - x) / p.w; const y = n % p.h; n = (n - y) / p.h; const w = n % p.w; return [x, y, w + 1, (n - w) / p.w + 1] }
      p.a.forEach((a, s) => {
        if (v.locked(s)) return
        if (def.digits) return out.push({ tap: at(s), type: a })
        if (t === 'pipes') for (let k = 0; !def.same(p, s, k); k++) out.push({ tap: at(s) })
        else if (t === 'shikaku') { const [x, y, w, h] = box(a); out.push(w * h === 1 ? { tap: [x + 0.5, y + 0.5] } : { drag: [x + 0.4, y + 0.4, x + w - 0.4, y + h - 0.4] }) }
        else if (t === 'bridges') { const [i, j] = p.c.link[s].map((k) => p.c.isle[k]); for (let k = 0; k < a; k++) out.push(k ? { tap: at(s) } : { drag: [i[0] + 0.5, i[1] + 0.5, i[0] + 0.5 + Math.sign(j[0] - i[0]), i[1] + 0.5 + Math.sign(j[1] - i[1])] }) }
        else if (t === 'binairo') for (let k = 0; k < a; k++) out.push({ tap: at(s) })
        else if (a !== 1) return
        else if (t === 'masyu' || t === 'numberlink') { const [x, y] = at(s); const flat = x % 1 === 0; out.push({ drag: flat ? [x - 0.5, y, x + 0.5, y] : [x, y - 0.5, x, y + 0.5] }) }
        else out.push({ tap: at(s), once: t.endsWith('mines') ? s : -1 })
      })
      return out
    }, type)
    const to = (x, y) => page.evaluate(([x, y]) => { const v = window.game.debug.play.view, b = v.canvas.getBoundingClientRect(); return [b.left + v.ox + x * v.s, b.top + v.oy + y * v.s] }, [x, y])
    for (const m of moves) {
      if (await page.evaluate(() => window.game.debug.play.over)) break
      if (m.once >= 0 && (await page.evaluate((s) => window.game.debug.play.view.v[s] === 1, m.once))) continue
      if (m.tap) {
        const [x, y] = await to(...m.tap)
        await page.mouse.click(x, y)
        if (m.type) await page.click(`.pad button:nth-child(${m.type})`)
      } else {
        const [a, b] = await to(m.drag[0], m.drag[1])
        const [c, d] = await to(m.drag[2], m.drag[3])
        await page.mouse.move(a, b)
        await page.mouse.down()
        await page.mouse.move((a + c) / 2, (b + d) / 2, { steps: 3 })
        await page.mouse.move(c, d, { steps: 3 })
        await page.mouse.up()
      }
    }
    const won = await page.waitForSelector('.card.on .sum', { timeout: 3000 }).then(() => true, () => false)
    if (!won) failed++
    console.log(`${won ? 'won ' : 'LOST'} ${type.padEnd(12)} ${moves.length} moves`)
    if (won) await page.click('.card .plain')
    else await page.click('.play [aria-label="Back to the map"]')
  }
}
