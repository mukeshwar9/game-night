// voiceSfu, the Cloudflare SFU proxy: who may use voice, audio-only offers,
// pulls resolved by uid (never by a client-supplied session id), blocks in
// either direction and removals stop audio on the server. Runs against an
// in-memory database and a fake Cloudflare API.
const { test, describe, beforeEach, afterEach, mock } = require('node:test')
const assert = require('node:assert/strict')
const logger = require('firebase-functions/logger')
const voice = require('../voice')

const { _test } = voice

// RTDB stores no empty object: writing one leaves nothing.
function stored(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return v ?? undefined
  const kept = Object.entries(v).map(([k, x]) => [k, stored(x)]).filter(([, x]) => x !== undefined)
  return kept.length ? Object.fromEntries(kept) : undefined
}

function fakeDb(initial = {}) {
  const root = JSON.parse(JSON.stringify(initial))
  const parts = (p) => (p ? p.split('/').filter(Boolean) : [])
  const read = (p) => parts(p).reduce((n, k) => (n && typeof n === 'object' ? n[k] : undefined), root)
  const write = (p, v) => {
    const ks = parts(p)
    let n = root
    for (const k of ks.slice(0, -1)) n = n[k] && typeof n[k] === 'object' ? n[k] : (n[k] = {})
    const kept = stored(v)
    if (kept === undefined) delete n[ks.at(-1)]
    else n[ks.at(-1)] = structuredClone(kept)
    // Like RTDB, an emptied parent disappears.
    for (let i = ks.length - 1; i > 0; i--) {
      const parent = ks.slice(0, i).reduce((x, k) => x?.[k], root)
      if (parent && typeof parent === 'object' && !Object.keys(parent).length) {
        const gp = ks.slice(0, i - 1).reduce((x, k) => x?.[k], root)
        delete gp[ks[i - 1]]
      } else break
    }
  }
  const snap = (v) => ({ val: () => (v === undefined ? null : v), exists: () => v !== undefined && v !== null })
  const ref = (p = '') => ({
    get: async () => snap(read(p)),
    // Like the admin SDK, which starts from an empty cache: `change` runs on
    // null first, then on the stored value; undefined gives up.
    transaction: async (change) => {
      let next = change(null)
      if (next !== undefined && read(p) !== undefined) next = change(structuredClone(read(p)))
      if (next !== undefined) write(p, next)
      return { committed: next !== undefined, snapshot: snap(structuredClone(read(p))) }
    },
    update: async (map) => { for (const [k, v] of Object.entries(map)) write(p ? `${p}/${k}` : k, v) },
    remove: async () => write(p, null),
  })
  return { ref, root }
}

function fakeCf() {
  const log = []
  let n = 0
  return {
    log,
    newSession: async () => { log.push(['new']); return { sessionId: `S${++n}` } },
    pushTrack: async (sid, sdp, mid, trackName) => { log.push(['push', sid, mid, trackName]); return { sessionDescription: { type: 'answer', sdp: 'v=0 answer' } } },
    pullTracks: async (sid, remotes) => {
      log.push(['pull', sid, remotes.map(r => `${r.sessionId}:${r.trackName}`)])
      return { requiresImmediateRenegotiation: true, sessionDescription: { type: 'offer', sdp: 'v=0 offer' }, tracks: remotes.map((r, i) => ({ trackName: r.trackName, sessionId: r.sessionId, mid: String(i + 1) })) }
    },
    renegotiate: async (sid) => { log.push(['reneg', sid]) },
    closeTracks: async (sid, mids) => { log.push(['close', sid, mids]); return { requiresImmediateRenegotiation: false, tracks: mids.map(mid => ({ mid })) } },
    iceServers: async () => [{ urls: 'stun:stun.cloudflare.com:3478' }],
  }
}

const SDP = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0'
const VIDEO = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=mid:0'
const NOW = Date.parse('2026-10-02T00:00:00Z')

const room = (over = {}) => ({
  gameType: 'party', status: 'waiting', partyRoom: true, partyCap: 4,
  players: {
    a: { name: 'Ann', playerId: 'a', joinedAt: 1 },
    b: { name: 'Bob', playerId: 'b', joinedAt: 2 },
    c: { name: 'Cy', playerId: 'c', joinedAt: 3 },
  },
  ...over,
})

const seed = (over = {}) => ({
  games: { ROOM01: room(over) },
  ageGate: { a: { year: 2000 }, b: { year: 2000 }, c: { year: 2000 }, kid: { year: 2016 } },
})

const call = (db, cf, uid, data, now = NOW) => _test.handleVoice({ uid, data: { gameId: 'ROOM01', ...data }, db, cf, now })
// Runs voiceOnLeave's work for every value its path matches, as RTDB would.
const closeEnded = async (db, cf, wait) => {
  let found = [[{}, db.root]]
  for (const step of voice.voiceOnLeave.__endpoint.eventTrigger.eventFilterPathPatterns.ref.split('/')) {
    const name = step.match(/^{(.+)}$/)?.[1]
    found = found.flatMap(([params, node]) => (name ? Object.entries(node).map(([key, v]) => [{ ...params, [name]: key }, v]) : node[step] ? [[params, node[step]]] : []))
  }
  for (const [params, mids] of found) await _test.closeEndedSession({ ...params, mids, db, cf, wait })
}
const code = async (p) => { try { await p; return 'ok' } catch (e) { return e.message } }

beforeEach(() => _test.calls.clear())

describe('voiceSfu access', () => {
  test('refuses signed-out, bad requests, non-members, removed, public rooms and non-parties', async () => {
    const cf = fakeCf()
    assert.equal(await code(_test.handleVoice({ uid: null, data: {}, db: fakeDb(seed()), cf })), 'sign-in-required')
    assert.equal(await code(call(fakeDb(seed()), cf, 'a', { op: 'nope' })), 'bad-request')
    assert.equal(await code(call(fakeDb(seed()), cf, 'z', { op: 'ice' })), 'not-member')
    assert.equal(await code(call(fakeDb(seed({ removed: { b: true } })), cf, 'b', { op: 'ice' })), 'removed')
    assert.equal(await code(call(fakeDb(seed({ visibility: 'public' })), cf, 'a', { op: 'ice' })), 'public-room')
    assert.equal(await code(call(fakeDb(seed({ partyRoom: false })), cf, 'a', { op: 'ice' })), 'not-party')
  })

  test('requires the 13+ birth-year gate', async () => {
    const db = fakeDb(seed({ players: { ...room().players, kid: { name: 'Kid', playerId: 'kid', joinedAt: 0.5 }, d: { name: 'D', playerId: 'd', joinedAt: 0.6 } } }))
    assert.equal(await code(call(db, fakeCf(), 'kid', { op: 'ice' })), 'under-age')
    assert.equal(await code(call(db, fakeCf(), 'd', { op: 'ice' })), 'age-required')
  })

  test('rate-limits a uid', async () => {
    const db = fakeDb(seed())
    let last
    for (let i = 0; i < 21; i++) last = await code(call(db, fakeCf(), 'a', { op: 'ice' }))
    assert.equal(last, 'rate-limited')
  })
})

describe('join, pull, renegotiate, close', () => {
  test('join publishes one audio track and the server owns the session id', async () => {
    const db = fakeDb(seed())
    const cf = fakeCf()
    const res = await call(db, cf, 'a', { op: 'join', sdp: SDP, mid: '0', attempt: 'att1' })
    assert.equal(res.sdp, 'v=0 answer')
    assert.deepEqual(db.root.voiceSessions.ROOM01.a, { sessionId: 'S1', trackName: 'mic-att1', mid: '0', attempt: 'att1', at: NOW })
    assert.deepEqual(db.root.voiceUsers.a, { gameId: 'ROOM01' })
    assert.equal(await code(call(db, cf, 'b', { op: 'join', sdp: VIDEO, mid: '0', attempt: 'att2' })), 'bad-offer')
  })

  test('listen-only join gets a session nobody can pull from', async () => {
    const db = fakeDb(seed())
    const cf = fakeCf()
    assert.deepEqual(await call(db, cf, 'c', { op: 'join', listen: true, attempt: 'att3' }), { sdp: null })
    assert.equal(cf.log.filter(l => l[0] === 'push').length, 0)
    await call(db, cf, 'a', { op: 'join', sdp: SDP, mid: '0', attempt: 'att1' })
    assert.deepEqual(await call(db, cf, 'a', { op: 'pull', uids: ['c'], attempt: 'att1' }), { sdp: null, tracks: [] })
    assert.deepEqual((await call(db, cf, 'c', { op: 'pull', uids: ['a'], attempt: 'att3' })).tracks, [{ uid: 'a', mid: '1', kind: 'audio' }])
  })

  test('pull resolves tracks by uid and refuses non-members and junk', async () => {
    const db = fakeDb(seed())
    const cf = fakeCf()
    await call(db, cf, 'a', { op: 'join', sdp: SDP, mid: '0', attempt: 'att1' })
    await call(db, cf, 'b', { op: 'join', sdp: SDP, mid: '0', attempt: 'att2' })
    const res = await call(db, cf, 'a', { op: 'pull', uids: ['b', 'z', 'a'], attempt: 'att1' })
    assert.equal(res.sdp, 'v=0 offer')
    assert.deepEqual(res.tracks, [{ uid: 'b', mid: '1', kind: 'audio' }])
    assert.deepEqual(cf.log.find(l => l[0] === 'pull'), ['pull', 'S1', ['S2:mic-att2']])
    assert.deepEqual(db.root.voiceSessions.ROOM01.a.pulls, { b: { mid: '1' } })
    // A pull from an older attempt is refused.
    assert.equal(await code(call(db, cf, 'a', { op: 'pull', uids: ['b'], attempt: 'old1' })), 'stale-attempt')
    // A repeat pull of someone already pulled is a no-op.
    assert.deepEqual(await call(db, cf, 'a', { op: 'pull', uids: ['b'], attempt: 'att1' }), { sdp: null, tracks: [] })
  })

  // players wait on sequential database rounds before hearing each other; cost and speed audit
  test('a video pull reads the sessions once and asks who is blocked, a friend or open to all together', async () => {
    const db = fakeDb({ ...seed(), friends: { b: { a: { since: 1 } } } })
    const cf = fakeCf()
    await call(db, cf, 'a', { op: 'join', sdp: SDP, mid: '0', attempt: 'att1' })
    await call(db, cf, 'b', { op: 'join', sdp: SDP, mid: '0', attempt: 'att2' })
    await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    const reads = []
    const held = []
    let holding = true
    // Block, friend and camAll reads stay unanswered until the test releases them.
    const slow = {
      ref: (p = '') => {
        const real = db.ref(p)
        return {
          ...real,
          get: () => {
            reads.push(p)
            if (!holding || !/^(blocks|friends)\/|\/camAll$/.test(p)) return real.get()
            return new Promise(resolve => held.push(() => resolve(real.get())))
          },
        }
      },
    }
    const pulling = call(slow, cf, 'a', { op: 'pull', uids: ['b'], videoUids: ['b'], attempt: 'att1' })
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(reads.filter(p => /^(blocks|friends)\/|\/camAll$/.test(p)).sort(), ['blocks/a/b', 'blocks/b/a', 'friends/b/a', 'voice/ROOM01/b/camAll'])
    assert.deepEqual(reads.filter(p => p.startsWith('voiceSessions/')), ['voiceSessions/ROOM01'])
    holding = false
    for (const release of held) release()
    assert.deepEqual((await pulling).tracks, [{ uid: 'b', mid: '1', kind: 'audio' }, { uid: 'b', mid: '2', kind: 'video' }])
  })

  test('a pull from someone with no voice session is refused', async () => {
    const db = fakeDb(seed())
    const cf = fakeCf()
    assert.equal(await code(call(db, cf, 'c', { op: 'pull', uids: ['a'], attempt: 'att3' })), 'stale-attempt')
    await call(db, cf, 'a', { op: 'join', sdp: SDP, mid: '0', attempt: 'att1' })
    assert.equal(await code(call(db, cf, 'c', { op: 'pull', uids: ['a'], attempt: 'att3' })), 'stale-attempt')
  })

  test('a block in either direction stops the pull on the server', async () => {
    const db = fakeDb({ ...seed(), blocks: { b: { a: { at: 1 } } } })
    const cf = fakeCf()
    await call(db, cf, 'a', { op: 'join', sdp: SDP, mid: '0', attempt: 'att1' })
    await call(db, cf, 'b', { op: 'join', sdp: SDP, mid: '0', attempt: 'att2' })
    await call(db, cf, 'c', { op: 'join', sdp: SDP, mid: '0', attempt: 'att3' })
    assert.deepEqual((await call(db, cf, 'a', { op: 'pull', uids: ['b', 'c'], attempt: 'att1' })).tracks.map(t => t.uid), ['c'])
    assert.deepEqual((await call(db, cf, 'b', { op: 'pull', uids: ['a', 'c'], attempt: 'att2' })).tracks.map(t => t.uid), ['c'])
  })

  test('renegotiate and close act on the caller’s own session only', async () => {
    const db = fakeDb(seed())
    const cf = fakeCf()
    await call(db, cf, 'a', { op: 'join', sdp: SDP, mid: '0', attempt: 'att1' })
    await call(db, cf, 'b', { op: 'join', sdp: SDP, mid: '0', attempt: 'att2' })
    await call(db, cf, 'a', { op: 'pull', uids: ['b'], attempt: 'att1' })
    await call(db, cf, 'a', { op: 'renegotiate', sdp: 'v=0 answer', attempt: 'att1' })
    await call(db, cf, 'a', { op: 'close', uids: ['b'], attempt: 'att1' })
    assert.deepEqual(cf.log.filter(l => l[0] === 'reneg' || l[0] === 'close'), [['reneg', 'S1'], ['close', 'S1', ['1']]])
    assert.equal(db.root.voiceSessions.ROOM01.a.pulls, undefined)
    await call(db, cf, 'a', { op: 'leave' })
    assert.equal(db.root.voiceSessions.ROOM01.a, undefined)
    assert.equal(db.root.voiceUsers?.a, undefined)
  })
})

const CAM = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\na=mid:1'

describe('camera: camOn, camOff and friends-first video pulls', () => {
  async function party3(extra = {}) {
    const db = fakeDb({ ...seed(), ...extra })
    const cf = fakeCf()
    for (const [u, att] of [['a', 'att1'], ['b', 'att2'], ['c', 'att3']]) await call(db, cf, u, { op: 'join', sdp: SDP, mid: '0', attempt: att })
    return { db, cf }
  }

  test('camOn publishes one camera track in the same session; the server names it', async () => {
    const { db, cf } = await party3()
    const res = await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    assert.equal(res.sdp, 'v=0 answer')
    assert.equal(db.root.voiceSessions.ROOM01.b.cam.mid, '1')
    assert.match(db.root.voiceSessions.ROOM01.b.cam.trackName, /^cam-att2-/)
    assert.deepEqual(cf.log.filter(l => l[0] === 'push').at(-1).slice(0, 3), ['push', 'S2', '1'])
  })

  test('camOn accepts a re-offer that also carries pulled remote voices and cameras', async () => {
    const { db, cf } = await party3()
    const sec = (kind, mid, dir) => `m=${kind} 9 UDP/TLS/RTP/SAVPF 96\r\na=mid:${mid}\r\na=${dir}`
    const sdp = ['v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-', sec('audio', 0, 'sendonly'), sec('audio', 1, 'recvonly'), sec('audio', 2, 'recvonly'), sec('video', 3, 'recvonly'), sec('video', 4, 'sendonly')].join('\r\n')
    const res = await call(db, cf, 'b', { op: 'camOn', sdp, mid: '4', attempt: 'att2' })
    assert.equal(res.sdp, 'v=0 answer')
    assert.equal(await code(call(db, cf, 'b', { op: 'camOn', sdp: `${sdp}\r\n${sec('video', 5, 'sendonly')}`, mid: '5', attempt: 'att2' })), 'bad-offer')
  })

  test('camOn refuses audio-only, two-camera and data-channel offers, stale attempts, public rooms and cameras-off', async () => {
    const { db, cf } = await party3()
    assert.equal(await code(call(db, cf, 'b', { op: 'camOn', sdp: SDP, mid: '1', attempt: 'att2' })), 'bad-offer')
    assert.equal(await code(call(db, cf, 'b', { op: 'camOn', sdp: `${CAM}\r\nm=video 9 UDP/TLS/RTP/SAVPF 96`, mid: '1', attempt: 'att2' })), 'bad-offer')
    assert.equal(await code(call(db, cf, 'b', { op: 'camOn', sdp: `${CAM}\r\nm=application 9 UDP/DTLS/SCTP`, mid: '1', attempt: 'att2' })), 'bad-offer')
    assert.equal(await code(call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'old1' })), 'stale-attempt')
    db.root.games.ROOM01.camerasOff = true
    assert.equal(await code(call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })), 'cameras-off')
    delete db.root.games.ROOM01.camerasOff
    db.root.games.ROOM01.visibility = 'public'
    assert.equal(await code(call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })), 'public-room')
  })

  test('friends first: a friend gets the video, a link-only guest does not', async () => {
    const { db, cf } = await party3({ friends: { b: { a: { since: 1 } } } })
    await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    const toFriend = await call(db, cf, 'a', { op: 'pull', uids: [], videoUids: ['b'], attempt: 'att1' })
    assert.deepEqual(toFriend.tracks, [{ uid: 'b', mid: '1', kind: 'video' }])
    assert.deepEqual(db.root.voiceSessions.ROOM01.a.vpulls, { b: { mid: '1' } })
    assert.equal(db.root.voiceSessions.ROOM01.a.pulls, undefined)
    const toGuest = await call(db, cf, 'c', { op: 'pull', uids: [], videoUids: ['b'], attempt: 'att3' })
    assert.deepEqual(toGuest, { sdp: null, tracks: [] })
  })

  test('SHOW MY VIDEO TO EVERYONE (camAll) opens the video to non-friends', async () => {
    const { db, cf } = await party3({ voice: { ROOM01: { b: { on: true, cam: true, camAll: true, at: 1 } } } })
    await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    const res = await call(db, cf, 'c', { op: 'pull', uids: [], videoUids: ['b'], attempt: 'att3' })
    assert.deepEqual(res.tracks, [{ uid: 'b', mid: '1', kind: 'video' }])
  })

  test('audio and video pull in one batch; a repeat is a no-op; blocks and cameras-off stop video', async () => {
    const { db, cf } = await party3({ friends: { b: { a: { since: 1 } } } })
    await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    const res = await call(db, cf, 'a', { op: 'pull', uids: ['b'], videoUids: ['b'], attempt: 'att1' })
    assert.deepEqual(res.tracks.map(t => `${t.uid}:${t.kind}`).sort(), ['b:audio', 'b:video'])
    assert.deepEqual(await call(db, cf, 'a', { op: 'pull', uids: ['b'], videoUids: ['b'], attempt: 'att1' }), { sdp: null, tracks: [] })
    db.root.blocks = { a: { b: { at: 1 } } }
    await call(db, cf, 'a', { op: 'close', uids: ['b'], videoUids: ['b'], attempt: 'att1' })
    assert.equal((await call(db, cf, 'a', { op: 'pull', uids: [], videoUids: ['b'], attempt: 'att1' })).tracks.length, 0)
    delete db.root.blocks
    db.root.games.ROOM01.camerasOff = true
    assert.equal((await call(db, cf, 'a', { op: 'pull', uids: [], videoUids: ['b'], attempt: 'att1' })).tracks.length, 0)
  })

  // voice.js promises that the server enforces blocks both ways, so the shape
  // of a request must not decide whether a block is seen.
  test('a block in either direction holds for voice and camera however many ids a pull names', async () => {
    const strangers = Array.from({ length: 40 }, (_, i) => `stranger${i}`)
    for (const blocks of [{ a: { b: { at: 1 } } }, { b: { a: { at: 1 } } }]) {
      const everyone = { on: true, cam: true, camAll: true, at: 1 }
      const { db, cf } = await party3({ blocks, voice: { ROOM01: { b: everyone, c: everyone } } })
      await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
      await call(db, cf, 'c', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att3' })
      const res = await call(db, cf, 'a', { op: 'pull', uids: [...strangers, 'b', 'c'], videoUids: ['b', 'c'], attempt: 'att1' })
      assert.deepEqual(res.tracks.map(t => `${t.uid}:${t.kind}`), ['c:audio', 'c:video'], JSON.stringify(blocks))
    }
  })

  test('camOff closes the camera track and forgets it; closing a viewer’s video pull works even when the track is gone', async () => {
    const { db, cf } = await party3({ friends: { b: { a: { since: 1 } } } })
    await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    await call(db, cf, 'a', { op: 'pull', uids: [], videoUids: ['b'], attempt: 'att1' })
    await call(db, cf, 'b', { op: 'camOff', attempt: 'att2' })
    assert.equal(db.root.voiceSessions.ROOM01.b.cam, undefined)
    assert.deepEqual(cf.log.filter(l => l[0] === 'close').at(-1), ['close', 'S2', ['1']])
    cf.closeTracks = async () => { throw new Error('gone') }
    await call(db, cf, 'a', { op: 'close', uids: [], videoUids: ['b'], attempt: 'att1' })
    assert.equal(db.root.voiceSessions.ROOM01.a.vpulls, undefined)
  })

  test('a block closes video pulls too, and removing a member drops their video from viewers', async () => {
    const { db, cf } = await party3({ friends: { b: { a: { since: 1 } } } })
    await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    await call(db, cf, 'a', { op: 'pull', uids: [], videoUids: ['b'], attempt: 'att1' })
    assert.equal(await _test.closePullsBetween({ a: 'a', b: 'b', db, cf }), 1)
    assert.equal(db.root.voiceSessions.ROOM01.a.vpulls, undefined)
    await call(db, cf, 'a', { op: 'pull', uids: [], videoUids: ['b'], attempt: 'att1' })
    await _test.dropFromVoice({ gameId: 'ROOM01', uid: 'b', db, cf })
    assert.equal(db.root.voiceSessions.ROOM01.a.vpulls, undefined)
  })
})

// a pulls the voice and camera of b and c; `land` runs to its end before
// Cloudflare answers.
async function pullDuring(land, { closeTracks } = {}) {
  const everyone = { on: true, cam: true, camAll: true, at: 1 }
  const db = fakeDb({ ...seed(), voice: { ROOM01: { b: everyone, c: everyone } } })
  const cf = fakeCf()
  for (const [u, att] of [['a', 'att1'], ['b', 'att2'], ['c', 'att3']]) await call(db, cf, u, { op: 'join', sdp: SDP, mid: '0', attempt: att })
  await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
  await call(db, cf, 'c', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att3' })
  if (closeTracks) cf.closeTracks = closeTracks
  const answer = cf.pullTracks
  cf.pullTracks = async (...args) => {
    await land(db, cf)
    return answer(...args)
  }
  return { db, cf, pulling: call(db, cf, 'a', { op: 'pull', uids: ['b', 'c'], videoUids: ['b', 'c'], attempt: 'att1' }) }
}

// voice.js promises that a block stops audio and video both ways, whenever it lands.
describe('a block that lands while a pull is waiting on Cloudflare', () => {
  // `from` blocks `to` and the block trigger runs.
  const pullDuringBlock = ({ from, to, closeTracks }) => pullDuring(async (db, cf) => {
    await db.ref().update({ [`blocks/${from}/${to}`]: { at: NOW } })
    await _test.closePullsBetween({ a: from, b: to, db, cf })
  }, { closeTracks })

  test('closes the blocked voice and camera in either direction and keeps everyone else', async () => {
    for (const [from, to] of [['a', 'b'], ['b', 'a']]) {
      const { db, cf, pulling } = await pullDuringBlock({ from, to })
      const res = await pulling
      const way = `${from} blocks ${to}`
      assert.deepEqual(res.tracks, [{ uid: 'c', mid: '2', kind: 'audio' }, { uid: 'c', mid: '4', kind: 'video' }], way)
      assert.deepEqual(cf.log.filter(l => l[0] === 'close'), [['close', 'S1', ['1', '3']]], way)
      assert.deepEqual(db.root.voiceSessions.ROOM01.a.pulls, { c: { mid: '2' } }, way)
      assert.deepEqual(db.root.voiceSessions.ROOM01.a.vpulls, { c: { mid: '4' } }, way)
      assert.equal(res.sdp, 'v=0 offer', 'the session takes no other change until this offer is answered')
    }
  })

  // Cloudflare can answer 200 and still list a track it failed to close, or leave one out.
  test('returns nothing when Cloudflare does not confirm the close', async () => {
    const failures = [
      async () => { throw new Error('cloudflare PUT 500') },
      async (sid, mids) => ({ tracks: mids.map((mid, i) => (i ? { mid } : { mid, errorCode: 'internal_error' })) }),
      async (sid, mids) => ({ tracks: mids.slice(1).map(mid => ({ mid })) }),
    ]
    for (const closeTracks of failures) {
      const { pulling } = await pullDuringBlock({ from: 'a', to: 'b', closeTracks })
      await assert.rejects(pulling)
    }
  })

  test('a track the block trigger closed first counts as closed', async () => {
    const closeTracks = async (sid, mids) => ({ tracks: mids.map(mid => ({ mid, errorCode: 'close_track_error' })) })
    const { pulling } = await pullDuringBlock({ from: 'a', to: 'b', closeTracks })
    assert.deepEqual((await pulling).tracks.map(t => t.uid), ['c', 'c'])
  })
})

// voice.js promises that a removed member is dropped from voice, whenever the removal lands.
describe('a removal that lands while a pull is waiting on Cloudflare', () => {
  // The host removes `who` and the removal trigger runs.
  const pullDuringRemoval = (who) => pullDuring(async (db, cf) => {
    await db.ref().update({ [`games/ROOM01/players/${who}`]: null, [`games/ROOM01/removed/${who}`]: true })
    await _test.dropFromVoice({ gameId: 'ROOM01', uid: who, db, cf })
  })

  test('closes the removed player’s voice and camera and keeps everyone else', async () => {
    const { db, cf, pulling } = await pullDuringRemoval('b')
    const res = await pulling
    assert.deepEqual(res.tracks, [{ uid: 'c', mid: '2', kind: 'audio' }, { uid: 'c', mid: '4', kind: 'video' }])
    assert.deepEqual(cf.log.filter(l => l[0] === 'close'), [['close', 'S1', ['1', '3']]])
    assert.deepEqual(db.root.voiceSessions.ROOM01.a.pulls, { c: { mid: '2' } })
    assert.deepEqual(db.root.voiceSessions.ROOM01.a.vpulls, { c: { mid: '4' } })
    assert.equal(res.sdp, 'v=0 offer', 'the session takes no other change until this offer is answered')
  })

  test('refuses the removed player’s own pull, closes all of it and leaves no session record', async () => {
    const { db, cf, pulling } = await pullDuringRemoval('a')
    assert.equal(await code(pulling), 'removed')
    assert.deepEqual(cf.log.filter(l => l[0] === 'close'), [['close', 'S1', ['1', '2', '3', '4']]])
    assert.deepEqual(Object.keys(db.root.voiceSessions.ROOM01), ['b', 'c'])
  })
})

// The server closes what an ended session pulled before it forgets it, and does
// not count on the app to: a later block or removal must have nothing to miss.
describe('leaving voice or joining it again', () => {
  const join = (gameId, attempt) => ({ gameId, op: 'join', sdp: SDP, mid: '0', attempt })

  // a (S1) receives the voices of b and c and b's camera, and is also in ROOM02's party.
  async function listening() {
    _test.calls.clear()
    const db = fakeDb({ ...seed(), voice: { ROOM01: { b: { on: true, cam: true, camAll: true, at: 1 } } } })
    db.root.games.ROOM02 = room()
    const cf = fakeCf()
    for (const [u, att] of [['a', 'att1'], ['b', 'att2'], ['c', 'att3']]) await call(db, cf, u, join('ROOM01', att))
    await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    await call(db, cf, 'a', { op: 'pull', uids: ['b', 'c'], videoUids: ['b'], attempt: 'att1' })
    return { db, cf, closes: () => cf.log.filter(l => l[0] === 'close') }
  }

  test('closes every voice and camera the old session pulled, then forgets them', async () => {
    for (const [way, requests, now] of [
      ['leave', [{ op: 'leave' }], undefined],
      ['join again', [join('ROOM01', 'att4')], 'ROOM01'],
      ['join again to listen', [{ op: 'join', listen: true, attempt: 'att4' }], 'ROOM01'],
      ['join in another room', [join('ROOM02', 'att4')], 'ROOM02'],
      ['join again and leave', [join('ROOM01', 'att4'), { op: 'leave' }], undefined],
    ]) {
      const { db, cf, closes } = await listening()
      for (const request of requests) await call(db, cf, 'a', request)
      await closeEnded(db, cf)
      assert.deepEqual(closes(), [['close', 'S1', ['1', '2', '3']]], way)
      const sessions = Object.entries(db.root.voiceSessions).flatMap(([at, all]) => (all.a ? [[at, all.a.sessionId, all.a.pulls, all.a.ended]] : []))
      assert.deepEqual(sessions, now ? [[now, 'S4', undefined, undefined]] : [], way)
      assert.equal(db.root.voiceUsers.a?.gameId, now, way)
    }
  })

  test('a pull still waiting on Cloudflare is refused and closes what it pulled', async () => {
    for (const request of [{ op: 'leave' }, join('ROOM01', 'att4')]) {
      const { db, cf, pulling } = await pullDuring((at, sfu) => call(at, sfu, 'a', request))
      assert.equal(await code(pulling), 'stale-attempt', request.op)
      assert.deepEqual(cf.log.filter(l => l[0] === 'close'), [['close', 'S1', ['1', '2', '3', '4']]], request.op)
      assert.equal(db.root.voiceSessions.ROOM01.a?.pulls, undefined, request.op)
    }
  })

  test('a leave for another room does not touch the voice a player is in', async () => {
    const { db, cf, closes } = await listening()
    await call(db, cf, 'a', { op: 'leave', gameId: 'ROOM02' })
    assert.deepEqual(closes(), [])
    await _test.closePullsBetween({ a: 'b', b: 'a', db, cf })
    assert.deepEqual(closes(), [['close', 'S1', ['1', '3']]])
  })

  test('joins and leaves that overlap end with at most one session, in the room voiceUsers names', async () => {
    for (const [first, second] of [[join('ROOM01', 'att4'), join('ROOM02', 'att5')], [{ op: 'leave' }, join('ROOM01', 'att4')]]) {
      // `second` runs to its end just before the nth write of `first`.
      for (const nth of [1, 2, 3]) {
        const { db, cf } = await listening()
        let writes = 0
        const paused = {
          ref: (p) => ({
            ...db.ref(p),
            transaction: async (change) => {
              if (++writes === nth) await call(db, cf, 'a', second)
              return db.ref(p).transaction(change)
            },
          }),
        }
        await call(paused, cf, 'a', first)
        const live = Object.keys(db.root.voiceSessions).filter(at => db.root.voiceSessions[at].a?.sessionId)
        assert.ok(live.every(at => at === db.root.voiceUsers.a?.gameId), `${first.op}, write ${nth}: live in ${live}, listed in ${db.root.voiceUsers.a?.gameId}`)
      }
    }
  })
})

describe('server-side block and removal', () => {
  test('a new block closes both pulls between the two', async () => {
    const db = fakeDb(seed())
    const cf = fakeCf()
    await call(db, cf, 'a', { op: 'join', sdp: SDP, mid: '0', attempt: 'att1' })
    await call(db, cf, 'b', { op: 'join', sdp: SDP, mid: '0', attempt: 'att2' })
    await call(db, cf, 'a', { op: 'pull', uids: ['b'], attempt: 'att1' })
    await call(db, cf, 'b', { op: 'pull', uids: ['a'], attempt: 'att2' })
    const closed = await _test.closePullsBetween({ a: 'a', b: 'b', db, cf })
    assert.equal(closed, 2)
    assert.equal(db.root.voiceSessions.ROOM01.a.pulls, undefined)
    assert.equal(db.root.voiceSessions.ROOM01.b.pulls, undefined)
  })

  test('a removed member is dropped from everyone’s audio and loses their session', async () => {
    const db = fakeDb(seed())
    const cf = fakeCf()
    for (const [u, att] of [['a', 'att1'], ['b', 'att2'], ['c', 'att3']]) await call(db, cf, u, { op: 'join', sdp: SDP, mid: '0', attempt: att })
    await call(db, cf, 'a', { op: 'pull', uids: ['b', 'c'], attempt: 'att1' })
    await call(db, cf, 'c', { op: 'pull', uids: ['b'], attempt: 'att3' })
    await _test.dropFromVoice({ gameId: 'ROOM01', uid: 'b', db, cf })
    assert.equal(db.root.voiceSessions.ROOM01.b, undefined)
    assert.deepEqual(db.root.voiceSessions.ROOM01.a.pulls, { c: { mid: '2' } })
    assert.equal(db.root.voiceSessions.ROOM01.c.pulls, undefined)
    assert.equal(db.root.voiceUsers.b, undefined)
    assert.equal(cf.log.filter(l => l[0] === 'close').length, 2)
  })

  // A removal can land after a pull is saved and before its answer arrives; only the trigger can close that one.
  test('a removed member’s own saved pulls of voices and cameras are closed', async () => {
    const db = fakeDb({ ...seed(), friends: { a: { b: { since: 1 } } } })
    const cf = fakeCf()
    for (const [u, att] of [['a', 'att1'], ['b', 'att2'], ['c', 'att3']]) await call(db, cf, u, { op: 'join', sdp: SDP, mid: '0', attempt: att })
    await call(db, cf, 'a', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att1' })
    await call(db, cf, 'b', { op: 'pull', uids: ['a', 'c'], videoUids: ['a'], attempt: 'att2' })
    await _test.dropFromVoice({ gameId: 'ROOM01', uid: 'b', db, cf })
    assert.deepEqual(cf.log.filter(l => l[0] === 'close'), [['close', 'S2', ['1', '2', '3']]])
  })

  // Cloudflare can answer 200 and still list a track it failed to close.
  test('a close that Cloudflare refuses on a removal is logged', async (t) => {
    const db = fakeDb(seed())
    const cf = fakeCf()
    for (const [u, att] of [['a', 'att1'], ['b', 'att2']]) await call(db, cf, u, { op: 'join', sdp: SDP, mid: '0', attempt: att })
    await call(db, cf, 'a', { op: 'pull', uids: ['b'], attempt: 'att1' })
    const closes = cf.closeTracks
    cf.closeTracks = async (sid, mids) => {
      cf.closeTracks = closes
      return { tracks: mids.map(mid => ({ mid, errorCode: 'internal_error' })) }
    }
    const warn = t.mock.method(logger, 'warn', () => {})
    await _test.dropFromVoice({ gameId: 'ROOM01', uid: 'b', db, cf, wait: async () => {} })
    assert.deepEqual(warn.mock.calls.map(c => c.arguments[0]), ['voice close failed'])
  })
})

// A failed close is tried again until the pull is closed or a stated limit is
// reached, and the pull stays saved until then: an ordinary app does not know
// that its player was blocked, so nothing else would end that pull.
describe('a close that Cloudflare fails after a block, a removal or a leave', () => {
  const http = (status, body) => ({ ok: status < 400, status, json: async () => body })
  const closedAll = (mids) => http(200, { requiresImmediateRenegotiation: false, tracks: mids.map(mid => ({ mid })) })
  const FAILURES = {
    'an error answer': () => http(500, { errorCode: 'internal_error', errorDescription: 'Backend error' }),
    'a track refused in a 200': (mids) => http(200, { tracks: mids.map(mid => ({ mid, errorCode: 'internal_error', errorDescription: 'Backend error' })) }),
    'a track left out of a 200': () => http(200, { tracks: [] }),
    'a session still connecting': () => http(425, { errorCode: 'session_error' }),
  }

  /**
   * a (S1) pulls the voices of b and c and b's camera, b (S2) and c (S3) pull
   * a's and b's voice. `answer(sessionId, mids, n, signal)` is Cloudflare's
   * reply to the nth close in that session; `during` runs in each wait.
   */
  async function party({ answer, during = () => {} }) {
    const db = fakeDb({ ...seed(), voice: { ROOM01: { b: { on: true, cam: true, camAll: true, at: 1 } } } })
    const cf = fakeCf()
    for (const [u, att] of [['a', 'att1'], ['b', 'att2'], ['c', 'att3']]) await call(db, cf, u, { op: 'join', sdp: SDP, mid: '0', attempt: att })
    await call(db, cf, 'b', { op: 'camOn', sdp: CAM, mid: '1', attempt: 'att2' })
    await call(db, cf, 'a', { op: 'pull', uids: ['b', 'c'], videoUids: ['b'], attempt: 'att1' })
    await call(db, cf, 'b', { op: 'pull', uids: ['a'], attempt: 'att2' })
    await call(db, cf, 'c', { op: 'pull', uids: ['b'], attempt: 'att3' })
    const tries = {}
    cf.closeTracks = _test.makeCf({ appId: 'app', secret: 'sek' }, async (url, { body, signal }) => {
      const sid = url.match(/sessions\/(S\d)\/tracks\/close$/)[1]
      const mids = JSON.parse(body).tracks.map(t => t.mid)
      tries[sid] = (tries[sid] || 0) + 1
      return answer(sid, mids, tries[sid], signal)
    }).closeTracks
    const waits = []
    const wait = async (ms) => { waits.push(ms); await during(db) }
    const block = async () => {
      await db.ref().update({ 'blocks/a/b': { at: NOW } })
      await _test.closePullsBetween({ a: 'a', b: 'b', db, cf, wait })
    }
    const removeB = async () => {
      await db.ref().update({ 'games/ROOM01/players/b': null, 'games/ROOM01/removed/b': true })
      await _test.dropFromVoice({ gameId: 'ROOM01', uid: 'b', db, cf, wait })
    }
    const leaveB = async () => {
      await call(db, cf, 'b', { op: 'leave' })
      await closeEnded(db, cf, wait)
    }
    const rejoinB = async () => {
      await call(db, cf, 'b', { op: 'join', sdp: SDP, mid: '0', attempt: 'att4' })
      await call(db, cf, 'b', { op: 'pull', uids: ['a'], attempt: 'att4' })
      await closeEnded(db, cf, wait)
    }
    return { db, tries, waits, block, removeB, leaveB, rejoinB, sessions: () => db.root.voiceSessions.ROOM01 }
  }

  beforeEach(() => {
    mock.method(logger, 'warn', () => {})
    mock.method(logger, 'error', () => {})
  })
  afterEach(() => mock.restoreAll())

  test('a block tries again until the blocked player’s pull is closed, and keeps it saved until then', async () => {
    for (const [name, failure] of Object.entries(FAILURES)) {
      const saved = []
      const { tries, block, sessions } = await party({
        answer: (sid, mids, n) => (sid === 'S2' && n <= 2 ? failure(mids) : closedAll(mids)),
        during: (db) => saved.push(structuredClone(db.root.voiceSessions.ROOM01.b.pulls)),
      })
      await block()
      assert.deepEqual(saved, [{ a: { mid: '1' } }, { a: { mid: '1' } }], name)
      assert.deepEqual(tries, { S1: 1, S2: 3 }, `${name}: only the failed close is tried again`)
      assert.equal(sessions().b.pulls, undefined, name)
      assert.deepEqual(sessions().a.pulls, { c: { mid: '2' } }, name)
      assert.equal(sessions().a.vpulls, undefined, name)
    }
  })

  test('a removal tries again both ways, and keeps the removed player’s session saved until then', async () => {
    const saved = []
    const { db, tries, removeB, sessions } = await party({
      answer: (sid, mids, n) => ((sid === 'S1' && n <= 1) || (sid === 'S2' && n <= 2) ? FAILURES['an error answer']() : closedAll(mids)),
      during: ({ root }) => saved.push(structuredClone({ own: root.voiceSessions.ROOM01.b.pulls, ofB: root.voiceSessions.ROOM01.a.pulls.b, listed: root.voice?.ROOM01?.b })),
    })
    await removeB()
    assert.deepEqual(saved, [
      { own: { a: { mid: '1' } }, ofB: { mid: '1' }, listed: undefined },
      { own: { a: { mid: '1' } }, ofB: undefined, listed: undefined },
    ])
    assert.deepEqual(tries, { S1: 2, S2: 3, S3: 1 })
    assert.equal(sessions().b, undefined)
    assert.deepEqual(sessions().a.pulls, { c: { mid: '2' } })
    assert.equal(sessions().a.vpulls, undefined)
    assert.equal(sessions().c.pulls, undefined)
    assert.equal(db.root.voiceUsers.b, undefined)
  })

  test('leaving or joining again tries again, keeps the old pulls saved until then and the new session untouched', async () => {
    for (const [way, pulls] of [['leaveB', undefined], ['rejoinB', { a: { mid: '1' } }]]) {
      const saved = []
      const run = await party({
        answer: (sid, mids, n) => (n <= 2 ? FAILURES['an error answer']() : closedAll(mids)),
        during: ({ root }) => saved.push(structuredClone(root.voiceSessions.ROOM01.b.ended)),
      })
      await run[way]()
      assert.deepEqual(saved, [{ S2: ['1'] }, { S2: ['1'] }], way)
      assert.deepEqual(run.tries, { S2: 3 }, way)
      assert.equal(run.sessions().b?.ended, undefined, way)
      assert.deepEqual(run.sessions().b?.pulls, pulls, way)
    }
  })

  test('gives up after eight tries in about two minutes, says so, and forgets the pull', async () => {
    const cutOff = mock.method(AbortSignal, 'timeout')
    for (const [trigger, fn] of [['block', voice.voiceOnBlock], ['removeB', voice.voiceOnRemove], ['leaveB', voice.voiceOnLeave]]) {
      logger.error.mock.resetCalls()
      const run = await party({ answer: (sid, mids) => (sid === 'S2' ? FAILURES['an error answer']() : closedAll(mids)) })
      await run[trigger]()
      assert.equal(run.tries.S2, 8, trigger)
      assert.deepEqual(run.waits, [1000, 2000, 4000, 8000, 16000, 32000, 60000], trigger)
      assert.deepEqual([run.sessions().b?.pulls, run.sessions().b?.ended], [undefined, undefined], trigger)
      assert.deepEqual(logger.error.mock.calls.map(c => c.arguments), [['voice close given up', { pulls: 1, tries: 8 }]], trigger)
      const longest = run.waits.reduce((sum, ms) => sum + ms) + 8 * cutOff.mock.calls[0].arguments[0]
      assert.ok(longest < fn.__endpoint.timeoutSeconds * 1000, `${trigger}: the function has to outlive its last try`)
    }
  })

  test('a close that never answers is cut off and tried again', { timeout: 2000 }, async (t) => {
    const cutOff = AbortSignal.timeout
    mock.method(AbortSignal, 'timeout', () => cutOff.call(AbortSignal, 5))
    // Holds the event loop open, as a live socket would; the cut-off timer does not.
    const socket = setInterval(() => {}, 1000)
    t.after(() => clearInterval(socket))
    const { tries, block, sessions } = await party({
      answer: (sid, mids, n, signal) => (n > 1 ? closedAll(mids) : new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)))),
    })
    await block()
    assert.deepEqual(tries, { S1: 2, S2: 2 })
    assert.equal(sessions().b.pulls, undefined)
  })

  // The ordinary app closes its connection before it leaves. Cloudflare’s error codes page says to discard a
  // session that answers session_error or 410, unless it is still connecting; it names no other status.
  test('a session whose connection has ended counts as closed', async () => {
    for (const status of [410, 400]) {
      const { waits, leaveB, sessions } = await party({ answer: () => http(status, { errorCode: 'session_error' }) })
      await leaveB()
      assert.deepEqual(waits, [], `${status}`)
      assert.equal(sessions().b, undefined, `${status}`)
    }
  })

  // Two players may hear each other when neither blocks the other.
  test('an unblock ends the tries and leaves the pull alone', async () => {
    const { tries, block, sessions } = await party({
      answer: (sid, mids, n) => (sid === 'S2' && n === 1 ? FAILURES['an error answer']() : closedAll(mids)),
      during: (db) => db.ref('blocks/a/b').remove(),
    })
    await block()
    assert.equal(tries.S2, 1)
    assert.deepEqual(sessions().b.pulls, { a: { mid: '1' } })
  })
})

describe('switches', () => {
  test('deployFlag reads functions/.env when the process env lacks the switch (firebase-tools discovery has neither)', () => {
    const fs = require('node:fs')
    const os = require('node:os')
    const path = require('node:path')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-env-'))
    const file = path.join(dir, '.env')
    fs.writeFileSync(file, '# comment\nVOICE_ENABLED=1\nVOICE_SECRETS="1"\n  VOICE_TURN = 1  \nOTHER=x\n')
    assert.equal(_test.deployFlag('VOICE_SECRETS', {}, file), '1')
    assert.equal(_test.deployFlag('VOICE_TURN', {}, file), '1')
    assert.equal(_test.deployFlag('VOICE_ENABLED', {}, file), '1')
    assert.equal(_test.deployFlag('MISSING', {}, file), '')
    assert.equal(_test.deployFlag('VOICE_SECRETS', { VOICE_SECRETS: '0' }, file), '0', 'the process env wins')
    assert.equal(_test.deployFlag('VOICE_SECRETS', {}, path.join(dir, 'nope')), '', 'no file: off')
    fs.rmSync(dir, { recursive: true })
  })

  test('voice is off unless VOICE_ENABLED=1 and the Cloudflare secrets are bound', () => {
    assert.equal(_test.voiceConfig({}), null)
    assert.equal(_test.voiceConfig({ VOICE_ENABLED: '1' }), null)
  })

  test('makeCf talks to the Cloudflare API with the secret on the server only', async () => {
    const seen = []
    const fetchImpl = async (url, init) => { seen.push([url, init.method, init.headers.Authorization]); return { ok: true, status: 200, json: async () => ({ sessionId: 'S9' }) } }
    const cf = _test.makeCf({ appId: 'app', secret: 'sek' }, fetchImpl)
    assert.deepEqual(await cf.newSession(), { sessionId: 'S9' })
    assert.deepEqual(seen[0], ['https://rtc.live.cloudflare.com/v1/apps/app/sessions/new', 'POST', 'Bearer sek'])
    assert.deepEqual(await cf.iceServers(), [{ urls: 'stun:stun.cloudflare.com:3478' }])
  })
})
