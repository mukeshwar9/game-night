// Intent (party vote): "Everyone taps one and their face lands on the card" —
// a vote and a suggestion are each the writer's own, and only people seated in
// the party cast them.
import { describe, it, beforeAll, afterEach, afterAll } from 'vitest'
import { assertFails, assertSucceeds, dbAs, partyNode, rulesEnvFor, seed } from './helpers.js'

const holder = rulesEnvFor({ beforeAll, afterEach, afterAll })
const room = (extra = {}) => partyNode({ uids: ['alice', 'bob'], gameType: 'party', extra: { partyRoom: true, ...extra } })
const deal = { cards: ['trivia', 'sketch', 'herd'] }
const at = (uid, path) => dbAs(holder.env, uid).ref(`games/ROOM01/${path}`)

describe('the party vote', () => {
  it('lets a member deal, then each person vote and suggest as themselves', async () => {
    await seed(holder.env, 'games/ROOM01', room())
    await assertSucceeds(at('alice', 'vote').set(deal))
    await assertSucceeds(at('bob', 'vote/picks/bob').set('sketch'))
    await assertSucceeds(at('bob', 'vote/extra/bob').set('fibbage'))
    await assertSucceeds(at('alice', 'vote/picks/alice').set('herd'))
  })

  it('refuses a vote or suggestion written under someone else', async () => {
    await seed(holder.env, 'games/ROOM01', room({ vote: deal }))
    await assertFails(at('alice', 'vote/picks/bob').set('herd'))
    await assertFails(at('alice', 'vote/extra/bob').set('herd'))
  })

  it('refuses people who are not in the party', async () => {
    // Someone waiting in the queue may write the room, so only the vote's own
    // check keeps their vote out; a stranger is refused the room altogether.
    const queue = { quinn: { name: 'Quinn', playerId: 'quinn', joinedAt: 3, at: 3 } }
    await seed(holder.env, 'games/ROOM01', room({ vote: deal, queue }))
    await assertFails(at('quinn', 'vote/picks/quinn').set('herd'))
    await assertFails(at('quinn', 'vote/extra/quinn').set('herd'))
    await assertFails(at('mallory', 'vote').set(deal))
  })

  it('refuses a vote node outside a party room, and unknown or oversized values', async () => {
    await seed(holder.env, 'games/ROOM01', partyNode({ uids: ['alice'] }))
    await assertFails(at('alice', 'vote').set(deal))
    await seed(holder.env, 'games/ROOM01', room({ vote: deal }))
    await assertFails(at('alice', 'vote/winner').set('alice'))
    await assertFails(at('alice', 'vote/cards/3').set('sim'))
    await assertFails(at('alice', 'vote/picks/alice').set('x'.repeat(41)))
  })

  it('keeps others’ votes valid when one member rewrites the whole room', async () => {
    const node = room({ vote: { ...deal, picks: { bob: 'sketch' }, extra: { bob: 'fibbage' } } })
    await seed(holder.env, 'games/ROOM01', node)
    await assertSucceeds(at('alice', 'lastActivityAt').parent.set({ ...node, lastActivityAt: 2 }))
  })
})
