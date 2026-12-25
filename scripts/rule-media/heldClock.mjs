// Runs in the page. After each call the browser tool waits up to 3 seconds for the
// page to stop changing. A game with a ticking clock never stops, so Chimp Test
// had hidden its numbers before the script could tap one. For scenes marked `held`,
// the game's time stops whenever the script is outside the page, so every still
// shows the same moment on any computer.
//
// React keeps rendering while time is held: it took its own references to the
// real timers when it loaded. CSS animations also keep running.
export function installHeldClock(win = window) {
  const real = {
    now: win.performance.now.bind(win.performance),
    date: win.Date.now.bind(win.Date),
    set: win.setTimeout.bind(win),
    clear: win.clearTimeout.bind(win),
    interval: win.setInterval.bind(win),
    clearInterval: win.clearInterval.bind(win),
    frame: win.requestAnimationFrame.bind(win),
    cancelFrame: win.cancelAnimationFrame.bind(win),
  }
  let lost = 0
  let heldAt = null
  const lostNow = () => lost + (heldAt === null ? 0 : real.now() - heldAt)
  const now = () => real.now() - lostNow()
  win.performance.now = now
  win.Date.now = () => Math.round(real.date() - lostNow())

  // Far above the browser's own ids, so a timer set before this ran can still be cleared.
  let nextId = 1e9
  const timers = new Map()
  const arm = (id, timer) => {
    timer.handle = real.set(() => {
      if (timer.every === null) timers.delete(id)
      else { timer.due = Math.max(timer.due + timer.every, now()); arm(id, timer) }
      timer.run()
    }, Math.max(0, timer.due - now()))
  }
  const add = (repeat, fn, ms, args) => {
    // No game code runs while time is held: this is the browser tool, timing its
    // own wait with the page's setTimeout.
    if (heldAt !== null) return (repeat ? real.interval : real.set)(fn, ms, ...args)
    const delay = Math.max(0, Number(ms) || 0)
    const timer = { run: () => fn(...args), due: now() + delay, every: repeat ? Math.max(4, delay) : null, handle: null }
    timers.set(++nextId, timer)
    arm(nextId, timer)
    return nextId
  }
  const remove = fallback => id => {
    const timer = timers.get(id)
    if (!timer) return fallback(id)
    real.clear(timer.handle)
    timers.delete(id)
  }
  win.setTimeout = (fn, ms, ...args) => add(false, fn, ms, args)
  win.setInterval = (fn, ms, ...args) => add(true, fn, ms, args)
  win.clearTimeout = remove(real.clear)
  win.clearInterval = remove(real.clearInterval)

  const frames = new Map()
  const askFrame = id => real.frame(time => {
    const fn = frames.get(id)
    if (!fn || heldAt !== null) return
    frames.delete(id)
    fn(time - lost)
  })
  win.requestAnimationFrame = fn => {
    frames.set(++nextId, fn)
    if (heldAt === null) askFrame(nextId)
    return nextId
  }
  win.cancelAnimationFrame = id => { if (!frames.delete(id)) real.cancelFrame(id) }

  return {
    hold() {
      if (heldAt !== null) return
      heldAt = real.now()
      for (const timer of timers.values()) real.clear(timer.handle)
    },
    run() {
      if (heldAt === null) return
      lost += real.now() - heldAt
      heldAt = null
      for (const [id, timer] of timers) arm(id, timer)
      for (const id of frames.keys()) askFrame(id)
    },
  }
}
