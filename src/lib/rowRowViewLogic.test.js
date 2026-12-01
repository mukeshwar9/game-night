import { describe, expect, it } from 'vitest'
import {
  BOTTOM_CHIP_CLEARANCE, autoStage, describeRival, easeRow, layoutFor, markersFor, rowY, standings, tapSide, visibleRowRange,
} from './rowRowViewLogic'

const PHONE = { t: 47, b: 34, l: 0, r: 0 }
const SIDEWAYS = { t: 0, b: 21, l: 47, r: 47 }
const boat = (id, row, side = 'L', extra = {}) => ({ id, row, side, chops: Math.floor(row), ...extra })

describe('layoutFor', () => {
  it('shows at least 11 rows ahead upright, 9 on its side, 11 on a TV and a small phone', () => {
    expect(layoutFor(390, 844, PHONE).rowsAhead).toBeGreaterThanOrEqual(11)
    expect(layoutFor(844, 390, SIDEWAYS).rowsAhead).toBeGreaterThanOrEqual(9)
    expect(layoutFor(1920, 1080, { t: 28, b: 28, l: 48, r: 48 }).rowsAhead).toBeGreaterThanOrEqual(11)
    expect(layoutFor(360, 640, { t: 24, b: 0 }).rowsAhead).toBeGreaterThanOrEqual(11)
  })

  it('matches the measured unit sizes', () => {
    expect(layoutFor(390, 844, PHONE).u).toBe(56)
    expect(layoutFor(844, 390, SIDEWAYS).u).toBe(34)
    expect(layoutFor(1920, 1080).u).toBe(80)
  })

  it('safe insets move the HUD and the chips, not the water', () => {
    const bare = layoutFor(390, 844)
    const safe = layoutFor(390, 844, PHONE)
    expect(safe.u).toBe(bare.u)
    expect(safe.half).toBe(bare.half)
    expect(safe.cx).toBe(bare.cx)
    expect(safe.hudTop).toBe(bare.hudTop + 47)
    expect(safe.topChipY).toBe(bare.topChipY + 47)
    expect(safe.bottomChipY).toBe(bare.bottomChipY - 34)
    // The bottom chip's lower edge clears the gesture bar by 22 px.
    expect(safe.bottomChipY + 14 * safe.k).toBeLessThanOrEqual(844 - 34 - BOTTOM_CHIP_CLEARANCE + 0.01)
    const side = layoutFor(844, 390, SIDEWAYS)
    expect(side.hudLeft).toBe(47 + 10)
    expect(side.hudRight).toBe(844 - 47 - 10)
  })

  it('clamps the river on a narrow phone and widens the extras on wide screens', () => {
    const narrow = layoutFor(360, 800)
    expect(narrow.half).toBeLessThanOrEqual(360 / 2 - 14)
    expect(layoutFor(390, 844).standings).toBe(false)
    expect(layoutFor(844, 390).standings).toBe(true)
    expect(layoutFor(844, 390).clockRight).toBe(true)
    expect(layoutFor(1920, 1080).stripNames).toBe(true)
  })

  it('maps rows to the screen and lists the rows in view', () => {
    const L = layoutFor(390, 844, PHONE)
    expect(rowY(L, 10, 10)).toBe(L.anchor)
    expect(rowY(L, 11, 10)).toBe(L.anchor - L.u)
    const { from, to } = visibleRowRange(L, 20)
    expect(from).toBeLessThanOrEqual(20 - 2)
    expect(to).toBeGreaterThanOrEqual(20 + 11)
    expect(visibleRowRange(L, 0).from).toBe(0)
  })
})

describe('input and staging', () => {
  it('a tap left of the middle is a left stroke', () => {
    expect(tapSide(10, 390)).toBe('L')
    expect(tapSide(194, 390)).toBe('L')
    expect(tapSide(195, 390)).toBe('R')
    expect(tapSide(389, 390)).toBe('R')
  })

  it('goes full screen on phones only', () => {
    expect(autoStage({ coarse: true, w: 390, h: 844 })).toBe(true)
    expect(autoStage({ coarse: true, w: 844, h: 390 })).toBe(true)
    expect(autoStage({ coarse: true, w: 1024, h: 1366 })).toBe(false)
    expect(autoStage({ coarse: false, w: 390, h: 844 })).toBe(false)
  })
})

describe('markersFor', () => {
  const L = layoutFor(390, 844, PHONE)

  it('draws a rival inside the window on the map, and one outside as a chip on the right edge', () => {
    const m = markersFor([boat('me', 10), boat('near', 14, 'R'), boat('far', 40), boat('back', 2)], 'me', L)
    expect(m.boats.map((b) => b.id)).toEqual(['near'])
    const far = m.chips.find((c) => c.id === 'far')
    expect(far).toMatchObject({ edge: 'top', gap: 30 })
    expect(m.chips.find((c) => c.id === 'back')).toMatchObject({ edge: 'bottom', gap: 8 })
  })

  it('grows a chip as the gap closes, and pulses it when close', () => {
    const at = (row) => markersFor([boat('me', 0), boat('r', row)], 'me', L).chips[0]
    const far = at(L.rowsAhead + 20)
    const close = at(L.rowsAhead + 2)
    expect(close.scale).toBeGreaterThan(far.scale)
    expect(close.alpha).toBeGreaterThan(far.alpha)
    expect(close.pulse).toBe(true)
    expect(far.pulse).toBe(false)
    expect(at(L.rowsAhead + 60).scale).toBeCloseTo(0.72)
    // It fades out while the boat slides onto the map.
    expect(at(L.rowsAhead + 0.45).alpha).toBeLessThan(close.alpha)
  })

  it('7 rivals off one edge on a phone: 3 chips and "+4"', () => {
    const racers = [boat('me', 0), ...Array.from({ length: 7 }, (_, i) => boat(`r${i}`, 30 + i))]
    const chips = markersFor(racers, 'me', L).chips
    expect(chips).toHaveLength(4)
    expect(chips.slice(0, 3).map((c) => c.id)).toEqual(['r0', 'r1', 'r2'])
    expect(chips[3]).toMatchObject({ id: '+', more: 4 })
    // On its side, up to 7 per edge.
    expect(markersFor(racers, 'me', layoutFor(844, 390, SIDEWAYS)).chips).toHaveLength(7)
  })

  it('three boats on one spot: two boats and "+1"', () => {
    const m = markersFor([boat('me', 0), boat('a', 6, 'R'), boat('b', 6.1, 'R'), boat('c', 5.9, 'R')], 'me', L)
    expect(m.boats).toHaveLength(2)
    expect(m.badges).toEqual([{ row: 6, side: 'R', n: 1 }])
  })

  it('a rival on your spot is faded and moved toward the bank', () => {
    const m = markersFor([boat('me', 5, 'L'), boat('twin', 5, 'L')], 'me', L)
    expect(m.boats[0]).toMatchObject({ id: 'twin', alpha: 0.55 })
    expect(m.boats[0].dx).toBeCloseTo(-0.5 * L.u)
  })

  it('tags only the 3 nearest rivals upright, all of them on its side', () => {
    const racers = [boat('me', 5), ...[1, 2, 3, 4, 6].map((d, i) => boat(`r${i}`, 5 + d, i % 2 ? 'L' : 'R'))]
    expect(markersFor(racers, 'me', L).boats.filter((b) => b.tag)).toHaveLength(3)
    expect(markersFor(racers, 'me', layoutFor(1920, 1080)).boats.filter((b) => b.tag)).toHaveLength(5)
  })
})

describe('rivals over the network', () => {
  it('eases toward the report and never moves backward', () => {
    expect(easeRow(5, 6, 100)).toBeGreaterThan(5)
    expect(easeRow(5, 6, 100)).toBeLessThan(6)
    expect(easeRow(5, 6, 10_000)).toBeCloseTo(6)
    expect(easeRow(8, 6, 100)).toBe(8)
    expect(easeRow(undefined, 6, 16)).toBe(6)
  })

  it('ranks the river and describes a rival for screen readers', () => {
    expect(standings([{ id: 'a', chops: 3, bonks: 1 }, { id: 'b', chops: 3, bonks: 0 }, { id: 'c', chops: 9 }]).map((r) => r.id)).toEqual(['c', 'b', 'a'])
    expect(describeRival({ name: 'Bob', chops: 2 }, { chops: 5 }, false)).toBe('Bob, 3 lengths behind, off screen')
    expect(describeRival({ name: 'Ann', chops: 6 }, { chops: 5 }, true)).toBe('Ann, 1 length ahead, on screen')
    expect(describeRival({ name: 'Cy', chops: 5 }, { chops: 5 }, true)).toBe('Cy, level, on screen')
  })
})
