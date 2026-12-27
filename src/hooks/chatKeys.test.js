// Intent: typing in the room chat never plays a game.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePaintControls } from './usePaintControls'
import { useTronControls } from './useTronControls'
import { useSnakeControls } from './useSnakeControls'
import { usePongControls } from './usePongControls'
import { useSpaceduelControls } from './useSpaceduelControls'
import { useAirhockeyControls } from './useAirhockeyControls'

// No DOM here, so each hook runs once with its effects applied straight away
// against a window that only keeps the listeners.
vi.mock('react', () => ({
  useRef: (current) => ({ current }),
  useEffect: (effect) => { effect() },
  useCallback: (fn) => fn,
  useMemo: (make) => make(),
}))

const listeners = {}
beforeEach(() => {
  vi.stubGlobal('window', {
    addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn) },
    removeEventListener() {},
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  for (const type of Object.keys(listeners)) delete listeners[type]
})

const chatInput = { tagName: 'INPUT', type: 'text' }
const court = { tagName: 'BODY' }
const fire = (type, key, target) => {
  const event = { key, target, preventDefault: vi.fn() }
  for (const fn of listeners[type] || []) fn(event)
  return event
}
const noElement = { current: null }

// Each game: mount its hook, and read what the keys made it do.
const GAMES = {
  'PAINT TURF': { keys: ['w', 'a', 's', 'd'], useReader: () => { const c = usePaintControls(noElement); return () => c.getDir() }, idle: null },
  TRON: { keys: ['w', 'a', 's', 'd'], useReader: () => { const c = useTronControls(noElement); return () => c.getDir() }, idle: null },
  SNAKE: { keys: ['w', 'a', 's', 'd'], useReader: () => { const c = useSnakeControls(noElement); return () => c.getDir() }, idle: null },
  PONG: { keys: ['w', 's'], useReader: () => { const c = usePongControls(noElement); return () => c.getDir(0.5) }, idle: 0 },
  'SPACE DUEL': { keys: ['a', 'd', 'w', ' ', '/'], useReader: () => { const c = useSpaceduelControls(noElement); return () => c.getInput() }, idle: { turn: 0, thrust: 0, fire: 0 } },
  'AIR HOCKEY': { keys: ['w', 'a', 's', 'd'], useReader: () => { const c = useAirhockeyControls(noElement, 'X'); return () => ({ ...c.getInput() }) }, idle: { x: expect.any(Number), y: expect.any(Number) } },
}

describe.each(Object.entries(GAMES))('%s', (name, { keys, useReader, idle }) => {
  it('leaves every letter typed into the chat box to the chat box', () => {
    const read = useReader()
    const before = read()
    for (const key of keys) {
      const event = fire('keydown', key, chatInput)
      expect(event.preventDefault, key).not.toHaveBeenCalled()
      expect(read(), key).toEqual(name === 'AIR HOCKEY' ? before : idle)
    }
  })

  it('still takes the same key pressed on the court', () => {
    const read = useReader()
    const before = read()
    fire('keydown', keys[0], court)
    expect(read()).not.toEqual(before)
  })
})

describe('AIR HOCKEY keys held through a window switch', () => {
  it('stop moving the mallet, since the keyup never arrives', () => {
    const controls = useAirhockeyControls(noElement, 'X')
    fire('keydown', 'w', court)
    const moved = { ...controls.getInput() }
    for (const fn of listeners.blur || []) fn()
    expect(controls.getInput()).toEqual(moved)
  })
})
