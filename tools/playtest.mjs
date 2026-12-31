// dte:B11 mobileFirst, dte:B4 oneAnswer
// A robot plays the built game with real taps and drags on a phone-sized screen, and has to win every
// puzzle type. Needs Playwright on the machine; the game itself does not. Usage, after npm run build:
//   npm run playtest -- [types] [level]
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
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  page.on('pageerror', (e) => (failed++, console.log('page error:', String(e))))
  await page.goto(`${home}#debug`)
  await page.waitForFunction(() => window.game)
  await page.click('.main')
  const all = await page.evaluate(() => Object.keys(window.game.debug.defs))
  for (const type of which === 'all' ? all : which.split(',')) {
    await page.evaluate(([t, d]) => {
      const { s } = window.game
      delete s.work[1]
      s.tiles[1].type = t
      s.tiles[1].rank = 0
      if (!s.told.includes(`type:${t}`)) s.told.push(`type:${t}`)
      window.game.start(1, d)
    }, [type, +level])
    await page.waitForFunction(() => window.game.debug.play.view, null, { timeout: 20_000 })
    await page.waitForTimeout(80)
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
} finally {
  await browser.close()
  await server.close()
}
process.exit(failed ? 1 : 0)
