import { afterEach, describe, expect, it, vi } from 'vitest'
import { getFestiveSeats, seatsFromTiles, setFestiveSeats, subscribeFestiveSeats } from './festiveSeats'

afterEach(() => setFestiveSeats(null))

describe('seatsFromTiles', () => {
  it('keeps seated players, caps names at eight capitals, and drops invite tiles', () => {
    const tiles = [
      { seat: 1, uid: 'a', name: 'Maya' },
      { seat: 2, uid: 'b', name: 'Bartholomew' },
      { seat: 3, uid: null, invite: true },
      { seat: 4, uid: '', name: 'ghost' },
    ]
    expect(seatsFromTiles(tiles)).toEqual([{ seat: 1, name: 'MAYA' }, { seat: 2, name: 'BARTHOLO' }])
  })

  it('ignores seats outside 1 to 4', () => {
    expect(seatsFromTiles([{ seat: 5, uid: 'x', name: 'Eve' }])).toEqual([])
  })
})

describe('the store', () => {
  it('notifies once per real change and not for an equal list', () => {
    const fn = vi.fn()
    const off = subscribeFestiveSeats(fn)
    setFestiveSeats([{ seat: 1, name: 'A' }])
    setFestiveSeats([{ seat: 1, name: 'A' }])
    expect(fn).toHaveBeenCalledTimes(1)
    expect(getFestiveSeats()).toEqual([{ seat: 1, name: 'A' }])
    setFestiveSeats(null)
    expect(fn).toHaveBeenCalledTimes(2)
    off()
    setFestiveSeats([{ seat: 2, name: 'B' }])
    expect(fn).toHaveBeenCalledTimes(2)
  })
})
