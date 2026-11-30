import { describe, it, expect } from 'vitest'
import {
  CHAT_DRAWER_STATES, DEFAULT_CHAT_DRAWER, DRAWER_STEP_PX, DRAWER_TAP_SLOP,
  chatDrawerAfterDrag, chatDrawerOpenFromTicker, chatDrawerStops, effectiveChatDrawer,
  isFastGame, parseChatDrawer, stepChatDrawer,
} from './chatDrawerLogic'

const FAST = { fast: true }
const QUIET = { chat: false }

describe('parseChatDrawer', () => {
  it('keeps a known height and falls back to closed', () => {
    for (const s of CHAT_DRAWER_STATES) expect(parseChatDrawer(s)).toBe(s)
    expect(parseChatDrawer('weird')).toBe(DEFAULT_CHAT_DRAWER)
    expect(parseChatDrawer(null)).toBe('closed')
    expect(parseChatDrawer(3)).toBe('closed')
  })
})

describe('isFastGame', () => {
  it('is true for real-time arenas and races only', () => {
    expect(isFastGame({ realtime: true })).toBe(true)
    expect(isFastGame({ race: true })).toBe(true)
    expect(isFastGame({ focus: true })).toBe(false)
    expect(isFastGame(null)).toBe(false)
  })
})

describe('chatDrawerStops', () => {
  it('offers all three heights, two in a fast game, one without chat', () => {
    expect(chatDrawerStops()).toEqual(['closed', 'half', 'open'])
    expect(chatDrawerStops(FAST)).toEqual(['closed', 'open'])
    expect(chatDrawerStops(QUIET)).toEqual(['closed'])
    expect(chatDrawerStops({ fast: true, chat: false })).toEqual(['closed'])
  })
})

describe('effectiveChatDrawer', () => {
  it('draws the pick where the room allows it', () => {
    expect(effectiveChatDrawer('half')).toBe('half')
    expect(effectiveChatDrawer('open')).toBe('open')
  })
  it('draws half open as closed in a fast game, so the arena keeps its height', () => {
    expect(effectiveChatDrawer('half', FAST)).toBe('closed')
    expect(effectiveChatDrawer('open', FAST)).toBe('open')
  })
  it('is always closed in a room without chat', () => {
    expect(effectiveChatDrawer('open', QUIET)).toBe('closed')
  })
})

describe('stepChatDrawer', () => {
  it('moves one stop at a time and clamps at the ends', () => {
    expect(stepChatDrawer('closed', 1)).toBe('half')
    expect(stepChatDrawer('half', 1)).toBe('open')
    expect(stepChatDrawer('open', 1)).toBe('open')
    expect(stepChatDrawer('open', -1)).toBe('half')
    expect(stepChatDrawer('closed', -1)).toBe('closed')
    expect(stepChatDrawer('closed', 2)).toBe('open')
  })
  it('skips half in a fast game', () => {
    expect(stepChatDrawer('closed', 1, FAST)).toBe('open')
    expect(stepChatDrawer('open', -1, FAST)).toBe('closed')
  })
})

describe('chatDrawerAfterDrag', () => {
  it('a tap raises one stop, and from the top closes', () => {
    expect(chatDrawerAfterDrag('closed', 0)).toBe('half')
    expect(chatDrawerAfterDrag('half', DRAWER_TAP_SLOP - 1)).toBe('open')
    expect(chatDrawerAfterDrag('open', 0)).toBe('closed')
    expect(chatDrawerAfterDrag('open', 0, FAST)).toBe('closed')
    expect(chatDrawerAfterDrag('closed', 0, FAST)).toBe('open')
  })
  it('a pull up raises, a push down lowers, by one or two stops', () => {
    expect(chatDrawerAfterDrag('closed', -DRAWER_STEP_PX)).toBe('half')
    expect(chatDrawerAfterDrag('closed', -2 * DRAWER_STEP_PX)).toBe('open')
    expect(chatDrawerAfterDrag('open', DRAWER_STEP_PX)).toBe('half')
    expect(chatDrawerAfterDrag('open', 5 * DRAWER_STEP_PX)).toBe('closed')
  })
  it('a short drag that is not a tap leaves the drawer where it is', () => {
    expect(chatDrawerAfterDrag('half', -(DRAWER_STEP_PX - 1))).toBe('half')
    expect(chatDrawerAfterDrag('half', DRAWER_TAP_SLOP + 1)).toBe('half')
  })
  it('treats a missing travel as a tap', () => {
    expect(chatDrawerAfterDrag('closed', Number.NaN)).toBe('half')
  })
})

describe('chatDrawerOpenFromTicker', () => {
  it('opens half way, or fully in a fast game', () => {
    expect(chatDrawerOpenFromTicker()).toBe('half')
    expect(chatDrawerOpenFromTicker(FAST)).toBe('open')
    expect(chatDrawerOpenFromTicker(QUIET)).toBe('closed')
  })
})
