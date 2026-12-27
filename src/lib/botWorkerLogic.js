// botWorkerLogic.js — request/response bookkeeping for running a Hard bot's
// search off the main thread. NO React, NO Firebase, NO real Worker: the
// worker and the main-thread fallback are injected, so this is unit-tested
// with fakes (botWorkerLogic.test.js).
//
// createBotClient({ spawn, run, timeoutMs }) returns { request, cancel, dispose }.
//   spawn()  → a worker-like { postMessage, terminate, onmessage, onerror,
//              onmessageerror }, or throws when Workers are unavailable.
//   run(req) → the same search on the calling thread (pickBotMove). Used when
//              the worker cannot be created, errors, or takes too long.
//
// request(req) → Promise<{ move, via: 'worker' | 'main', stale }>. A request
// that is superseded by a newer one, cancelled, or disposed resolves with
// { stale: true } and must be ignored. Results are matched by request id, so a
// late answer from an old request can never be applied to a newer position.

export const BOT_WORKER_TIMEOUT_MS = 8000

// Hard bots whose search is deep enough to freeze a phone for a moment. The
// cheap ones (Tic-Tac-Toe, SOS, dice, Pairs) stay on the main thread.
export const WORKER_BOT_TYPES = new Set([
  'tictactoe4', 'ultimatettt',
  'connectfour', 'connectfour5', 'connectfourpop',
  'gomoku', 'gomokuswap', 'reversi', 'hex',
  'dotsandboxes', 'dotsandboxes4', 'chainreaction', 'chainreaction6',
])

export const usesBotWorker = (type, difficulty) => difficulty === 'hard' && WORKER_BOT_TYPES.has(type)

export function createBotClient({ spawn, run, timeoutMs = BOT_WORKER_TIMEOUT_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let worker = null
  // Set once Workers proved unusable (spawn threw, onerror, timeout): every
  // later request goes straight to the main thread instead of retrying.
  let broken = false
  let disposed = false
  let seq = 0
  let pending = null // { id, req, resolve, reject, timer }

  const dropWorker = () => {
    if (!worker) return
    worker.onmessage = null
    worker.onerror = null
    worker.onmessageerror = null
    try { worker.terminate() } catch { /* already gone */ }
    worker = null
  }

  const settle = (p, how, value) => {
    if (pending === p) pending = null
    clearTimer(p.timer)
    p[how](value)
  }

  const runOnMain = (p) => {
    try {
      settle(p, 'resolve', { move: run(p.req), via: 'main', stale: false })
    } catch (err) {
      settle(p, 'reject', err)
    }
  }

  // A worker that failed or hung is torn down and its request is answered by
  // the main-thread search; the worker is not tried again.
  const fallBack = (p) => {
    broken = true
    dropWorker()
    if (pending !== p) return
    runOnMain(p)
  }

  const ensureWorker = () => {
    if (worker) return worker
    try {
      worker = spawn()
    } catch {
      worker = null
    }
    if (!worker) { broken = true; return null }
    worker.onmessage = (e) => {
      const data = e?.data
      const p = pending
      // Not the in-flight request's id → a stale answer: ignore.
      if (!p || !data || data.id !== p.id) return
      if ('error' in data) fallBack(p)
      else settle(p, 'resolve', { move: data.move ?? null, via: 'worker', stale: false })
    }
    worker.onerror = () => { if (pending) fallBack(pending); else { broken = true; dropWorker() } }
    worker.onmessageerror = worker.onerror
    return worker
  }

  const supersede = () => {
    if (!pending) return
    const old = pending
    settle(old, 'resolve', { move: null, via: null, stale: true })
  }

  return {
    request(req) {
      supersede()
      const id = ++seq
      return new Promise((resolve, reject) => {
        const p = { id, req, resolve, reject, timer: null }
        pending = p
        if (disposed) { settle(p, 'resolve', { move: null, via: null, stale: true }); return }
        // The search must not run inside this call's stack on the fallback
        // path either, so the caller's tap handler returns first.
        const w = broken ? null : ensureWorker()
        if (!w) { Promise.resolve().then(() => { if (pending === p) runOnMain(p) }); return }
        p.timer = setTimer(() => { if (pending === p) fallBack(p) }, timeoutMs)
        try {
          w.postMessage({ id, ...req })
        } catch {
          fallBack(p)
        }
      })
    },
    cancel: supersede,
    dispose() {
      disposed = true
      supersede()
      dropWorker()
    },
  }
}
