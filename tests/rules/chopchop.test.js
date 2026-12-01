// CHOP CHOP / ROW ROW (`games/{id}/round/stats/{round}/{uid}`): each racer
// writes its own stats object: chops, bonks, streak, best, cleared and, from
// the river build on, side. Whole numbers in range, chops never goes down and
// never outruns 12 a second since the round started, and an older client's
// object without `side` still passes.
import { afterAll, afterEach, beforeAll, describe, it } from 'vitest'
import { assertFails, assertSucceeds, dbAs, partyNode, seed, rulesEnvFor } from './helpers.js'

const T = rulesEnvFor({ beforeAll, afterEach, afterAll })
const as = (uid) => dbAs(T.env, uid)
const put = (value) => seed(T.env, 'games/g1', value)
const uids = ['alice', 'bob']
const started = () => Date.now() - 10_000 // ten seconds in: up to 132 lengths allowed
const room = (stats = {}, startedAt = started()) => ({
  ...partyNode({ uids, gameType: 'chopchop', status: 'playing' }),
  round: { id: 'r1', gameType: 'chopchop', seed: 7, startedAt, endsAt: startedAt + 33_000, racers: { alice: true, bob: true }, stats: { r1: stats } },
})
const path = (id) => `games/g1/round/stats/r1/${id}`
const s = (chops, extra = {}) => ({ chops, bonks: 0, streak: chops, best: chops, cleared: -1, side: 'L', ...extra })

describe('ROW ROW stats', () => {
  it('a racer writes their own stats, side included', async () => {
    await put(room())
    await assertSucceeds(as('alice').ref(path('alice')).update(s(0)))
    await assertSucceeds(as('alice').ref(path('alice')).update(s(12, { side: 'R' })))
    await assertSucceeds(as('alice').ref(path('alice')).update(s(13, { bonks: 1, streak: 0, cleared: 13 })))
  })

  it('cannot write another racer\'s stats', async () => {
    await put(room({ bob: s(4) }))
    await assertFails(as('alice').ref(path('bob')).update(s(5)))
    await assertFails(as('alice').ref(`${path('bob')}/chops`).set(40))
    await assertFails(as('mallory').ref(path('mallory')).update(s(1)))
  })

  it('cannot lower chops', async () => {
    await put(room({ alice: s(20) }))
    await assertFails(as('alice').ref(path('alice')).update(s(19)))
    await assertSucceeds(as('alice').ref(path('alice')).update(s(20, { side: 'R' })))
  })

  it('cannot beat the speed ceiling of 12 lengths a second since the start', async () => {
    await put(room({}, Date.now() - 2000)) // two seconds in: 24 + 12 grace
    await assertSucceeds(as('alice').ref(path('alice')).update(s(30)))
    await assertFails(as('bob').ref(path('bob')).update(s(80)))
    await put(room({}, Date.now() + 60_000)) // a start in the future allows nothing past the grace
    await assertFails(as('alice').ref(path('alice')).update(s(20)))
  })

  it('takes whole numbers in range only', async () => {
    await put(room())
    await assertFails(as('alice').ref(path('alice')).update(s(3.5)))
    await assertFails(as('alice').ref(path('alice')).update(s(-1)))
    await assertFails(as('alice').ref(path('alice')).update(s(3, { bonks: 9 })))
    await assertFails(as('alice').ref(path('alice')).update(s(3, { best: 'lots' })))
    await assertFails(as('alice').ref(path('alice')).update(s(3, { cleared: 7 })))
    await assertFails(as('alice').ref(path('alice')).update(s(3, { cleared: -2 })))
  })

  it('cannot add an unknown field', async () => {
    await put(room())
    await assertFails(as('alice').ref(path('alice')).update({ ...s(3), turbo: 1 }))
    await assertFails(as('alice').ref(`${path('alice')}/turbo`).set(1))
  })

  it('side must be L or R', async () => {
    await put(room())
    await assertFails(as('alice').ref(path('alice')).update(s(3, { side: 'X' })))
    await assertFails(as('alice').ref(path('alice')).update(s(3, { side: 1 })))
  })

  it('accepts an older client\'s object without side', async () => {
    await put(room())
    const { side: _side, ...old } = s(6)
    await assertSucceeds(as('alice').ref(path('alice')).update(old))
  })

  it('a whole-room transaction still passes with stats present', async () => {
    // Alice's 300 is past today's ceiling, but unchanged data always re-validates.
    await put(room({ alice: s(300, { side: 'R' }), bob: s(4) }, Date.now() - 20_000))
    const res = await as('bob').ref('games/g1').transaction((cur) => (cur ? { ...cur, round: { ...cur.round, ready: { bob: true } } } : cur))
    if (!res.committed) throw new Error('transaction did not commit')
  })
})
