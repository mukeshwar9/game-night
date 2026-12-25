// Intent: AIR HOCKEY and PUCK RUSH can be played on a phone held sideways,
// where their tables lie on their side, and answer as before everywhere else.
import { describe, it, expect } from 'vitest'
import { isTurned, pointOnCourt, stepOnCourt } from './turnedCourtLogic'
import { COURT_W, COURT_H } from './airhockeyLogic'

// The AIR HOCKEY table in browser windows the size of a Pixel 4a, upright and on its side.
const UPRIGHT = { left: 34, top: 147, width: 323, height: 484.5 }
const SIDEWAYS = { left: 223.5, top: 64, width: 354, height: 236 }
const at = (rect, right, down) => pointOnCourt(rect, rect.left + right * rect.width, rect.top + down * rect.height, COURT_W, COURT_H)

describe('pointOnCourt', () => {
  it('reads an upright table straight', () => {
    expect(isTurned(UPRIGHT)).toBe(false)
    expect(at(UPRIGHT, 0, 0)).toEqual({ x: 0, y: 0 })
    expect(at(UPRIGHT, 0.25, 1)).toEqual({ x: 0.25, y: 1.5 })
  })

  it('finds the bottom end at the left of a table on its side, and its left edge at the top', () => {
    expect(isTurned(SIDEWAYS)).toBe(true)
    expect(at(SIDEWAYS, 0, 0)).toEqual({ x: 0, y: 1.5 })
    expect(at(SIDEWAYS, 1, 0)).toEqual({ x: 0, y: 0 })
    expect(at(SIDEWAYS, 0, 0.25)).toEqual({ x: 0.25, y: 1.5 })
  })
})

describe('stepOnCourt', () => {
  it('keeps the arrow keys pointing the way the mallet moves on the screen', () => {
    expect(stepOnCourt(false, 1, 0)).toEqual({ x: 1, y: 0 })
    expect(stepOnCourt(false, 0, -1)).toEqual({ x: 0, y: -1 })
    // On its side: right runs toward the far goal (y 0), up toward the court's left edge (x 0).
    expect(stepOnCourt(true, 1, 0)).toEqual({ x: 0, y: -1 })
    expect(stepOnCourt(true, 0, -1)).toEqual({ x: -1, y: -0 })
  })
})
