import { describe, expect, it } from 'vitest'
import { createStartGate, isTouchInput } from './startGate'

// Intent: a round of TRON, SNAKE, SPACE DUEL or PAINT TURF waits on a still
// first frame until the players touch.
const both = { connected: true, hostReady: true, guestReady: true }

describe('start gate', () => {
  it('holds until both players have touched, then counts down once', () => {
    const gate = createStartGate(2000)
    expect(gate.next(0, { ...both, guestReady: false })).toEqual({ run: false, waiting: true, countdown: 0 })
    expect(gate.next(60_000, { ...both, hostReady: false })).toEqual({ run: false, waiting: true, countdown: 0 })
    expect(gate.next(61_000, both)).toEqual({ run: false, waiting: false, countdown: 2 })
    expect(gate.next(62_500, both)).toEqual({ run: false, waiting: false, countdown: 1 })
    expect(gate.next(63_000, both)).toEqual({ run: true, waiting: false, countdown: 0 })
  })

  it('asks again when the link drops before the first step', () => {
    const gate = createStartGate(2000)
    gate.next(0, both)
    gate.next(500, { ...both, connected: false })
    expect(gate.next(3000, { ...both, guestReady: false })).toEqual({ run: false, waiting: true, countdown: 0 })
  })

  it('counts down again after a mid-round drop without asking for a touch', () => {
    const gate = createStartGate(2000)
    gate.next(0, both)
    gate.next(2000, both)
    gate.next(9000, { connected: false, hostReady: false, guestReady: false })
    expect(gate.next(10_000, { connected: true, hostReady: false, guestReady: false }))
      .toEqual({ run: false, waiting: false, countdown: 1 })
  })

  it('does not count an idle control stick as a touch', () => {
    expect(isTouchInput({ turn: 0, thrust: 0, fire: 0 })).toBe(false)
    expect(isTouchInput({ turn: 0, thrust: 1, fire: 0 })).toBe(true)
    expect(isTouchInput('left')).toBe(true)
    expect(isTouchInput(null)).toBe(false)
  })
})
