// cleanupStaleGames against an in-memory database that orders queries the way
// RTDB does and records which rooms each query downloads.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const database = require('firebase-admin/database')

// index.js takes getDatabase when it loads, so the fake goes in first.
let db
database.getDatabase = () => db
const { cleanupStaleGames } = require('../index.js')

// RTDB's order by child value: missing, false, true, numbers, strings.
const rank = v => (v === null ? 0 : v === false ? 1 : v === true ? 2 : typeof v === 'number' ? 3 : 4)
const compare = (a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0)

const snapshot = (key, value) => ({
  key,
  val: () => value ?? null,
  exists: () => value !== undefined && value !== null,
  child: name => snapshot(name, value?.[name]),
  forEach: fn => { for (const [k, v] of Object.entries(value || {})) fn(snapshot(k, v)) },
})

function fakeDb(root) {
  const roomQueries = [] // the room ids each games/ query returned
  const deletes = [] // the node of each multi-path delete, in order
  const read = path => path.split('/').reduce((node, k) => node?.[k], root)

  function query(path, { child, from, after, to, limit = Infinity }) {
    const next = extra => query(path, { child, from, after, to, limit, ...extra })
    return {
      startAt: value => next({ from: value }),
      startAfter: (value, key) => next({ after: { value, key } }),
      endAt: value => next({ to: value }),
      limitToFirst: n => next({ limit: n }),
      get: async () => {
        const valueOf = ([key, row]) => (child ? row?.[child] ?? null : key)
        const rows = Object.entries(read(path) || {})
          .sort((a, b) => compare(valueOf(a), valueOf(b)) || compare(a[0], b[0]))
          .filter(row => from === undefined || compare(valueOf(row), from) >= 0)
          .filter(row => !after || (compare(valueOf(row), after.value) || compare(row[0], after.key)) > 0)
          .filter(row => to === undefined || compare(valueOf(row), to) <= 0)
          .slice(0, limit)
        if (path === 'games') roomQueries.push(rows.map(([key]) => key))
        // forEach walks the sorted rows, so it keeps the query's order.
        return { forEach: fn => rows.forEach(([key, row]) => fn(snapshot(key, row))) }
      },
    }
  }

  const ref = path => ({
    get: async () => snapshot(path, read(path)),
    orderByChild: child => query(path, { child }),
    orderByKey: () => query(path, {}),
    update: async updates => {
      deletes.push(path)
      for (const [key, value] of Object.entries(updates)) {
        assert.equal(value, null)
        const parts = key.split('/')
        const last = parts.pop()
        const parent = parts.reduce((node, k) => node?.[k], read(path))
        if (parent) delete parent[last]
      }
    },
  })

  return { ref, root, roomQueries, deletes }
}

// The hourly cleanup must not download each stale room twice; cost audit.
test('deletes each stale room and its records, downloading it in one query only', async () => {
  const fresh = Date.now()
  const old = fresh - 2 * 24 * 60 * 60 * 1000
  const rooms = {
    IDLE: { createdAt: old, lastActivityAt: old, status: 'waiting' },
    QUIET: { lastActivityAt: old },
    LEGACY: { createdAt: old },
    BARE: { status: 'waiting' },
    CREW: { createdAt: old, lastActivityAt: fresh, status: 'waiting' },
    NEW: { createdAt: fresh },
  }
  const perRoom = () => Object.fromEntries(Object.keys(rooms).map(id => [id, { x: 1 }]))
  db = fakeDb({
    games: structuredClone(rooms),
    results: perRoom(),
    voice: perRoom(),
    voiceSessions: perRoom(),
    matchmaking: { IDLE: { expiresAt: fresh + 60000 }, CREW: { expiresAt: fresh + 60000 } },
    invites: { u1: { gone: { at: fresh, gameId: 'LEGACY' }, kept: { at: fresh, gameId: 'CREW' } } },
  })

  await cleanupStaleGames.run({})

  for (const node of ['games', 'results', 'voice', 'voiceSessions']) {
    assert.deepEqual(Object.keys(db.root[node]).sort(), ['CREW', 'NEW'], node)
  }
  assert.deepEqual(Object.keys(db.root.matchmaking), ['CREW'])
  assert.deepEqual(Object.keys(db.root.invites.u1), ['kept'])

  const downloads = id => db.roomQueries.filter(keys => keys.includes(id)).length
  assert.deepEqual(
    { IDLE: downloads('IDLE'), QUIET: downloads('QUIET'), LEGACY: downloads('LEGACY'), BARE: downloads('BARE') },
    { IDLE: 1, QUIET: 1, LEGACY: 1, BARE: 1 },
  )
  // A crash part way must leave the room to be found again: games/ goes last.
  assert.deepEqual(db.deletes.slice(0, 8), [
    'results', 'voice', 'voiceSessions', 'games',
    'results', 'voice', 'voiceSessions', 'games',
  ])
})
