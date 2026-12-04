import { describe, expect, it } from 'vitest'
import TRACKS from './musicTracks'
import { chordTones } from './musicLogic'

// Styles the engine's playStep switch knows (musicEngine.js).
const BASS = ['oct8', 'half', 'whole', 'drive16', 'pulse8', 'bounce']
const ARP = ['up16soft', 'bell8', 'slow8', 'saw16', 'stab', 'none']
const DRUMS = ['kick', 'snare', 'hat', 'sleigh']

describe('Christmas loops', () => {
  const XMAS = ['jingle', 'hearth', 'sugar', 'bells', 'deck', 'wish']

  it('use a bar length the engine can schedule (4/4 or a 3/4 waltz)', () => {
    for (const id of XMAS) expect([12, 16], id).toContain(TRACKS[id].steps)
    expect(TRACKS.hearth.steps).toBe(12)
    expect(TRACKS.coin.steps).toBe(16)
  })

  it('name a real ambience and voice', () => {
    expect(TRACKS.hearth.ambience).toBe('hearth')
    for (const id of XMAS) expect([undefined, 'bell'], id).toContain(TRACKS[id].voice)
  })
})

describe('music tracks', () => {
  it('ships the seven loops and the six Christmas loops', () => {
    expect(Object.keys(TRACKS).sort()).toEqual([
      'bells', 'coin', 'deck', 'hearth', 'jingle', 'neon', 'party', 'score', 'sugar', 'think', 'turbo', 'wait', 'wish',
    ])
  })

  for (const [id, t] of Object.entries(TRACKS)) {
    describe(id, () => {
      it('has sane tempo, swing and styles', () => {
        expect(t.bpm).toBeGreaterThanOrEqual(60)
        expect(t.bpm).toBeLessThanOrEqual(180)
        expect(t.swing).toBeGreaterThanOrEqual(0)
        expect(t.swing).toBeLessThan(0.5)
        expect(BASS).toContain(t.bass)
        expect(ARP).toContain(t.arp)
        if (!t.wave) expect([0.125, 0.25, 0.5]).toContain(t.lead)
      })

      it('every melody bar is a whole bar of playable notes', () => {
        expect(t.lines.length).toBeGreaterThan(0)
        for (const [bar, line] of t.lines.entries()) {
          expect(line, `bar ${bar}`).toHaveLength(t.steps)
          for (const n of line) {
            if (!n) continue
            expect(n.m).toBeGreaterThanOrEqual(48)
            expect(n.m).toBeLessThanOrEqual(96)
            expect(n.len).toBeGreaterThanOrEqual(1)
          }
        }
      })

      it('melody and chords divide the loop evenly', () => {
        expect(t.bars % t.chords.length).toBe(0)
        expect(t.bars % t.lines.length).toBe(0)
        // A bar may hold several chords ('F C') that share it.
        for (const c of t.chords) for (const sym of c.split(' ')) expect(() => chordTones(sym), sym).not.toThrow()
      })

      it('drum patterns are one bar long', () => {
        for (const [kind, hits] of Object.entries(t.hits)) {
          expect(DRUMS).toContain(kind)
          expect(hits).toHaveLength(t.steps)
        }
      })

      it('loops in a reasonable time', () => {
        expect(t.seconds).toBeGreaterThan(5)
        expect(t.seconds).toBeLessThan(40)
      })
    })
  }
})
