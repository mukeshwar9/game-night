// The invite screen's one-step join: a guest takes the second seat and starts
// the room in a single write (useRoomSession's claimSecondSeat). Intent: seat
// claims stay race-safe and a stranger gains no write outside taking that seat.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { assertFails, assertSucceeds, dbAs, gameNode, seed, rulesEnvFor } from './helpers.js'

const ALICE = 'alice'
const BOB = 'bob'
const CAROL = 'carol'

const T = rulesEnvFor({ beforeAll, afterEach, afterAll })
const as = (uid) => dbAs(T.env, uid)
const put = (path, value) => seed(T.env, path, value)
const stamp = () => ({ '.sv': 'timestamp' })
const seat = (uid, name = 'Guest') => ({ name, joinedAt: 2, playerId: uid })
const join = (uid, extra = {}) => ({ 'players/O': seat(uid), status: 'playing', lastActivityAt: 2, startsAt: stamp(), ...extra })
const room = async () => (await as(ALICE).ref('games/g1').get()).val()

describe('one-step join', () => {
  it('seats the guest and starts the room in one write', async () => {
    await put('games/g1', gameNode({ x: ALICE }))
    await assertSucceeds(as(BOB).ref('games/g1').update(join(BOB)))
    const after = await room()
    expect(after.players.O.playerId).toBe(BOB)
    expect(after.status).toBe('playing')
  })

  it('takes a lobby seat without starting the room', async () => {
    await put('games/g1', gameNode({ x: ALICE, extra: { lobby: true } }))
    await assertFails(as(BOB).ref('games/g1').update(join(BOB)))
    await assertSucceeds(as(BOB).ref('games/g1').update({ 'players/O': seat(BOB), lastActivityAt: 2 }))
  })

  it('opens a hangwoman round with the join, whether or not the room already holds one', async () => {
    const round = { 'round/setter': 'X', 'round/phase': 'setting', 'round/wrongCount': 0 }
    for (const existing of [undefined, { setter: 'X', phase: 'setting', wrongCount: 0 }]) {
      await put('games/g1', gameNode({ x: ALICE, extra: { gameType: 'hangwoman', board: null, ...(existing && { round: existing }) } }))
      await assertSucceeds(as(BOB).ref('games/g1').update({ 'players/O': seat(BOB), status: 'playing', lastActivityAt: 2, ...round }))
    }
  })

  it('lets exactly one of two guests in; the loser changes nothing', async () => {
    await put('games/g1', gameNode({ x: ALICE }))
    const results = await Promise.allSettled([BOB, CAROL].map(uid => as(uid).ref('games/g1').update(join(uid))))
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    const winner = results[0].status === 'fulfilled' ? BOB : CAROL
    expect((await room()).players.O.playerId).toBe(winner)
  })

  it('denies the start to a stranger who does not take the seat in the same write', async () => {
    await put('games/g1', gameNode({ x: ALICE }))
    await assertFails(as(BOB).ref('games/g1').update({ status: 'playing' }))
    await assertFails(as(BOB).ref('games/g1').update({ lastActivityAt: 2 }))
    await assertFails(as(BOB).ref('games/g1').update({ startsAt: stamp() }))
    await assertFails(as(BOB).ref('games/g1').update(join(CAROL)))
  })

  it('denies anything else riding along with the join', async () => {
    await put('games/g1', gameNode({ x: ALICE }))
    await assertFails(as(BOB).ref('games/g1').update(join(BOB, { winner: 'O' })))
    await assertFails(as(BOB).ref('games/g1').update(join(BOB, { 'scores/O': 1 })))
    await assertFails(as(BOB).ref('games/g1').update(join(BOB, { status: 'finished' })))
    await assertFails(as(BOB).ref('games/g1').update(join(BOB, { 'round/setter': 'O' })))
  })

  it('denies the join when the seat is taken, the room is locked or the guest was removed', async () => {
    await put('games/g1', gameNode({ x: ALICE, o: CAROL }))
    await assertFails(as(BOB).ref('games/g1').update(join(BOB)))
    await put('games/g1', gameNode({ x: ALICE, extra: { locked: true } }))
    await assertFails(as(BOB).ref('games/g1').update(join(BOB)))
    await put('games/g1', gameNode({ x: ALICE, extra: { kicked: { [BOB]: true } } }))
    await assertFails(as(BOB).ref('games/g1').update(join(BOB)))
  })
})
