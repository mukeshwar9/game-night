import { describe, expect, it } from 'vitest'
import {
  CATEGORY_TRACK, DEFAULT_MUSIC_VOLUME, chordTones, hz, midi, normalizeMusicVolume, parseHits, parseLine,
  ENGINE_RETRY_MS, FESTIVE_TRACK, blockLabel, isResultsTrack, engineRetryDelay, musicStatus, resolveMusicOn, roomMusicScene, trackForScene, volumeToGain,
} from './musicLogic'
import { GAME_CATEGORIES } from './games'
import TRACKS from './musicTracks'

describe('note parsing', () => {
  it('maps note names to MIDI and Hz', () => {
    expect(midi('A4')).toBe(69)
    expect(midi('C4')).toBe(60)
    expect(midi('F#5')).toBe(78)
    expect(midi('Bb3')).toBe(58)
    expect(midi('H2')).toBeNull()
    expect(hz(69)).toBe(440)
    expect(hz(81)).toBeCloseTo(880)
  })

  it('parses a line into one entry per step with held lengths', () => {
    expect(parseLine('C5 - - . E5 . G5 -')).toEqual([
      { m: 72, len: 3 }, null, null, null, { m: 76, len: 1 }, null, { m: 79, len: 2 }, null,
    ])
  })

  it('a hold after a rest holds nothing', () => {
    expect(parseLine('C5 . - D5')).toEqual([{ m: 72, len: 1 }, null, null, { m: 74, len: 1 }])
  })

  it('rejects a bad note', () => {
    expect(() => parseLine('C5 X9')).toThrow()
  })

  it('parses drum hits', () => {
    expect(parseHits('x.o. ..x.')).toEqual([1, 0, 0.55, 0, 0, 0, 1, 0])
  })

  it('builds chord tones', () => {
    expect(chordTones('C')).toEqual([48, 52, 55])
    expect(chordTones('Am7', 4)).toEqual([69, 72, 76, 79])
    expect(chordTones('G6')).toEqual([55, 59, 62, 64])
    expect(() => chordTones('Cdim')).toThrow()
  })
})

describe('trackForScene', () => {
  it('plays the lobby loop on menus, theme-flavoured for synthwave and the grid', () => {
    expect(trackForScene('lobby')).toBe('coin')
    expect(trackForScene(undefined, { theme: 'matcha' })).toBe('coin')
    expect(trackForScene('lobby', { theme: 'synthwave' })).toBe('neon')
    expect(trackForScene('lobby', { theme: 'grid' })).toBe('neon')
    expect(trackForScene('lobby', { theme: 'shoreline' })).toBe('shore')
    // In a game SHORELINE still plays the game's own track.
    expect(trackForScene('game', { category: 'board', theme: 'shoreline' })).toBe('think')
  })

  it('waiting rooms get the lounge loop', () => {
    expect(trackForScene('wait', { theme: 'synthwave' })).toBe('wait')
  })

  it('in game, picks by category, with a registry override winning', () => {
    expect(trackForScene('game', { category: 'board' })).toBe('think')
    expect(trackForScene('game', { category: 'word' })).toBe('think')
    expect(trackForScene('game', { category: 'reflex' })).toBe('turbo')
    expect(trackForScene('game', { category: 'party' })).toBe('party')
    expect(trackForScene('game', { category: 'reflex', music: 'neon' })).toBe('neon')
    expect(trackForScene('game', {})).toBe('think')
  })

  it('results play the high-score loop, then hand back to the lobby', () => {
    expect(trackForScene('results')).toBe('score')
    expect(trackForScene('results', { resultsDone: true })).toBe('coin')
    expect(trackForScene('results', { resultsDone: true, theme: 'synthwave' })).toBe('neon')
  })

  it('every registry category and every scene maps to a real track', () => {
    for (const { id } of GAME_CATEGORIES) {
      expect(CATEGORY_TRACK[id], id).toBeDefined()
      expect(TRACKS[trackForScene('game', { category: id })]).toBeDefined()
    }
    for (const scene of ['lobby', 'wait', 'results']) {
      expect(TRACKS[trackForScene(scene)]).toBeDefined()
      expect(TRACKS[trackForScene(scene, { theme: 'synthwave', resultsDone: true })]).toBeDefined()
    }
  })
})

describe('roomMusicScene', () => {
  it('follows the room status', () => {
    expect(roomMusicScene(null)).toBeNull()
    expect(roomMusicScene({ status: 'waiting' })).toBe('wait')
    expect(roomMusicScene({ status: 'playing' })).toBe('game')
    expect(roomMusicScene({ status: 'finished' })).toBe('results')
  })
})

describe('preferences', () => {
  it('music defaults on and only the music choice turns it off (not the SFX mute)', () => {
    expect(resolveMusicOn(null)).toBe(true)
    expect(resolveMusicOn('on')).toBe(true)
    expect(resolveMusicOn('off')).toBe(false)
  })

  it('musicStatus ranks off, blocked, failed, then whether the context is running', () => {
    const base = { on: true, blocked: [], failed: false, running: true }
    expect(musicStatus(base)).toBe('playing')
    expect(musicStatus({ ...base, running: false })).toBe('needs-tap')
    expect(musicStatus({ ...base, failed: true, running: false })).toBe('failed')
    expect(musicStatus({ ...base, blocked: ['voice'], failed: true })).toBe('blocked')
    expect(musicStatus({ ...base, on: false, blocked: ['voice'] })).toBe('off')
  })

  it('names blockers for the player', () => {
    expect(blockLabel(['voice'])).toBe('VOICE CHAT')
    expect(blockLabel(['videoCall', 'voice'])).toBe('VIDEO CALL LAYOUT + VOICE CHAT')
    expect(blockLabel(['other'])).toBe('OTHER')
  })

  it('backs off between engine retries, then gives up', () => {
    expect(engineRetryDelay(0)).toBe(ENGINE_RETRY_MS[0])
    expect(ENGINE_RETRY_MS.every((ms, i) => i === 0 || ms > ENGINE_RETRY_MS[i - 1])).toBe(true)
    expect(engineRetryDelay(ENGINE_RETRY_MS.length)).toBeNull()
  })

  it('normalizes a stored volume', () => {
    expect(normalizeMusicVolume(null)).toBe(DEFAULT_MUSIC_VOLUME)
    expect(normalizeMusicVolume('')).toBe(DEFAULT_MUSIC_VOLUME)
    expect(normalizeMusicVolume('abc')).toBe(DEFAULT_MUSIC_VOLUME)
    expect(normalizeMusicVolume('0')).toBe(0)
    expect(normalizeMusicVolume('0.25')).toBe(0.25)
    expect(normalizeMusicVolume(7)).toBe(1)
    expect(normalizeMusicVolume(-1)).toBe(0)
  })

  it('maps volume to gain on a squared curve', () => {
    expect(volumeToGain(0)).toBe(0)
    expect(volumeToGain(0.5)).toBe(0.25)
    expect(volumeToGain(1)).toBe(1)
  })
})

describe('festive loops', () => {
  it('re-skin each of the six regular slots, and every target is a real loop', () => {
    expect(Object.keys(FESTIVE_TRACK).sort()).toEqual(['coin', 'party', 'score', 'think', 'turbo', 'wait'])
    for (const [from, to] of Object.entries(FESTIVE_TRACK)) {
      expect(TRACKS[from], from).toBeDefined()
      expect(TRACKS[to], to).toBeDefined()
    }
  })

  it('plays the festive loop for every screen when festive is on', () => {
    expect(trackForScene('lobby', { festive: true })).toBe('jingle')
    expect(trackForScene('wait', { festive: true })).toBe('hearth')
    expect(trackForScene('results', { festive: true })).toBe('wish')
    expect(trackForScene('results', { festive: true, resultsDone: true })).toBe('jingle')
    expect(trackForScene('game', { festive: true, category: 'board' })).toBe('sugar')
    expect(trackForScene('game', { festive: true, category: 'word' })).toBe('sugar')
    expect(trackForScene('game', { festive: true, category: 'reflex' })).toBe('bells')
    expect(trackForScene('game', { festive: true, category: 'party' })).toBe('deck')
  })

  it('covers every game category and keeps today\'s loops when festive is off', () => {
    for (const cat of Object.keys(CATEGORY_TRACK)) {
      expect(TRACKS[trackForScene('game', { festive: true, category: cat })].festive, cat).toBe(true)
      expect(trackForScene('game', { category: cat })).toBe(CATEGORY_TRACK[cat])
    }
    expect(trackForScene('lobby')).toBe('coin')
  })

  it('leaves the theme lobby loops and a game\'s own music override alone', () => {
    expect(trackForScene('lobby', { festive: true, theme: 'synthwave' })).toBe('neon')
    expect(trackForScene('lobby', { festive: true, theme: 'shoreline' })).toBe('shore')
    expect(trackForScene('game', { festive: true, music: 'neon' })).toBe('neon')
  })

  it('knows both results loops', () => {
    expect(isResultsTrack('score')).toBe(true)
    expect(isResultsTrack('wish')).toBe(true)
    expect(isResultsTrack('jingle')).toBe(false)
    expect(isResultsTrack(null)).toBe(false)
  })
})
