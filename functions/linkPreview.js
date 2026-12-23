// Serves /game/:gameId (a Hosting rewrite): the deployed index.html with its
// preview tags naming the room's host, game and seats left, so a shared link
// shows them in a chat. Everyone opening a room link loads this response, so
// any failure to read the room falls back to the page as it is.
const { onRequest } = require('firebase-functions/v2/https')
const logger = require('firebase-functions/logger')
const { getDatabase } = require('firebase-admin/database')
const { PREVIEW_ROOM_PATHS, applyPreview, roomIdOfPath, roomPreview, previewGames } = require('./lib/preview.cjs')

// How long the page waits for the room before going out without its card.
const ROOM_TIMEOUT_MS = 1500
const SHELL_TIMEOUT_MS = 5000

/**
 * The Hosting origin whose index.html to serve: the one that was asked, so a
 * preview channel gets its own asset names. Any other Host header is ignored,
 * or a caller could make the function fetch and return a page of their choice.
 */
function shellOrigin(forwardedHost, project, emulator) {
  const host = String(forwardedHost || '')
  if (emulator && /^(localhost|127\.0\.0\.1):\d+$/.test(host)) return `http://${host}`
  const own = new RegExp(`^${project}(--[a-z0-9-]+)?\\.(web\\.app|firebaseapp\\.com)$`)
  return `https://${own.test(host) ? host : `${project}.web.app`}`
}

/** `loadShell` keeps one copy per origin, revalidated on every request: a deploy renames the assets it points at. */
function createShellLoader(fetchImpl = fetch) {
  const cache = new Map()
  return async function loadShell(origin) {
    const held = cache.get(origin)
    try {
      const res = await fetchImpl(`${origin}/index.html`, {
        headers: held?.etag ? { 'If-None-Match': held.etag } : {},
        signal: AbortSignal.timeout(SHELL_TIMEOUT_MS),
      })
      if (res.status === 304 && held) return held.html
      if (!res.ok) throw new Error(`index.html answered ${res.status}`)
      const html = await res.text()
      cache.set(origin, { html, etag: res.headers.get('etag') })
      return html
    } catch (err) {
      if (held) return held.html
      throw err
    }
  }
}

function within(ms, promise) {
  let timer
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer in ${ms} ms`)), ms) })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

/** @param ref a database's `ref(path)` */
function createRoomReader(ref) {
  return async id => Object.fromEntries(await Promise.all(
    PREVIEW_ROOM_PATHS.map(async path => [path, (await ref(`games/${id}/${path}`).get()).val()])))
}

function createHandler({ loadShell, readRoom, project, emulator = false, timeoutMs = ROOM_TIMEOUT_MS }) {
  return async function handle(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.set('Allow', 'GET, HEAD').status(405).send('')
      return
    }
    res.set('Cache-Control', 'no-cache')
    res.set('Content-Type', 'text/html; charset=utf-8')

    const id = roomIdOfPath(req.path)
    // Read the room beside the page, so the wait is the longer of the two.
    const room = id
      ? within(timeoutMs, readRoom(id)).catch(err => {
        logger.warn('link preview: room read failed', { error: err.message })
        return null
      })
      : null

    let html
    try {
      html = await loadShell(shellOrigin(req.get('x-forwarded-host'), project, emulator))
    } catch (err) {
      logger.error('link preview: could not load index.html', { error: err.message })
      res.status(503).send('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="2"><title>Game Night</title><p>Opening Game Night…</p>')
      return
    }

    try {
      const preview = roomPreview(await room, previewGames)
      if (preview) html = applyPreview(html, preview, `/game/${id}`)
    } catch (err) {
      logger.error('link preview: could not build the card', { error: err.message })
    }
    res.status(200).send(html)
  }
}

let handler
exports.linkPreview = onRequest({ region: 'us-central1', memory: '256MiB', maxInstances: 5, invoker: 'public' }, (req, res) => {
  handler ??= createHandler({
    loadShell: createShellLoader(),
    readRoom: createRoomReader(path => getDatabase().ref(path)),
    project: process.env.GCLOUD_PROJECT,
    emulator: process.env.FUNCTIONS_EMULATOR === 'true',
  })
  return handler(req, res)
})
exports.createHandler = createHandler
exports.createRoomReader = createRoomReader
exports.createShellLoader = createShellLoader
exports.shellOrigin = shellOrigin
