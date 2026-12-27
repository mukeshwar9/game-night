// Intent: CHAIN REACTION's lobby picks 1 to 3 CPU players for its empty seats.
import { afterAll, afterEach, beforeAll, describe, it } from 'vitest'
import { assertFails, assertSucceeds, dbAs, partyNode, seed, rulesEnvFor } from './helpers.js'

const ALICE = 'alice'
const MALLORY = 'mallory'

const T = rulesEnvFor({ beforeAll, afterEach, afterAll })
const cpus = (uid) => dbAs(T.env, uid).ref('games/g1/crCpus')

describe('crCpus', () => {
  const lobby = () => seed(T.env, 'games/g1', partyNode({ uids: [ALICE], gameType: 'chainreaction4' }))

  it('lets a member pick up to three, or none', async () => {
    await lobby()
    await assertSucceeds(cpus(ALICE).set(1))
    await assertSucceeds(cpus(ALICE).set(3))
    await assertSucceeds(cpus(ALICE).set(null))
  })

  it('denies anything that is not 1, 2 or 3', async () => {
    await lobby()
    await assertFails(cpus(ALICE).set(0))
    await assertFails(cpus(ALICE).set(4))
    await assertFails(cpus(ALICE).set('2'))
  })

  it('denies someone outside the room', async () => {
    await lobby()
    await assertFails(cpus(MALLORY).set(2))
  })
})
