// Tiny Chrome DevTools helper for scripts/post-deploy-phone-check.sh.
// Phone Chrome does not always expose web content to uiautomator (Chrome 158 on
// the Pixel 4a does not), so the check reads and taps the page through Chrome's
// DevTools socket instead: `adb forward` to chrome_devtools_remote + CDP.
//
//   node scripts/phone-cdp.mjs SERIAL wait  REGEX [SECONDS]   exit 0 and print the match, 1 if none
//   node scripts/phone-cdp.mjs SERIAL click REGEX             real tap on the first button/link whose label matches
//   node scripts/phone-cdp.mjs SERIAL url                     print the URL of the visible tab
//
// REGEX is case-insensitive and tested against the page text plus every
// aria-label and placeholder. ADB (path) and ADB_SERVER_SOCKET come from the environment.
import { spawnSync } from 'node:child_process'

const ADB = process.env.ADB || `${process.env.HOME}/Library/Android/sdk/platform-tools/adb`
const [serial, cmd, arg, secs] = process.argv.slice(2)
if (!serial || !['wait', 'click', 'url'].includes(cmd)) {
  console.error('usage: phone-cdp.mjs SERIAL wait|click|url [REGEX] [SECONDS]')
  process.exit(2)
}

const adb = (...args) => spawnSync(ADB, ['-s', serial, ...args], { encoding: 'utf8' })
const fwd = adb('forward', 'tcp:0', 'localabstract:chrome_devtools_remote')
const port = fwd.status === 0 ? fwd.stdout.trim() : ''
if (!/^\d+$/.test(port)) { console.error(`adb forward failed: ${fwd.stderr.trim()}`); process.exit(2) }
const done = (code, out) => {
  adb('forward', '--remove', `tcp:${port}`)
  if (out) console.log(out)
  process.exit(code)
}

// One CDP session on a page: evaluate(expr) -> value, send(method, params).
function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let id = 0
    const waiting = new Map()
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data)
      if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id) }
    }
    ws.onerror = () => reject(new Error('devtools websocket error'))
    ws.onopen = () => resolve({
      send: (method, params = {}) => new Promise(res => { waiting.set(++id, res); ws.send(JSON.stringify({ id, method, params })) }),
      close: () => ws.close(),
    })
  })
}
const evaluate = async (page, expression) => {
  const r = await page.send('Runtime.evaluate', { expression, returnByValue: true })
  return r.result?.result?.value
}

// The visible page tab (many tabs may be open; only one is visible).
async function visiblePage() {
  const res = await fetch(`http://127.0.0.1:${port}/json`)
  const targets = (await res.json()).filter(t => t.type === 'page' && t.webSocketDebuggerUrl)
  for (const t of targets) {
    try {
      const page = await connect(t.webSocketDebuggerUrl)
      if (await evaluate(page, 'document.visibilityState') === 'visible') return { page, url: t.url }
      page.close()
    } catch { /* tab not inspectable */ }
  }
  return null
}

// Page text plus every aria-label and input placeholder, one per line.
const TEXT_JS = `(() => {
  const labels = [...document.querySelectorAll('[aria-label], [placeholder]')]
    .flatMap(e => [e.getAttribute('aria-label'), e.getAttribute('placeholder')]).filter(Boolean)
  return (document.body ? document.body.innerText : '') + '\\n' + labels.join('\\n')
})()`

const matcher = () => { try { return new RegExp(arg, 'im') } catch { console.error('bad regex'); return done(2) } }

try {
  if (cmd === 'url') {
    const v = await visiblePage()
    if (!v) done(1)
    done(0, v.url)
  } else if (cmd === 'wait') {
    const re = matcher()
    const end = Date.now() + (Number(secs) || 20) * 1000
    while (Date.now() < end) {
      const v = await visiblePage()
      if (v) {
        const text = await evaluate(v.page, TEXT_JS)
        v.page.close()
        const m = re.exec(text || '')
        if (m) done(0, m[0])
      }
      await new Promise(r => setTimeout(r, 1500))
    }
    done(1)
  } else {
    matcher() // validates the regex
    const v = await visiblePage()
    if (!v) done(1)
    // First button/link/role=button whose aria-label or text matches; scroll it into view, return its centre.
    const expr = `(() => {
      const re = new RegExp(${JSON.stringify(arg)}, 'i')
      const els = [...document.querySelectorAll('button, a, [role=button]')]
      const el = els.find(e => re.test((e.getAttribute('aria-label') || e.innerText || '').trim()))
      if (!el) return null
      el.scrollIntoView({ block: 'center' })
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })()`
    const pt = await evaluate(v.page, expr)
    if (!pt) { v.page.close(); done(1) }
    const ev = { x: pt.x, y: pt.y, button: 'left', clickCount: 1, pointerType: 'mouse' }
    await v.page.send('Input.dispatchMouseEvent', { ...ev, type: 'mouseMoved' })
    await v.page.send('Input.dispatchMouseEvent', { ...ev, type: 'mousePressed' })
    await v.page.send('Input.dispatchMouseEvent', { ...ev, type: 'mouseReleased' })
    v.page.close()
    done(0, 'clicked')
  }
} catch (err) {
  console.error(String(err?.message ?? err))
  done(2)
}
