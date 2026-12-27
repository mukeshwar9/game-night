// Intent: the second player sees the clock and effects the host sent. The loop
// stamps `q` and `st` on every snapshot, so a game field of either name is lost.
import { describe, expect, it } from 'vitest'
import { stampSnapshot } from './netLogic'
import * as sumo from '../sumoLogic'
import * as fender from '../fenderLogic'
import * as puckrush from '../puckrushLogic'

// Nine seconds into a round, the loop's clock reading in ms and its frame number.
const stamped = (snapshot) => stampSnapshot(snapshot, 270, 9000)

describe('a game snapshot once the loop has stamped it', () => {
  it('keeps SUMO\'s round clock in seconds', () => {
    const sim = { ...sumo.createState(), t: 9 }
    expect(stamped(sumo.encodeSnapshot(sim)).clock).toBe(9)
  })

  it('keeps FENDER BENDER\'s round clock in seconds', () => {
    const sim = { ...fender.createState({ players: 2, seed: 1 }), t: 9 }
    expect(fender.decodeSnapshot(stamped(fender.encodeSnapshot(sim)), 2).t).toBe(9)
  })

  it('keeps PUCK RUSH\'s count of the flings the guest has had applied', () => {
    const sim = puckrush.createState()
    sim.seq.O = 3
    expect(stamped(puckrush.encodeSnapshot(sim)).ack).toBe(3)
  })
})
