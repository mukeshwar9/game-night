import { describe, expect, it } from 'vitest'
import {
  POWER_BANDS, POINTER_LEN, POP_MS, RING_OUTER, bandPop, pointerTip, powerBand, powerLabel, ringArc, AIM_ZONE_TOP, startsAim, fullPullPx, pullAngle, shotPower } from './minigolfAimLogic'

describe('power bands', () => {
  it('splits power into SOFT / MEDIUM / FIRM / MAX at 35, 65 and 85%', () => {
    expect(POWER_BANDS.map(b => b.label)).toEqual(['SOFT', 'MEDIUM', 'FIRM', 'MAX'])
    expect(powerBand(0).label).toBe('SOFT')
    expect(powerBand(0.3499).label).toBe('SOFT')
    expect(powerBand(0.35).label).toBe('MEDIUM')
    expect(powerBand(0.6499).label).toBe('MEDIUM')
    expect(powerBand(0.65).label).toBe('FIRM')
    expect(powerBand(0.85).label).toBe('MAX')
    expect(powerBand(1).label).toBe('MAX')
    expect(powerBand(1.4).label).toBe('MAX')
  })

  it('bands tile 0..1 with no gaps, each with its own theme token', () => {
    for (let i = 1; i < POWER_BANDS.length; i++) expect(POWER_BANDS[i].from).toBe(POWER_BANDS[i - 1].to)
    expect(POWER_BANDS[0].from).toBe(0)
    expect(POWER_BANDS.at(-1).to).toBe(1)
    expect(new Set(POWER_BANDS.map(b => b.token)).size).toBe(4)
  })

  it('always shows the word with the number', () => {
    expect(powerLabel(0.2)).toBe('SOFT 20%')
    expect(powerLabel(0.524)).toBe('MEDIUM 52%')
    expect(powerLabel(1)).toBe('MAX 100%')
  })
})

describe('ring geometry', () => {
  it('fills clockwise from the shot direction, in proportion to power', () => {
    expect(ringArc(1.2, 0.5)).toEqual({ start: 1.2, sweep: Math.PI })
    expect(ringArc(0, 1).sweep).toBeCloseTo(Math.PI * 2, 12)
    expect(ringArc(0, 0).sweep).toBeGreaterThan(0) // a sliver at the start of a pull
    expect(ringArc(0, 3).sweep).toBeCloseTo(Math.PI * 2, 12)
  })

  it('the pointer has one fixed length, whatever the power or direction', () => {
    const len = (a) => Math.hypot(pointerTip(a).x, pointerTip(a).y)
    for (const a of [0, 1, 2.5, -2, 4]) expect(len(a)).toBeCloseTo(RING_OUTER + POINTER_LEN, 12)
    // Nothing is drawn more than one ball-width (2 radii) past the ball's edge.
    expect(RING_OUTER + POINTER_LEN).toBeLessThanOrEqual(1 + 2)
    expect(pointerTip(0).x).toBeGreaterThan(0)
    expect(pointerTip(Math.PI / 2).y).toBeGreaterThan(0)
  })
})

describe('band pop', () => {
  it('is exactly 1 at rest and after the pop, larger in between', () => {
    expect(bandPop(0)).toBe(1)
    expect(bandPop(POP_MS)).toBe(1)
    expect(bandPop(10000)).toBe(1)
    expect(bandPop(NaN)).toBe(1)
    expect(bandPop(POP_MS / 3)).toBeGreaterThan(1)
    expect(bandPop(POP_MS / 3)).toBeLessThan(1.12)
  })
})

// Intent: "A drag starting in the lower part of the screen aims; higher up it
// looks around", and finer soft putts at speed = MAX × pull^1.3.
describe('the gesture', () => {
  it('aims from the lower part of the view and looks from above it', () => {
    expect(startsAim(600 * AIM_ZONE_TOP - 1, 600)).toBe(false)
    expect(startsAim(500, 600)).toBe(true)
  })
  it('makes a full pull 30% of the view, held to a thumb’s reach', () => {
    expect(fullPullPx(600)).toBe(180)
    expect(fullPullPx(200)).toBe(110)
    expect(fullPullPx(2000)).toBe(260)
  })
  it('shoots along the camera for a straight pull down, and away from a sideways pull', () => {
    expect(pullAngle(0, 80, -Math.PI / 2)).toBeCloseTo(-Math.PI / 2, 9)
    // Pull down and to the left: the ball goes up and to the right.
    expect(Math.cos(pullAngle(-40, 80, -Math.PI / 2))).toBeGreaterThan(0)
  })
  it('gives soft pulls less speed than their length, and a full pull all of it', () => {
    expect(shotPower(1)).toBe(1)
    expect(shotPower(0)).toBe(0)
    expect(shotPower(0.25)).toBeCloseTo(0.1649, 4)
    expect(shotPower(0.5)).toBeCloseTo(0.4061, 4)
  })
})
