// Intent: a Hard bot's search must not freeze the screen, and the bot must still
// move, with the same search, when a worker cannot answer (pull request 43).
import { describe, it, expect, vi } from 'vitest'
import { createBotClient, usesBotWorker, WORKER_BOT_TYPES } from './botWorkerLogic'
import { botDifficulties } from './demoBots'

// A fake worker the test drives by hand, plus a manual timer.
function fakeWorker() {
  const w = {
    sent: [], terminated: false, onmessage: null, onerror: null, onmessageerror: null,
    postMessage(m) { w.sent.push(m) },
    terminate() { w.terminated = true },
    reply(data) { w.onmessage?.({ data }) },
  }
  return w
}
function manualTimers() {
  const timers = new Map()
  let n = 0
  return {
    setTimer: (fn) => { timers.set(++n, fn); return n },
    clearTimer: (id) => { timers.delete(id) },
    fire: () => { const all = [...timers.values()]; timers.clear(); all.forEach(f => f()) },
    count: () => timers.size,
  }
}
const REQ = { type: 'connectfour', game: { board: [] }, botSymbol: 'O', difficulty: 'hard' }

describe('usesBotWorker', () => {
  it('only offloads Hard searches', () => {
    expect(usesBotWorker('connectfour', 'hard')).toBe(true)
    expect(usesBotWorker('reversi', 'hard')).toBe(true)
    expect(usesBotWorker('reversi', 'normal')).toBe(false)
    expect(usesBotWorker('reversi', 'easy')).toBe(false)
    expect(usesBotWorker('tictactoe', 'hard')).toBe(false)
  })
  it('lists only types whose bot really has a Hard level', () => {
    for (const t of WORKER_BOT_TYPES) expect(botDifficulties(t)).toContain('hard')
  })
})

describe('createBotClient', () => {
  it('resolves with the worker answer matched by request id', async () => {
    const w = fakeWorker()
    const t = manualTimers()
    const c = createBotClient({ spawn: () => w, run: vi.fn(), ...t })
    const p = c.request(REQ)
    expect(w.sent).toEqual([{ id: 1, ...REQ }])
    w.reply({ id: 1, move: 3 })
    await expect(p).resolves.toEqual({ move: 3, via: 'worker', stale: false })
    expect(t.count()).toBe(0)
  })

  it('keeps a null move (no legal move) as null', async () => {
    const w = fakeWorker()
    const c = createBotClient({ spawn: () => w, run: vi.fn(), ...manualTimers() })
    const p = c.request(REQ)
    w.reply({ id: 1 })
    await expect(p).resolves.toMatchObject({ move: null, via: 'worker', stale: false })
  })

  it('reuses one worker across requests', async () => {
    const spawn = vi.fn(fakeWorker)
    const c = createBotClient({ spawn, run: vi.fn(), ...manualTimers() })
    const a = c.request(REQ)
    const w = spawn.mock.results[0].value
    w.reply({ id: 1, move: 1 })
    await a
    const b = c.request(REQ)
    w.reply({ id: 2, move: 2 })
    await expect(b).resolves.toMatchObject({ move: 2 })
    expect(spawn).toHaveBeenCalledTimes(1)
  })

  it('a newer request makes the older one stale and ignores its late answer', async () => {
    const w = fakeWorker()
    const c = createBotClient({ spawn: () => w, run: vi.fn(), ...manualTimers() })
    const first = c.request(REQ)
    const second = c.request({ ...REQ, botSymbol: 'X' })
    await expect(first).resolves.toMatchObject({ stale: true })
    w.reply({ id: 1, move: 9 }) // late answer for the old position
    w.reply({ id: 2, move: 4 })
    await expect(second).resolves.toEqual({ move: 4, via: 'worker', stale: false })
  })

  it('cancel makes the in-flight request stale', async () => {
    const w = fakeWorker()
    const t = manualTimers()
    const c = createBotClient({ spawn: () => w, run: vi.fn(), ...t })
    const p = c.request(REQ)
    c.cancel()
    await expect(p).resolves.toMatchObject({ stale: true })
    expect(t.count()).toBe(0)
    w.reply({ id: 1, move: 1 }) // ignored, no throw
  })

  it('dispose terminates the worker and stales the pending request', async () => {
    const w = fakeWorker()
    const c = createBotClient({ spawn: () => w, run: vi.fn(), ...manualTimers() })
    const p = c.request(REQ)
    c.dispose()
    expect(w.terminated).toBe(true)
    await expect(p).resolves.toMatchObject({ stale: true })
    await expect(c.request(REQ)).resolves.toMatchObject({ stale: true })
  })

  it('falls back to the main thread when Workers are unavailable', async () => {
    const run = vi.fn(() => 5)
    const c = createBotClient({ spawn: () => { throw new Error('no Worker') }, run, ...manualTimers() })
    await expect(c.request(REQ)).resolves.toEqual({ move: 5, via: 'main', stale: false })
    expect(run).toHaveBeenCalledWith(REQ)
    // and keeps using the main thread without retrying spawn
    await expect(c.request(REQ)).resolves.toMatchObject({ via: 'main' })
  })

  it('falls back when the worker errors, then stays on the main thread', async () => {
    const w = fakeWorker()
    const spawn = vi.fn(() => w)
    const run = vi.fn(() => 7)
    const c = createBotClient({ spawn, run, ...manualTimers() })
    const p = c.request(REQ)
    w.onerror({})
    await expect(p).resolves.toEqual({ move: 7, via: 'main', stale: false })
    expect(w.terminated).toBe(true)
    await expect(c.request(REQ)).resolves.toMatchObject({ via: 'main' })
    expect(spawn).toHaveBeenCalledTimes(1)
  })

  it('falls back when the worker reports a search error', async () => {
    const w = fakeWorker()
    const c = createBotClient({ spawn: () => w, run: () => 2, ...manualTimers() })
    const p = c.request(REQ)
    w.reply({ id: 1, error: 'boom' })
    await expect(p).resolves.toMatchObject({ move: 2, via: 'main' })
  })

  it('falls back when the worker times out', async () => {
    const w = fakeWorker()
    const t = manualTimers()
    const run = vi.fn(() => 6)
    const c = createBotClient({ spawn: () => w, run, ...t })
    const p = c.request(REQ)
    t.fire()
    await expect(p).resolves.toEqual({ move: 6, via: 'main', stale: false })
    expect(w.terminated).toBe(true)
    w.reply({ id: 1, move: 0 }) // a late answer after teardown changes nothing
  })

  it('falls back when postMessage throws (unclonable payload)', async () => {
    const w = fakeWorker()
    w.postMessage = () => { throw new Error('DataCloneError') }
    const c = createBotClient({ spawn: () => w, run: () => 8, ...manualTimers() })
    await expect(c.request(REQ)).resolves.toMatchObject({ move: 8, via: 'main' })
  })

  it('rejects when the main-thread search itself throws', async () => {
    const c = createBotClient({ spawn: () => { throw new Error('x') }, run: () => { throw new Error('bad bot') }, ...manualTimers() })
    await expect(c.request(REQ)).rejects.toThrow('bad bot')
  })

  it('a request superseded during the fallback microtask is not run', async () => {
    const run = vi.fn(() => 1)
    const c = createBotClient({ spawn: () => { throw new Error('x') }, run, ...manualTimers() })
    const a = c.request(REQ)
    const b = c.request({ ...REQ, botSymbol: 'X' })
    await expect(a).resolves.toMatchObject({ stale: true })
    await expect(b).resolves.toMatchObject({ via: 'main' })
    expect(run).toHaveBeenCalledTimes(1)
  })
})
