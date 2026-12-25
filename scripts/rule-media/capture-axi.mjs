// Add carousel scenes through the isolated AXI browser session. This runner
// keeps captures on real demo controls and never writes live room state.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, statSync, rmSync, renameSync } from 'node:fs'
import path from 'node:path'
import { sourceFiles, sourceHash, mediaHash } from './sourceHash.mjs'
import { SCENES, ORIGINAL_TYPES } from './scenes.mjs'

const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(',')
const manifestPath = process.env.MANIFEST_PATH || 'src/lib/ruleMedia.json'
const manifest = JSON.parse(readFileSync('src/lib/ruleMedia.json', 'utf8'))
const env = { ...process.env, CHROME_DEVTOOLS_AXI_SESSION: process.env.CHROME_DEVTOOLS_AXI_SESSION || 'htp-rollout' }
const axi = (...args) => execFileSync('chrome-devtools-axi', args, { env, encoding: 'utf8', timeout: 60000, maxBuffer: 4e6 })
const evaluate = (fn, args) => JSON.parse(execFileSync('chrome-devtools-axi', ['run'], {
  input: `console.log(JSON.stringify(await page.eval(${JSON.stringify(`() => (${fn.toString()})(${JSON.stringify(args)})`)})));`,
  env, encoding: 'utf8', timeout: 60000, maxBuffer: 4e6,
}).trim())
// A held scene's game time (heldClock.mjs) runs only inside these calls.
const evaluateLive = (fn, args) => evaluate(`async args => {
  window.ruleClock?.run()
  try { return await (${fn.toString()})(args) } finally { window.ruleClock?.hold() }
}`, args)
const wait = ms => evaluateLive(async ms => { await new Promise(r => setTimeout(r, ms)); return true }, ms)

// Only ordinary DOM input events and clicks: no React state injection.
async function action(step) {
  if (step.action === 'wait') return wait(step.wait)
  const result = evaluateLive(async s => {
    const root = document.querySelector('[data-rule-demo]')
    const buttons = selector => [...root.querySelectorAll(selector)].filter(e => !e.disabled && e.getBoundingClientRect().width)
    const mark = e => { root.querySelectorAll('[data-rule-target]').forEach(e => e.removeAttribute('data-rule-target')); e.setAttribute('data-rule-target', ''); return e }
    const name = e => e.getAttribute('aria-label') || e.textContent.trim()
    const until = async (find, tries = 40) => {
      for (let i = 0; i < tries; i++) {
        const found = find()
        if (found) return found
        await new Promise(r => setTimeout(r, 100))
      }
    }
    let target
    if (s.action === 'roll') {
      for (let i = 0; i < 8; i++) {
        target = buttons('button').find(e => /^Roll the dice/i.test(name(e)))
        if (target) mark(target).click()
        await new Promise(r => setTimeout(r, 800))
        if (buttons('button').some(e => /^Bank /i.test(name(e)))) return { ok: true }
      }
    }
    if (s.action === 'remember') {
      const replay = buttons('button').find(e => /WATCH AGAIN/i.test(name(e)))
      if (replay) replay.click()
      for (let i = 0; i < 60; i++) {
        const lit = [...root.querySelectorAll('button[aria-label*=", lit"]')]
        if (lit.length) {
          window.ruleRecall = lit.map(e => name(e).replace(', lit', ''))
          mark(lit.length === 1 ? lit[0] : lit[0].parentElement)
          return { ok: true }
        }
        await new Promise(r => setTimeout(r, 20))
      }
    }
    if (s.action === 'recall') {
      const next = window.ruleRecall.shift()
      target = await until(() => buttons('button').find(e => name(e) === next))
    }
    if (s.action === 'anagram') {
      const { getSolutions } = await import('/src/lib/anagramsLogic.js')
      const { ANAGRAM_VALID_WORDS } = await import('/src/lib/decks/anagrams.js')
      const rack = buttons('button[aria-label^="Use letter"]').map(e => e.textContent.trim())
      const word = getSolutions(rack, new Set(ANAGRAM_VALID_WORDS)).find(w => w.length >= 3)
      if (!word) return { ok: false, reason: 'No valid word in this demo deal' }
      s = { ...s, action: 'keys', text: word.toUpperCase() }
    }
    // Drag over a word's tiles; `release` lifts the finger, so a still can show the drag.
    if (s.action === 'trace') {
      const { solveGrid, findPath } = await import('/src/lib/wordhuntLogic.js')
      const { loadDictionary } = await import('/src/lib/wordhuntDictionary.js')
      const { isFamilySafe } = await import('/src/lib/wordDenylist.js')
      const { rankByFamiliarity } = await import('/src/lib/commonWords.js')
      const tiles = [...root.querySelectorAll('[data-wh-cell]')]
      const grid = tiles.map(e => e.textContent.trim()[0].toLowerCase()).join('')
      const [word] = rankByFamiliarity(solveGrid(grid, await loadDictionary()).filter(w => w.length <= 5 && isFamilySafe(w)))
      if (!word) return { ok: false, reason: 'No valid word in this demo deal' }
      window.ruleTrace = findPath(grid, word).map(i => tiles[i])
      const drag = (type, e) => {
        const box = e.getBoundingClientRect()
        e.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }))
      }
      drag('pointerdown', window.ruleTrace[0])
      for (const e of window.ruleTrace.slice(1)) {
        await new Promise(r => setTimeout(r, 70))
        drag('pointermove', e)
      }
      mark(tiles[0].parentElement)
      return { ok: true }
    }
    if (s.action === 'release') {
      mark(window.ruleTrace[0].parentElement)
      window.ruleTrace.at(-1).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
      return { ok: true }
    }
    // Steer Pong's paddle after the ball: `chase` stops with the ball on its way, `return` once it is sent back.
    if (s.action === 'rally') {
      const middle = selector => {
        const box = root.querySelector(`.fixed ${selector}`)?.getBoundingClientRect()
        return box && { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      }
      const press = (type, key) => window.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true }))
      let last = null, coming = false, done = false
      for (let i = 0; i < 1500 && !done; i++) {
        const ball = middle('.shadow-glow-dot'), paddle = middle('.shadow-neon-p1')
        const off = ball && paddle ? ball.x - paddle.x : 0
        for (const [key, on] of [['ArrowLeft', off < -8], ['ArrowRight', off > 8]]) press(on ? 'keydown' : 'keyup', key)
        if (ball && last && ball.y !== last.y) {
          const falling = ball.y > last.y
          done = s.text === 'chase' ? falling && ball.y > innerHeight * 0.55 : coming && !falling && ball.y > innerHeight * 0.55
          coming = falling
        }
        last = ball
        await new Promise(r => setTimeout(r, 10))
      }
      for (const key of ['ArrowLeft', 'ArrowRight']) press('keyup', key)
      if (!done) return { ok: false, reason: 'The ball never came back over the court' }
      mark(root.querySelector('.fixed .shadow-neon-p1'))
      return { ok: true }
    }
    if (s.action === 'mines') {
      const { certainCells } = await import('/scripts/rule-media/mineClues.mjs')
      const field = () => [...root.querySelectorAll('[data-testid^="cell "]')]
      const read = () => certainCells(field().map(e => /hidden|flagged/.test(name(e)) ? null : parseInt(name(e).match(/(\d+) adjacent/)?.[1] ?? 0)))
      // Dig until a third of the field is open and the numbers give away both a mine and a safe cell.
      if (s.text === 'open') {
        for (let i = 0; i < 150; i++) {
          const { mines, safe } = read()
          const open = field().filter(e => !/hidden|flagged/.test(name(e))).length
          if (open >= field().length / 3 && mines.length && safe.length) return { ok: true }
          if (safe.length) field()[safe[0]].click()
          else buttons('button').find(e => name(e) === 'RESTART').click()
          await new Promise(r => setTimeout(r, 50))
        }
        return { ok: false, reason: 'The numbers never showed both a safe cell and a mine' }
      }
      const cell = field()[read()[s.text === 'dig' ? 'safe' : 'mines'][0]]
      mark(cell)
      if (s.text === 'dig') cell.click()
      else cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }))
      return { ok: true }
    }
    // A page may still be loading its word list before it shows its start button.
    if (s.action === 'text') target = await until(() => buttons('button').find(e => new RegExp(s.text, 'i').test(name(e))), 80)
    if (s.action === 'cell') {
      for (let i = 0; i < 40 && !buttons(s.selector).length; i++) await new Promise(r => setTimeout(r, 100))
      const candidates = buttons(s.selector)
      target = candidates.find(e => /empty|hidden|face.down|legal move|move here|Column|Roll|Arrow|target/i.test(name(e))) || candidates[0]
      if (/chomp/.test(s.selector)) target = candidates.filter(e => !e.dataset.testid.includes('poison')).at(-2)
    }
    if (s.action === 'select') {
      target = buttons(`${s.selector}[aria-label*="move here"],${s.selector}[aria-label*="clone here"],${s.selector}[aria-label*="build here"],${s.selector}[aria-label*="capture here"]`)[0]
      if (!target) {
        const own = buttons(s.selector).filter(e => /, X(?:\b|\d)/.test(name(e)))
        for (const e of own) {
          e.click(); await new Promise(r => setTimeout(r, 50))
          target = buttons(`${s.selector}[aria-label*="move here"],${s.selector}[aria-label*="clone here"],${s.selector}[aria-label*="build here"],${s.selector}[aria-label*="capture here"]`)[0]
          if (target) break
        }
      }
    }
    if (s.action === 'input') {
      target = root.querySelector('input:not([type="range"]):not([type="checkbox"]):not([disabled])')
      if (target) {
        mark(target)
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(target, s.text)
        target.dispatchEvent(new Event('input', { bubbles: true }))
        target.dispatchEvent(new Event('change', { bubbles: true }))
        return { ok: true }
      }
    }
    if (s.action === 'submit') {
      const form = root.querySelector('form')
      if (form) { mark(form); form.requestSubmit(); return { ok: true } }
      target = buttons('button').find(e => /submit|enter|check/i.test(name(e)))
    }
    if (s.action === 'keys') {
      mark(root)
      for (const k of /^(Enter|Arrow\w+)$/.test(s.text) ? [s.text] : [...s.text]) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }))
        await new Promise(r => setTimeout(r, 70))
        window.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true }))
      }
      return { ok: true }
    }
    if (s.action === 'reaction') {
      for (let i = 0; i < 80; i++) {
        target = buttons('button').find(e => /TAP!/.test(name(e)))
        if (target) break
        await new Promise(r => setTimeout(r, 100))
      }
    }
    if (!target) return { ok: false, reason: `No enabled control for ${s.action}: ${s.selector || s.text || ''}` }
    mark(target)
    if (!s.preview) target.click()
    if (s.complete && s.selector.includes('st-cell')) {
      await new Promise(r => setTimeout(r, 80))
      const build = buttons(`${s.selector}[aria-label*="build here"]`)[0]
      if (build) mark(build).click()
    }
    return { ok: true }
  }, step)
  if (!result.ok) throw new Error(result.reason)
  await wait(step.wait ?? 900)
}

axi('open', `${base}/demo`)
axi('emulate', '--viewport', '390x844x1,mobile,touch')
// The dev server resolves src/lib's extensionless imports, which plain Node
// cannot, so the rules come from the page and not from an import up top.
const GAME_RULES = evaluate(async () => (await import('/src/lib/rules.js')).GAME_RULES)
manifest.skipped = { ...manifest.skipped }
manifest.commit = execFileSync('git', ['rev-parse', '--short', 'HEAD']).toString().trim()
for (const [type, scene] of Object.entries(SCENES)) {
  if (only && !only.includes(type)) continue
  const entries = {}
  try {
    for (const [look, theme] of Object.entries({ light: 'matcha', dark: 'midnight' })) {
      // a signed-in browser otherwise shows its random Guest-XXXX name on the seat card
      evaluate(theme => { localStorage.setItem('playerName', 'YOU'); localStorage.setItem('retro-theme', theme); localStorage.setItem('music', 'off'); return true }, theme)
      axi('open', `${base}${scene.route || `/solo/${type}`}`)
      await wait(300)
      evaluate(() => {
        // The solo page's game card (Demo.jsx marks it); the class fallbacks cover older builds.
        // A one-phone page has no such mark: its game sits in the column under the header.
        const root = document.querySelector('[data-demo-board]') || document.querySelector('[data-testid="solo-header"]')?.parentElement
          || document.querySelector('.scroll-mt-20') || document.querySelector('.pt-3')?.parentElement
        if (!root) throw new Error('Demo did not load')
        root.setAttribute('data-rule-demo', '')
        // Toasts and the offline pill (shown when the emulators are not running) must stay out
        // of the stills. Hidden, not removed: React removes the toaster itself later, and the
        // page crashes if the node is already gone.
        document.head.append(Object.assign(document.createElement('style'), { textContent:
          '[data-sonner-toaster], .fixed:not([data-rule-demo] *):has(> [role="status"]) { display: none !important }' }))
        return true
      })
      if (scene.held) evaluate(async () => {
        window.ruleClock = (await import('/scripts/rule-media/heldClock.mjs')).installHeldClock()
        return true
      })
      for (const step of scene.setup) await action(step)
      const dir = `.tmp-rule-media/${type}/${look}`
      mkdirSync(dir, { recursive: true })
      const steps = []
      for (let i = 0; i < 3; i++) {
        if (i) await action(scene.steps[i - 1])
        const cap = i ? scene.steps[i - 1].cap : 'objective'
        const caption = typeof cap === 'number' ? GAME_RULES[type].howToPlay[cap] : GAME_RULES[type][cap]
        if (!caption) throw new Error(`Missing caption ${cap}`)
        const crop = evaluate(selector => {
          const root = document.querySelector('[data-rule-demo]')
          let targets = selector ? [...root.querySelectorAll(selector)] : []
          // Keep game context and the active control in frame.
          if (!targets.length) targets = [...root.children].filter(e => !e.matches('[data-testid="solo-header"]'))
          // A full-screen game opens over the button that started it, which the still no longer shows.
          const seen = e => {
            const box = e.getBoundingClientRect()
            const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
            return !top || e.contains(top) || top.contains(e)
          }
          const marked = root.querySelector('[data-rule-target]')
          const active = marked && marked !== root && seen(marked) ? marked : null
          if (active) targets.push(active)
          const boxes = targets.map(e => e.getBoundingClientRect()).filter(b => b.width && b.height)
          const x = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.x)) - 4))
          const y = Math.max(0, Math.floor(Math.min(...boxes.map(b => b.y + scrollY)) - 4))
          const right = Math.min(innerWidth, Math.ceil(Math.max(...boxes.map(b => b.right)) + 4))
          const bottom = Math.ceil(Math.max(...boxes.map(b => b.bottom + scrollY)) + 4)
          const rect = active?.getBoundingClientRect()
          return { x, y, w: right - x, h: bottom - y, tall: scrollY > 0 || bottom > innerHeight,
            box: rect ? { x: 100 * (rect.x - x) / (right - x), y: 100 * (rect.y + scrollY - y) / (bottom - y), w: 100 * rect.width / (right - x), h: 100 * rect.height / (bottom - y) } : { x: 1, y: 1, w: 98, h: 98 } }
        }, scene.crop)
        const raw = `${dir}/raw.png`, file = `${dir}/step${i + 1}.png`
        rmSync(raw, { force: true })
        // A full-page shot resizes the window, and a board sized by its height (Hex) is then caught before it refits.
        try { axi('screenshot', path.resolve(raw), ...(crop.tall ? ['--full-page'] : [])) } catch (error) {
          // Some AXI versions save the screenshot but fail to parse the server's
          // success message. Accept only a newly written, valid PNG.
          const signature = readFileSync(raw).subarray(0, 8).toString('hex')
          if (signature !== '89504e470d0a1a0a') throw error
        }
        const scale = Math.min(1, 340 / crop.h)
        const w = Math.floor(crop.w * scale / 2) * 2, h = Math.floor(crop.h * scale / 2) * 2
        execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', raw, '-vf',
          `crop=${crop.w}:${crop.h}:${crop.x}:${crop.y},scale=${w}:${h},split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none`, '-frames:v', '1', file])
        rmSync(raw)
        steps.push({ cap, box: crop.box, w, h, bytes: statSync(file).size })
      }
      entries[look] = steps
    }
    const assetHash = mediaHash(`.tmp-rule-media/${type}`)
    if (!process.env.CAPTURE_STAGED) {
      rmSync(`public/rule-media/${type}`, { recursive: true, force: true })
      renameSync(`.tmp-rule-media/${type}`, `public/rule-media/${type}`)
    }
    const sources = sourceFiles(scene.source, type)
    manifest.types[type] = { w: entries.light[0].w, h: entries.light[0].h,
      steps: entries.light.map(({ cap, box, w, h }, i) => ({ cap, box, w, h, dark: { box: entries.dark[i].box, w: entries.dark[i].w, h: entries.dark[i].h } })),
      bytes: Object.fromEntries(Object.entries(entries).map(([look, steps]) => [look, steps.reduce((n, s) => n + s.bytes, 0)])),
      sources, sourceHash: sourceHash(sources), assetHash }
    delete manifest.skipped[type]
    console.log(`captured ${type}`)
  } catch (error) {
    const detail = error.stdout || error.stderr || error.message
    if (!manifest.types[type]) manifest.skipped[type] = String(detail).trim().slice(0, 800)
    console.log(`skipped ${type}: ${String(detail).trim().slice(0, 800)}`)
    // Do not leave half-captured files or replace a previously good manifest.
    rmSync(`.tmp-rule-media/${type}`, { recursive: true, force: true })
  }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
}
const registry = [...readFileSync('src/lib/games.js', 'utf8').matchAll(/type: '([^']+)', label:/g)].map(m => m[1])
for (const type of registry) {
  if (!manifest.types[type] && !manifest.skipped[type]) manifest.skipped[type] = ['twotruths', 'bluff', 'sketch'].includes(type)
    ? 'The solo route is a party information card, with no playable controls.'
    : 'No playable solo demo is registered in Demo.jsx.'
}
manifest.types = Object.fromEntries(Object.entries(manifest.types).sort(([a], [b]) => a.localeCompare(b)))
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(`${Object.keys(manifest.types).length} covered, ${Object.keys(manifest.skipped).length} skipped; original scenes: ${ORIGINAL_TYPES.join(', ')}`)
