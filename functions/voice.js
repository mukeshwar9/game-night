// Party voice chat through the Cloudflare Realtime SFU. The browser never
// talks to Cloudflare's API: every session and track change goes through
// voiceSfu, which holds the app secret, checks the caller against the room,
// and owns every session id.
//
//  voiceSfu            callable  ice | join | pull | renegotiate | close | leave | camOn | camOff
//  voiceOnBlock        RTDB      blocks/{uid}/{blocked} created -> stop audio both ways
//  voiceOnRemove       RTDB      games/{gameId}/removed/{uid} created -> drop them from voice
//  voiceOnLeave        RTDB      voiceSessions/{gameId}/{uid}/ended/{sessionId} created -> close what that session pulled
//
// The triggers try a close that Cloudflare fails or refuses again, up to
// CLOSE_WAITS_S, and keep the saved pull until it is closed or given up.
//
// Data (database.rules.json):
//  voiceSessions/{gameId}/{uid}  server-only  { sessionId, trackName, mid, attempt, at, pulls: { [uid]: { mid } },
//                                cam?: { trackName, mid, at }, vpulls: { [uid]: { mid } }, ended?: { [sessionId]: [mid] } }
//     (cam is the camera track in the same session; vpulls are the video tracks this uid pulled; ended holds
//     the pulls of sessions this uid left or replaced, until voiceOnLeave has closed them.)
//  voiceUsers/{uid}              server-only  { gameId }  (the one room whose voice a uid is in, for block/remove)
//  voice/{gameId}/{uid}          members read, owner writes  { on, muted, at, cam?, camAll? }  (the client directory)
//
// Camera (video): published in the same SFU session as the mic (camOn / camOff)
// and pulled by uid like audio, but pulls are friends first: a viewer gets
// someone's video only when the publisher has the viewer on their friends list
// (friends/{publisher}/{viewer}) or has chosen to show their video to everyone
// (voice/{gameId}/{publisher}/camAll). Never in public rooms, never under 13,
// never while the host has cameras off (games/{gameId}/camerasOff).
//
// Off by default. VOICE_ENABLED=1 turns voiceSfu on; VOICE_SECRETS=1 (read at
// deploy time, from the shell or functions/.env) binds CF_SFU_APP_ID and CF_SFU_APP_SECRET from Secret Manager,
// and VOICE_TURN=1 also binds CF_TURN_KEY_ID and CF_TURN_TOKEN. Unset, nothing
// is bound and voiceSfu answers voice-not-configured.
//
// The pure checks (membership, cap, removal, public rooms, age, audio-only,
// pulls by uid with blocks both ways, the call budget) live in
// src/lib/voiceLogic.js, bundled into lib/core.cjs and shared with the app.
const { setTimeout: sleep } = require('node:timers/promises')
const { onCall, HttpsError } = require('firebase-functions/v2/https')
const { onValueCreated } = require('firebase-functions/v2/database')
const { defineSecret } = require('firebase-functions/params')
const logger = require('firebase-functions/logger')
const { getDatabase } = require('firebase-admin/database')
const core = require('./lib/core.cjs')
const { deployFlag } = require('./deployFlag')

const CF_BASE = 'https://rtc.live.cloudflare.com/v1'
const DEFAULT_ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }]
const TURN_TTL_S = 2 * 60 * 60
// Seconds between the tries of a close after a block, a removal or a leave:
// eight tries in about two minutes. With CLOSE_TRY_MS per try this bounds what
// a lasting Cloudflare failure can cost, and it has to end inside CLOSE_TRIGGER_S.
const CLOSE_WAITS_S = [1, 2, 4, 8, 16, 32, 60]
const CLOSE_TRY_MS = 5000
const CLOSE_TRIGGER_S = 240

const flag = (raw) => String(raw || '').trim() === '1'

const SECRETS_ON = flag(deployFlag('VOICE_SECRETS'))
const TURN_ON = SECRETS_ON && flag(deployFlag('VOICE_TURN'))
const CF_SFU_APP_ID = SECRETS_ON ? defineSecret('CF_SFU_APP_ID') : null
const CF_SFU_APP_SECRET = SECRETS_ON ? defineSecret('CF_SFU_APP_SECRET') : null
const CF_TURN_KEY_ID = TURN_ON ? defineSecret('CF_TURN_KEY_ID') : null
const CF_TURN_TOKEN = TURN_ON ? defineSecret('CF_TURN_TOKEN') : null
const BOUND = [CF_SFU_APP_ID, CF_SFU_APP_SECRET, CF_TURN_KEY_ID, CF_TURN_TOKEN].filter(Boolean)
const bindSecrets = () => (BOUND.length ? { secrets: BOUND } : {})
const secretValue = (param) => (param ? param.value() || '' : '')

/** The Cloudflare config, or null when voice is off or not configured. */
function voiceConfig(env = process.env) {
  if (!flag(env.VOICE_ENABLED)) return null
  const appId = secretValue(CF_SFU_APP_ID)
  const secret = secretValue(CF_SFU_APP_SECRET)
  if (!appId || !secret) return null
  return { appId, secret, turnKeyId: secretValue(CF_TURN_KEY_ID), turnToken: secretValue(CF_TURN_TOKEN) }
}

// ---- Cloudflare SFU API (injectable for tests) --------------------------------

function makeCf({ appId, secret, turnKeyId = '', turnToken = '' }, fetchImpl = fetch) {
  const call = async (method, path, body, token = secret, signal) => {
    const res = await fetchImpl(`${CF_BASE}${path}`, {
      method,
      signal,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok || json.errorCode) {
      const err = new Error(`cloudflare ${method} ${path.replace(/[A-Za-z0-9_-]{20,}/g, '…')} ${res.status} ${json.errorCode || ''}`)
      err.status = res.status
      err.code = json.errorCode
      throw err
    }
    return json
  }
  const app = `/apps/${appId}`
  return {
    newSession: () => call('POST', `${app}/sessions/new`),
    pushTrack: (sessionId, sdp, mid, trackName) => call('POST', `${app}/sessions/${sessionId}/tracks/new`, {
      sessionDescription: { type: 'offer', sdp },
      tracks: [{ location: 'local', mid, trackName }],
    }),
    pullTracks: (sessionId, remotes) => call('POST', `${app}/sessions/${sessionId}/tracks/new`, {
      tracks: remotes.map(r => ({ location: 'remote', sessionId: r.sessionId, trackName: r.trackName })),
    }),
    renegotiate: (sessionId, sdp) => call('PUT', `${app}/sessions/${sessionId}/renegotiate`, {
      sessionDescription: { type: 'answer', sdp },
    }),
    closeTracks: (sessionId, mids, signal) => call('PUT', `${app}/sessions/${sessionId}/tracks/close`, {
      tracks: mids.map(mid => ({ mid })),
      force: true,
    }, secret, signal),
    iceServers: async () => {
      if (!turnKeyId || !turnToken) return DEFAULT_ICE
      const res = await call('POST', `/turn/keys/${turnKeyId}/credentials/generate-ice-servers`, { ttl: TURN_TTL_S }, turnToken)
      return Array.isArray(res.iceServers) && res.iceServers.length ? res.iceServers : DEFAULT_ICE
    },
  }
}

// ---- The proxy ------------------------------------------------------------------

const OPS = ['ice', 'join', 'pull', 'renegotiate', 'close', 'leave', 'camOn', 'camOff']
const GAME_ID = /^[A-Z0-9]{4,12}$/
const ATTEMPT = /^[a-z0-9]{4,24}$/
const MID = /^[A-Za-z0-9_-]{1,16}$/

// Per-instance call budget per uid (best effort: instances do not share it).
const calls = new Map()

/**
 * Reads the blocks between `uid` and each of `others`, both ways, and returns
 * `blocked(a, b)`. Fails closed: a pair that was not read counts as blocked.
 */
async function readBlocks(db, uid, others) {
  const pairs = others.flatMap(u => [[uid, u], [u, uid]])
  const rows = await Promise.all(pairs.map(([a, b]) => db.ref(`blocks/${a}/${b}`).get().then(s => [`${a}>${b}`, s.exists()])))
  const clear = new Set(rows.filter(([, on]) => !on).map(([pair]) => pair))
  return (a, b) => !clear.has(`${a}>${b}`)
}

/**
 * Closes `mids` in `sessionId`, and throws unless the SFU says all are closed.
 * It reports a failed track inside a 200, and a track it does not report may
 * still be open; close_track_error means the track was already closed.
 */
async function closeForGood(cf, sessionId, mids, signal) {
  const res = await cf.closeTracks(sessionId, mids, signal)
  const closed = new Set((res?.tracks || []).filter(t => !t.errorCode || t.errorCode === 'close_track_error').map(t => t.mid))
  if (!mids.every(mid => closed.has(mid))) throw new Error('voice close refused')
}

/** The mids of every voice and camera a session record says it pulled. */
const savedMids = (session) => [...Object.values(session?.pulls || {}), ...Object.values(session?.vpulls || {})].map(p => p?.mid).filter(Boolean)

/**
 * Puts `next` (a session record, or null) in place of the player's record in
 * `gameId`. The pulls of the session it replaces move to `ended` in the same
 * write, which starts voiceOnLeave: the server closes them itself, and does
 * not count on the app to have done it.
 */
async function replaceSession({ db, gameId, uid, next }) {
  await db.ref(`voiceSessions/${gameId}/${uid}`).transaction((was) => {
    const mids = savedMids(was)
    return { ...next, ended: { ...was?.ended, ...(was?.sessionId && mids.length ? { [was.sessionId]: mids } : {}) } }
  })
}

/**
 * Saves a player's new session and ends the one they had, here or in another
 * room: a player has one session, in the room voiceUsers names. The session is
 * saved before voiceUsers moves, so that of two joins at once, the one that
 * moves voiceUsers on always finds the other's session to end.
 */
async function startSession({ db, gameId, uid, session }) {
  await replaceSession({ db, gameId, uid, next: session })
  let was = null
  await db.ref(`voiceUsers/${uid}`).transaction((user) => {
    was = user?.gameId || null
    return { gameId }
  })
  if (was && was !== gameId) await replaceSession({ db, gameId: was, uid, next: null })
}

/**
 * Saves what `sessionId` pulled in the player's record. False when the player
 * left or joined again meanwhile: the record is then not this session's.
 */
async function savePulls({ db, gameId, uid, sessionId, pulled }) {
  const { snapshot } = await db.ref(`voiceSessions/${gameId}/${uid}`).transaction((was) => {
    if (was?.sessionId !== sessionId) return was
    const of = (kind) => Object.fromEntries(pulled.filter(t => t.kind === kind).map(t => [t.uid, { mid: t.mid }]))
    return { ...was, pulls: { ...was.pulls, ...of('audio') }, vpulls: { ...was.vpulls, ...of('video') } }
  })
  return snapshot.val()?.sessionId === sessionId
}

/**
 * One voiceSfu request. `db` (admin Database), `cf` (makeCf) and `now` are
 * injected so the whole flow is unit-tested against fakes.
 */
async function handleVoice({ uid, data, db, cf, now = Date.now(), date = new Date(now) }) {
  if (!uid) throw new HttpsError('unauthenticated', 'sign-in-required')
  const op = data?.op
  const gameId = data?.gameId
  if (!OPS.includes(op) || typeof gameId !== 'string' || !GAME_ID.test(gameId)) throw new HttpsError('invalid-argument', 'bad-request')
  const budget = core.rateAllow(calls.get(uid), now)
  calls.set(uid, budget.history)
  if (!budget.ok) throw new HttpsError('resource-exhausted', 'rate-limited')

  const mineRef = db.ref(`voiceSessions/${gameId}/${uid}`)
  if (op === 'leave') {
    // voiceUsers first: a session that a join saves in between is then ended
    // here too, and never outlives its room in voiceUsers.
    await db.ref(`voiceUsers/${uid}`).transaction(user => (user?.gameId === gameId ? null : user))
    await replaceSession({ db, gameId, uid, next: null })
    return { ok: true }
  }

  const [roomSnap, birthSnap] = await Promise.all([db.ref(`games/${gameId}`).get(), db.ref(`ageGate/${uid}/year`).get()])
  const refusal = core.voiceAccess({ room: roomSnap.val(), uid, birthYear: birthSnap.val() ?? null, now: date })
  if (refusal) throw new HttpsError(refusal === 'room-not-found' ? 'not-found' : 'permission-denied', refusal)
  const room = roomSnap.val()

  if (op === 'ice') return { iceServers: await cf.iceServers() }

  const attempt = data?.attempt
  if (typeof attempt !== 'string' || !ATTEMPT.test(attempt)) throw new HttpsError('invalid-argument', 'bad-request')

  if (op === 'join' && data.listen === true) {
    // Listen only (mic denied or declined): a session with nothing published,
    // so it can pull others but nobody can pull it.
    const { sessionId } = await cf.newSession()
    await startSession({ db, gameId, uid, session: { sessionId, attempt, at: now, listen: true } })
    return { sdp: null }
  }

  if (op === 'join') {
    const { sdp, mid } = data
    if (!core.isAudioOnlyOffer(sdp) || typeof mid !== 'string' || !MID.test(mid)) throw new HttpsError('invalid-argument', 'bad-offer')
    const { sessionId } = await cf.newSession()
    const trackName = `mic-${attempt}`
    const res = await cf.pushTrack(sessionId, sdp, mid, trackName)
    await startSession({ db, gameId, uid, session: { sessionId, trackName, mid, attempt, at: now } })
    return { sdp: res.sessionDescription?.sdp || null }
  }

  // A pull needs everyone's session, the caller's included, so it reads the
  // room's node once instead of the caller's record and then the whole room.
  const published = op === 'pull' ? (await db.ref(`voiceSessions/${gameId}`).get()).val() || {} : null
  const mine = published ? published[uid] : (await mineRef.get()).val()
  if (!mine?.sessionId || mine.attempt !== attempt) throw new HttpsError('failed-precondition', 'stale-attempt')

  if (op === 'renegotiate') {
    if (typeof data.sdp !== 'string' || data.sdp.length > core.MAX_OFFER_SDP || !data.sdp.startsWith('v=0')) throw new HttpsError('invalid-argument', 'bad-offer')
    await cf.renegotiate(mine.sessionId, data.sdp)
    return { ok: true }
  }

  if (op === 'close') {
    const uids = Array.isArray(data.uids) ? data.uids.filter(u => typeof u === 'string').slice(0, 8) : []
    const videoUids = Array.isArray(data.videoUids) ? data.videoUids.filter(u => typeof u === 'string').slice(0, 8) : []
    const mids = [
      ...uids.map(u => mine.pulls?.[u]?.mid),
      ...videoUids.map(u => mine.vpulls?.[u]?.mid),
    ].filter(Boolean)
    if (mids.length) {
      // A video track whose sender already stopped is gone on the SFU; that must
      // not keep the records (or the audio close) from being cleared.
      try { await cf.closeTracks(mine.sessionId, mids) } catch (e) { if (!videoUids.length) throw e; logger.warn('voice close failed', { error: e?.message }) }
    }
    const updates = {}
    for (const u of uids) updates[`voiceSessions/${gameId}/${uid}/pulls/${u}`] = null
    for (const u of videoUids) updates[`voiceSessions/${gameId}/${uid}/vpulls/${u}`] = null
    if (uids.length || videoUids.length) await db.ref().update(updates)
    return { ok: true }
  }

  if (op === 'camOn') {
    const camRefusal = core.cameraAccess({ room, uid, birthYear: birthSnap.val() ?? null, now: date })
    if (camRefusal) throw new HttpsError('permission-denied', camRefusal)
    const { sdp, mid } = data
    if (!core.isCameraOffer(sdp) || typeof mid !== 'string' || !MID.test(mid)) throw new HttpsError('invalid-argument', 'bad-offer')
    if (mine.cam?.mid) {
      try { await cf.closeTracks(mine.sessionId, [mine.cam.mid]) } catch (e) { logger.warn('voice cam close failed', { error: e?.message }) }
    }
    const trackName = `cam-${attempt}-${now.toString(36)}`
    const res = await cf.pushTrack(mine.sessionId, sdp, mid, trackName)
    await db.ref().update({ [`voiceSessions/${gameId}/${uid}/cam`]: { trackName, mid, at: now } })
    return { sdp: res.sessionDescription?.sdp || null }
  }

  if (op === 'camOff') {
    if (mine.cam?.mid) {
      try { await cf.closeTracks(mine.sessionId, [mine.cam.mid]) } catch (e) { logger.warn('voice cam close failed', { error: e?.message }) }
    }
    await db.ref().update({ [`voiceSessions/${gameId}/${uid}/cam`]: null })
    return { ok: true }
  }

  // op === 'pull': by uid; the server resolves each uid's track itself. Audio
  // from `uids`, video (friends first) from `videoUids`.
  const members = new Set(core.voiceMembers(room).map(m => m.uid))
  const membersIn = (list) => [...new Set(Array.isArray(list) ? list : [])].filter(u => u !== uid && members.has(u))
  const requested = membersIn(data.uids)
  const requestedVideo = membersIn(data.videoUids)
  const candidates = [...new Set([...requested, ...requestedVideo])]
  const [blocked, friendSnaps, everyoneSnaps] = await Promise.all([
    readBlocks(db, uid, candidates),
    Promise.all(requestedVideo.map(u => db.ref(`friends/${u}/${uid}`).get().then(s => [u, s.exists()]))),
    Promise.all(requestedVideo.map(u => db.ref(`voice/${gameId}/${u}/camAll`).get().then(s => [u, s.val() === true]))),
  ])
  const allowed = core.allowedPulls({
    room, me: uid, requested, published, blocked,
  }).filter(u => !mine.pulls?.[u])

  let allowedVideo = []
  if (requestedVideo.length) {
    const friends = new Set(friendSnaps.filter(([, on]) => on).map(([u]) => u))
    const everyone = new Set(everyoneSnaps.filter(([, on]) => on).map(([u]) => u))
    allowedVideo = core.allowedVideoPulls({
      room, me: uid, requested: requestedVideo, sessions: published, blocked,
      isFriend: (owner) => friends.has(owner), showsEveryone: (owner) => everyone.has(owner),
    }).filter(u => !mine.vpulls?.[u])
  }
  if (!allowed.length && !allowedVideo.length) return { sdp: null, tracks: [] }

  const remotes = [
    ...allowed.map(u => ({ uid: u, kind: 'audio', sessionId: published[u].sessionId, trackName: published[u].trackName })),
    ...allowedVideo.map(u => ({ uid: u, kind: 'video', sessionId: published[u].sessionId, trackName: published[u].cam.trackName })),
  ]
  const res = await cf.pullTracks(mine.sessionId, remotes)
  const byTrack = new Map(remotes.map(r => [r.trackName, r]))
  const pulled = []
  for (const t of res.tracks || []) {
    const r = byTrack.get(t.trackName)
    if (!r || t.error || !t.mid) continue
    pulled.push({ uid: r.uid, mid: t.mid, kind: r.kind })
  }
  // The offer goes back even when no track is left: the SFU takes no other
  // change to this session until the client has answered it.
  const sdp = res.requiresImmediateRenegotiation ? res.sessionDescription?.sdp || null : null
  if (!pulled.length) return { sdp, tracks: [] }

  const saved = await savePulls({ db, gameId, uid, sessionId: mine.sessionId, pulled })
  // voiceOnBlock and voiceOnRemove can only close a pull that is already saved,
  // so blocks and removals are read again here. The save must stay first: a
  // block or removal is then either seen by this read or comes late enough for
  // its trigger to find the pull.
  const [blockedNow, removedSnap] = await Promise.all([
    readBlocks(db, uid, [...new Set(pulled.map(t => t.uid))]),
    db.ref(`games/${gameId}/removed`).get(),
  ])
  const removed = removedSnap.val() || {}
  const isCut = (t) => !saved || removed[uid] || removed[t.uid] || blockedNow(uid, t.uid) || blockedNow(t.uid, uid)
  const cut = pulled.filter(isCut)
  if (cut.length) {
    // A close that fails has to fail the pull, so that the offer is never
    // handed out.
    await closeForGood(cf, mine.sessionId, cut.map(t => t.mid))
    // Path by path: a removed caller's record may hold older pulls that
    // voiceOnRemove has yet to close.
    if (saved) await db.ref().update(Object.fromEntries(cut.map(t => [`voiceSessions/${gameId}/${uid}/${t.kind === 'video' ? 'vpulls' : 'pulls'}/${t.uid}`, null])))
  }
  if (removed[uid]) throw new HttpsError('permission-denied', 'removed')
  if (!saved) throw new HttpsError('failed-precondition', 'stale-attempt')
  return { sdp, tracks: pulled.filter(t => !isCut(t)) }
}

/** One try at closing `mids`: true once none of them can be playing. */
async function tryClose(cf, sessionId, mids) {
  if (!mids.length) return true
  try {
    await closeForGood(cf, sessionId, mids, AbortSignal.timeout(CLOSE_TRY_MS))
    return true
  } catch (e) {
    // The SFU has no live connection for this session any more. Its error codes
    // page gives session_error that meaning, except with 425: still connecting.
    if (e?.status === 410 || (e?.code === 'session_error' && e.status !== 425)) return true
    logger.warn('voice close failed', { error: e?.message })
    return false
  }
}

/**
 * Closes the saved pulls `find` returns, [{ sessionId, mids, forget }], and
 * applies each one's `forget` update once it is closed. What fails stays saved
 * and is tried again after each of CLOSE_WAITS_S, then given up and forgotten.
 * `find(retry)` reads the database afresh on every try, because players leave,
 * rejoin and unblock in between. Returns how many it closed.
 */
async function closeSavedPulls({ find, db, cf, wait }) {
  let closed = 0
  for (let i = 0; ; i++) {
    const pulls = await find(i > 0)
    // Together, so that a try never takes longer than CLOSE_TRY_MS.
    const done = await Promise.all(pulls.map(p => tryClose(cf, p.sessionId, p.mids)))
    const last = i === CLOSE_WAITS_S.length
    const over = pulls.filter((_, n) => done[n] || last)
    if (over.length) await db.ref().update(Object.assign({}, ...over.map(p => p.forget)))
    const open = done.filter(ok => !ok).length
    closed += done.length - open
    if (open && last) logger.error('voice close given up', { pulls: open, tries: i + 1 })
    if (!open || last) return closed
    await wait(CLOSE_WAITS_S[i] * 1000)
  }
}

/**
 * Stop audio between `a` and `b` (`a` blocked `b`): close each one's pull of
 * the other on the SFU and forget it.
 */
async function closePullsBetween({ a, b, db, cf, wait = sleep }) {
  const [ga, gb] = await Promise.all([db.ref(`voiceUsers/${a}/gameId`).get(), db.ref(`voiceUsers/${b}/gameId`).get()])
  const gameId = ga.val()
  if (!gameId || gameId !== gb.val()) return 0
  const find = async (retry) => {
    // Unblocked since: the two may hear each other again.
    if (retry && !(await db.ref(`blocks/${a}/${b}`).get()).exists()) return []
    const pulls = await Promise.all([[a, b], [b, a]].map(async ([puller, target]) => {
      const at = `voiceSessions/${gameId}/${puller}`
      const s = (await db.ref(at).get()).val()
      return {
        sessionId: s?.sessionId,
        mids: [s?.pulls?.[target]?.mid, s?.vpulls?.[target]?.mid].filter(Boolean),
        forget: { [`${at}/pulls/${target}`]: null, [`${at}/vpulls/${target}`]: null },
      }
    }))
    return pulls.filter(p => p.sessionId && p.mids.length)
  }
  return closeSavedPulls({ find, db, cf, wait })
}

/**
 * A member removed from the party leaves voice: everyone's pull of them and
 * their own pulls of everyone are closed, and their session record is dropped.
 * The room's `removed` list already keeps them from pulling again, so the
 * record can stay while a failed close is tried again.
 */
async function dropFromVoice({ gameId, uid, db, cf, wait = sleep }) {
  const user = (await db.ref(`voiceUsers/${uid}/gameId`).get()).val()
  await db.ref().update({
    [`voice/${gameId}/${uid}`]: null,
    ...(user === gameId ? { [`voiceUsers/${uid}`]: null } : {}),
  })
  const find = async () => {
    const all = (await db.ref(`voiceSessions/${gameId}`).get()).val() || {}
    return Object.entries(all).map(([puller, s]) => {
      const at = `voiceSessions/${gameId}/${puller}`
      const own = puller === uid
      const mids = savedMids(own ? s : { pulls: [s.pulls?.[uid]], vpulls: [s.vpulls?.[uid]] })
      return {
        own,
        sessionId: s.sessionId,
        mids: s.sessionId ? mids : [],
        forget: own ? { [at]: null } : { [`${at}/pulls/${uid}`]: null, [`${at}/vpulls/${uid}`]: null },
      }
    }).filter(p => p.own || p.mids.length)
  }
  await closeSavedPulls({ find, db, cf, wait })
}

/**
 * Closes what a player's ended session pulled. Nothing makes such a pull wanted
 * again, so unlike a block or a removal it reads nothing between the tries.
 */
async function closeEndedSession({ gameId, uid, sessionId, mids, db, cf, wait = sleep }) {
  const pulls = [{ sessionId, mids, forget: { [`voiceSessions/${gameId}/${uid}/ended/${sessionId}`]: null } }]
  return closeSavedPulls({ find: async () => pulls, db, cf, wait })
}

function liveCf() {
  const config = voiceConfig()
  return config ? makeCf(config) : null
}

exports.voiceSfu = onCall({ ...bindSecrets(), maxInstances: 10 }, async (request) => {
  const cf = liveCf()
  if (!cf) throw new HttpsError('failed-precondition', 'voice-not-configured')
  try {
    return await handleVoice({ uid: request.auth?.uid, data: request.data, db: getDatabase(), cf })
  } catch (e) {
    if (e instanceof HttpsError) throw e
    logger.warn('voiceSfu failed', { op: request.data?.op, error: e?.message })
    throw new HttpsError('unavailable', 'sfu-error')
  }
})

exports.voiceOnBlock = onValueCreated({ ref: 'blocks/{uid}/{blocked}', ...bindSecrets(), maxInstances: 5, timeoutSeconds: CLOSE_TRIGGER_S }, async (event) => {
  const cf = liveCf()
  if (!cf) return null
  await closePullsBetween({ a: event.params.uid, b: event.params.blocked, db: getDatabase(), cf }).catch(e => logger.warn('voiceOnBlock', { error: e?.message }))
  return null
})

exports.voiceOnRemove = onValueCreated({ ref: 'games/{gameId}/removed/{uid}', ...bindSecrets(), maxInstances: 5, timeoutSeconds: CLOSE_TRIGGER_S }, async (event) => {
  const cf = liveCf()
  if (!cf) return null
  await dropFromVoice({ gameId: event.params.gameId, uid: event.params.uid, db: getDatabase(), cf }).catch(e => logger.warn('voiceOnRemove', { error: e?.message }))
  return null
})

exports.voiceOnLeave = onValueCreated({ ref: 'voiceSessions/{gameId}/{uid}/ended/{sessionId}', ...bindSecrets(), maxInstances: 5, timeoutSeconds: CLOSE_TRIGGER_S }, async (event) => {
  const cf = liveCf()
  if (!cf) return null
  await closeEndedSession({ ...event.params, mids: event.data.val(), db: getDatabase(), cf }).catch(e => logger.warn('voiceOnLeave', { error: e?.message }))
  return null
})

exports._test = { deployFlag, handleVoice, closePullsBetween, dropFromVoice, closeEndedSession, makeCf, voiceConfig, calls }
