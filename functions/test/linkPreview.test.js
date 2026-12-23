// The /game/ link handler: the page must open whatever happens to the card.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { createHandler, createRoomReader, createShellLoader, shellOrigin } = require('../linkPreview')

const indexHtml = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8')
const room = { gameType: 'connectfour', status: 'waiting', players: { X: { name: 'Asha', joinedAt: 1000, playerId: 'uid-asha' } } }

async function get(deps, url = '/game/ABC123') {
  const out = { headers: {} }
  const res = {
    set(k, v) { out.headers[k] = v; return this },
    status(code) { out.status = code; return this },
    send(body) { out.body = body },
  }
  const handler = createHandler({ loadShell: async () => indexHtml, readRoom: async () => room, project: 'game-night-91464', ...deps })
  await handler({ method: 'GET', path: url, get: () => undefined }, res)
  return out
}

test('a room link is the page with the host and game in its card', async () => {
  const out = await get({})
  assert.equal(out.status, 200)
  assert.match(out.body, /og:title" content="Asha invited you to CONNECT FOUR"/)
  assert.equal(out.headers['Cache-Control'], 'no-cache')
})

// Intent (review finding): a public link must not make the function download a room's chat and round data.
test('only the fields the card needs are read, and they are enough for it', async () => {
  const stored = { ...room, chatLog: { m1: { text: 'hi' } }, round: { secret: 'giraffe' } }
  const read = []
  const readRoom = createRoomReader(at => ({
    get: async () => {
      read.push(at)
      const value = at.split('/').slice(2).reduce((node, key) => node?.[key], stored)
      return { val: () => value ?? null }
    },
  }))
  const out = await get({ readRoom })
  assert.match(out.body, /og:title" content="Asha invited you to CONNECT FOUR"/)
  assert.match(out.body, /content="1 seat left/)
  for (const at of read) assert.match(at, /^games\/ABC123\/(gameType|status|locked|partyRoom|partyCap|hostUid|players|queue|presence|spectators)$/)
})

test('a room that cannot be read in time still opens the page', async () => {
  for (const readRoom of [() => new Promise(() => {}), async () => { throw new Error('permission denied') }]) {
    const out = await get({ readRoom, timeoutMs: 20 })
    assert.equal(out.status, 200)
    assert.equal(out.body, indexHtml)
  }
})

test('only this project\'s own hosts are asked for index.html', () => {
  const project = 'game-night-91464'
  assert.equal(shellOrigin('game-night-91464--pr7-abc.web.app', project), 'https://game-night-91464--pr7-abc.web.app')
  for (const host of ['evil.example', 'game-night-91464.web.app.evil.example', 'localhost:5000', undefined]) {
    assert.equal(shellOrigin(host, project), 'https://game-night-91464.web.app')
  }
})

test('index.html is revalidated each time, and the last copy serves when Hosting fails', async () => {
  const sent = []
  const answers = [
    () => new Response('first', { status: 200, headers: { etag: '"a"' } }),
    () => new Response(null, { status: 304 }),
    () => new Response('second', { status: 200, headers: { etag: '"b"' } }),
    () => { throw new Error('network down') },
  ]
  const load = createShellLoader(async (url, { headers }) => { sent.push(headers['If-None-Match']); return answers.shift()() })
  const bodies = []
  for (let i = 0; i < 4; i++) bodies.push(await load('https://game-night-91464.web.app'))
  assert.deepEqual(bodies, ['first', 'first', 'second', 'second'])
  assert.deepEqual(sent, [undefined, '"a"', '"a"', '"b"'])
})
