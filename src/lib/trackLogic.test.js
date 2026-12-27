import { describe, it, expect } from 'vitest'
import {
  DIAGNOSTIC_EVENTS, EVENTS, EVENT_NAMES, SENTRY_IGNORE_ERRORS, buildEvent, doNotTrack, durationSeconds, isIgnoredError,
  normalizeMode, posthogOptions, scrubSentryEvent, sentryEnvironment, trackingAllowed,
} from './trackLogic'

describe('event catalogue', () => {
  it('has every starter event, snake_case', () => {
    for (const name of [
      'app_opened', 'game_selected', 'game_started', 'game_finished', 'room_created', 'invite_shared',
      'room_joined', 'sign_in_started', 'sign_in_completed', 'arrows_level_cleared', 'theme_changed', 'error_shown', 'realtime_net',
    ]) expect(EVENT_NAMES).toContain(name)
    for (const name of EVENT_NAMES) expect(name).toMatch(/^[a-z]+(_[a-z]+)*$/)
  })

  it('keeps property sets small', () => {
    for (const [name, schema] of Object.entries(EVENTS)) {
      if (DIAGNOSTIC_EVENTS.includes(name)) continue
      expect(Object.keys(schema).length).toBeLessThanOrEqual(4)
    }
  })

  it('lets the lag report carry numbers and coarse families only', () => {
    const e = buildEvent('realtime_net', {
      game: 'stickyfingers', side: 'guest', rtt_ms: 81.4, ice: 'srflx', play_s: 60, fps_p50: 59.6, fps_p5: 41,
      long_tasks: 3, gap_p95_ms: 52, reorders: 0, browser: 'safari', os: 'ios', peer_browser: 'chrome', peer_os: 'android',
      uid: 'abc', gameId: 'ROOM1', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)',
    })
    expect(e.props.rtt_ms).toBe(81)
    expect(e.props.os).toBe('ios')
    expect(Object.keys(e.props)).not.toContain('uid')
    expect(Object.keys(e.props)).not.toContain('gameId')
    expect(Object.keys(e.props)).not.toContain('userAgent')
  })
})

describe('buildEvent', () => {
  it('returns null for an unknown event, including inherited names', () => {
    expect(buildEvent('nope', {})).toBeNull()
    expect(buildEvent('constructor', {})).toBeNull()
    expect(buildEvent('__proto__', {})).toBeNull()
  })

  it('keeps the allowed, well-typed properties', () => {
    expect(buildEvent('game_finished', { game: 'tictactoe', mode: 'solo', result: 'win', duration_s: 41.6 }))
      .toEqual({ name: 'game_finished', props: { game: 'tictactoe', mode: 'solo', result: 'win', duration_s: 42 } })
  })

  it('drops properties outside the schema (no name, chat or room id can ride along)', () => {
    const e = buildEvent('room_created', { game: 'pong', mode: 'online', visibility: 'private', name: 'Sam', chat: 'hi', gameId: 'ABC123', email: 'a@b.c' })
    expect(Object.keys(e.props).sort()).toEqual(['game', 'mode', 'visibility'])
  })

  it('drops wrong types and free text', () => {
    const e = buildEvent('arrows_level_cleared', { level: '3', stars: NaN, kind: 'hello world, this is a sentence' })
    expect(e.props).toEqual({})
    expect(buildEvent('game_started', { game: 42, mode: '' }).props).toEqual({})
  })

  it('floors negative numbers and caps string length', () => {
    expect(buildEvent('game_finished', { duration_s: -5 }).props.duration_s).toBe(0)
    expect(buildEvent('theme_changed', { theme: 'a'.repeat(100) }).props.theme).toHaveLength(40)
  })

  it('carries booleans only as booleans', () => {
    expect(buildEvent('app_opened', { platform: 'ios', first_open: true }).props).toEqual({ platform: 'ios', first_open: true })
    expect(buildEvent('app_opened', { first_open: 'yes' }).props).toEqual({})
  })
})

describe('modes and durations', () => {
  it('maps the in-house mode to the product mode', () => {
    expect(normalizeMode('multi')).toBe('online')
    expect(normalizeMode('multi', true)).toBe('party')
    expect(normalizeMode('solo')).toBe('solo')
    expect(normalizeMode('local')).toBe('local')
    expect(normalizeMode('weird')).toBe('online')
  })

  it('computes whole seconds, never negative', () => {
    expect(durationSeconds(1000, 4600)).toBe(4)
    expect(durationSeconds(undefined, 4600)).toBeUndefined()
    expect(durationSeconds(5000, 1000)).toBeUndefined()
  })
})

describe('opt-out', () => {
  it('needs a key, no DNT and no opt-out flag', () => {
    expect(trackingAllowed({ key: '' })).toBe(false)
    expect(trackingAllowed({ key: 'phc_x' })).toBe(true)
    expect(trackingAllowed({ key: 'phc_x', dnt: true })).toBe(false)
    expect(trackingAllowed({ key: 'phc_x', flag: '0' })).toBe(false)
    expect(trackingAllowed({ key: 'phc_x', flag: '1' })).toBe(true)
  })

  it('reads Do Not Track and Global Privacy Control', () => {
    expect(doNotTrack({ doNotTrack: '1' })).toBe(true)
    expect(doNotTrack({ doNotTrack: 'yes' })).toBe(true)
    expect(doNotTrack({ msDoNotTrack: '1' })).toBe(true)
    expect(doNotTrack({}, { doNotTrack: '1' })).toBe(true)
    expect(doNotTrack({ globalPrivacyControl: true })).toBe(true)
    expect(doNotTrack({ doNotTrack: '0' })).toBe(false)
    expect(doNotTrack(null, null)).toBe(false)
  })
})

describe('sentry', () => {
  it('names the environment web, ios or android', () => {
    expect(sentryEnvironment(null)).toBe('web')
    expect(sentryEnvironment(undefined)).toBe('web')
    expect(sentryEnvironment('ios')).toBe('ios')
    expect(sentryEnvironment('android')).toBe('android')
  })

  it('scrubs the user to the uid and strips request details', () => {
    const out = scrubSentryEvent({
      message: 'boom',
      user: { id: 'u1', email: 'a@b.c', username: 'Sam', ip_address: '1.2.3.4' },
      request: { url: 'https://x.web.app/game/ABC?invite=secret#h', cookies: { a: 'b' }, headers: { cookie: 'c' } },
    })
    expect(out.user).toEqual({ id: 'u1' })
    expect(out.request).toEqual({ url: 'https://x.web.app/game/ABC' })
    expect(out.message).toBe('boom')
  })

  it('drops the user when there is no uid', () => {
    expect(scrubSentryEvent({ user: { email: 'a@b.c' } }).user).toBeUndefined()
  })

  it('ignores known noise', () => {
    const hit = (msg) => SENTRY_IGNORE_ERRORS.some(p => (p instanceof RegExp ? p.test(msg) : p === msg))
    expect(hit('Script error.')).toBe(true)
    expect(hit('ResizeObserver loop completed with undelivered notifications.')).toBe(true)
    expect(hit('TypeError: x is undefined')).toBe(false)
  })

  it('matches thrown values against the same list (isIgnoredError)', () => {
    expect(isIgnoredError('Script error.')).toBe(true)
    expect(isIgnoredError(new Error('ResizeObserver loop limit exceeded'))).toBe(true)
    expect(isIgnoredError(Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' }))).toBe(true)
    expect(isIgnoredError(new TypeError('x is undefined'))).toBe(false)
    expect(isIgnoredError(undefined)).toBe(false)
    expect(isIgnoredError({ message: 'Non-Error promise rejection captured with value: x' })).toBe(true)
  })
})

describe('posthogOptions', () => {
  const o = posthogOptions({ host: 'https://eu.i.posthog.com' })

  it('sends only explicit events', () => {
    expect(o.capture_pageview).toBe(false)
    expect(o.capture_heatmaps).toBe(false)
    expect(o.person_profiles).toBe('identified_only')
  })

  it('blocks the chat log in replay', () => {
    expect(o.session_recording.blockSelector).toBe('.ph-no-capture')
  })

  it('uses the given host, US by default', () => {
    expect(o.api_host).toBe('https://eu.i.posthog.com')
    expect(posthogOptions({}).api_host).toBe('https://us.i.posthog.com')
  })
})
