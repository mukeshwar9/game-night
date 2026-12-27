// Intent (tool call wins): one command takes screenshots, so a mistyped option
// must stop before the emulators and the build start, not produce a wrong picture.
import { describe, expect, it } from 'vitest'
import { parseShotArgs } from '../../scripts/shot/options.mjs'

describe('parseShotArgs', () => {
  it('takes several paths and leaves the other options at their defaults', () => {
    expect(parseShotArgs(['/', '/games', '--theme', 'midnight'])).toMatchObject({
      paths: ['/', '/games'], theme: 'midnight', screen: 'phone', dev: false,
    })
  })

  it('takes a room with its player count', () => {
    expect(parseShotArgs(['--room', 'Connect Four', '--players', '3', '--dev'])).toMatchObject({
      room: 'Connect Four', players: 3, dev: true, paths: [],
    })
  })

  it.each([
    [[], /name a path/],
    [['games'], /starts with/],
    [['/', '--room', 'Chess'], /not both/],
    [['/', '--sreen', 'tv'], /unknown option/],
    [['/', '--screen', 'iphone'], /--screen is one of/],
    [['/', '--theme'], /needs a value/],
    [['/', '--out', '--dev'], /needs a value/],
    [['--room', 'Chess', '--players', '9'], /1 to 8/],
  ])('refuses %j', (argv, message) => {
    expect(() => parseShotArgs(argv)).toThrow(message)
  })
})
