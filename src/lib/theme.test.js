import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { THEMES, offeredThemes, pairedFont, seasonRevert, seasonalOffer, themeBackdrop, themeOffered } from './theme'
import { themeReveal } from './themeSwitch'
import { FONTS } from './font'
import { AMBIENT_TRACKS, THEME_LOBBY_TRACK } from './musicLogic'
import { AMBIENCES } from './musicAmbience'
import TRACKS from './musicTracks'

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8')

describe('THEMES registry', () => {
  // MIDNIGHT's tokens are the :root fallback; every other theme has a block.
  it('has unique ids, each with a token block in index.css', () => {
    expect(new Set(THEMES.map(t => t.id)).size).toBe(THEMES.length)
    for (const { id } of THEMES.filter(t => t.id !== 'midnight')) expect(css, id).toMatch(new RegExp(`\\[data-theme="${id}"\\]\\s*\\{`))
  })

  it('registers SHORELINE as a free theme with Fredoka and the beach backdrop', () => {
    const shoreline = THEMES.find(t => t.id === 'shoreline')
    expect(shoreline).toMatchObject({ label: 'SHORELINE', font: 'fredoka', backdrop: 'beach' })
    expect(shoreline.premium).toBeUndefined()
    expect(pairedFont('shoreline')).toBe('fredoka')
    expect(themeBackdrop('shoreline')).toBe('beach')
  })

  it('pairs only with fonts that exist and are free', () => {
    for (const t of THEMES.filter(t => t.font)) {
      const font = FONTS.find(f => f.id === t.font)
      expect(font, `${t.id} -> ${t.font}`).toBeDefined()
      expect(font.premium, `${t.id} -> ${t.font}`).toBeUndefined()
    }
  })

  it('themes without a pairing or backdrop keep the player font and plain ground', () => {
    expect(pairedFont('matcha')).toBeNull()
    expect(themeBackdrop('matcha')).toBeNull()
    expect(pairedFont('no-such-theme')).toBeNull()
  })

  it('every backdrop has its CSS and SHORELINE defines the beach tokens', () => {
    for (const t of THEMES.filter(t => t.backdrop)) expect(css).toContain(`.${t.backdrop}-backdrop {`)
    const block = css.slice(css.indexOf('[data-theme="shoreline"] {'))
    const body = block.slice(0, block.indexOf('}'))
    for (const token of ['sea', 'shallow', 'foam', 'wet', 'damp']) expect(body).toMatch(new RegExp(`--c-${token}:\\s*\\d+ \\d+ \\d+;`))
  })

  it('the beach waves and crabs stop under reduced motion', () => {
    expect(css).toContain("[data-motion='reduced'] :is(.beach-backdrop, .beach-sand) * { animation: none !important; }")
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*:root:not\(\[data-motion='full'\]\) :is\(\.beach-backdrop, \.beach-sand\) \* \{ animation: none !important; \}/)
  })
})

describe('theme lobby tracks', () => {
  it('every theme lobby track is a loop or an ambience the engine can play', () => {
    for (const [theme, id] of Object.entries(THEME_LOBBY_TRACK)) {
      expect(THEMES.some(t => t.id === theme), theme).toBe(true)
      expect(id in TRACKS || id in AMBIENCES, id).toBe(true)
    }
  })

  it('AMBIENT_TRACKS lists exactly the stand-alone engine ambiences, none clashing with a loop', () => {
    // 'hearth' is not a track: a Christmas loop names it with `ambience` and it plays under the notes.
    const underLoops = new Set(Object.values(TRACKS).map(t => t.ambience).filter(Boolean))
    expect(Object.keys(AMBIENCES).filter(id => !underLoops.has(id)).sort()).toEqual([...AMBIENT_TRACKS].sort())
    for (const id of underLoops) expect(AMBIENCES[id], id).toBeTypeOf('function')
    for (const id of AMBIENT_TRACKS) expect(TRACKS[id]).toBeUndefined()
  })
})

describe('themeReveal', () => {
  it('starts at the tapped control and covers the farthest corner', () => {
    const { x, y, r } = themeReveal({ left: 340, top: 10, width: 40, height: 30 }, 390, 844)
    expect([x, y]).toEqual([360, 25])
    expect(r).toBe(Math.ceil(Math.hypot(360, 819)))
  })

  it('covers the whole screen from the middle too', () => {
    const { r } = themeReveal({ left: 195, top: 422, width: 0, height: 0 }, 390, 844)
    expect(r).toBeGreaterThanOrEqual(Math.hypot(195, 422))
  })
})

describe('COSY JUMPER (Christmas)', () => {
  const day = (y, m, d) => new Date(y, m - 1, d, 12)
  const jumper = THEMES.find(t => t.id === 'cosy-jumper')

  it('is a free, Pixelify-paired theme with a Christmas window', () => {
    expect(jumper).toMatchObject({ label: 'COSY JUMPER', font: 'pixelify', season: { from: '12-01', to: '01-06' } })
    expect(jumper.premium).toBeUndefined()
  })

  it('is offered only inside the window', () => {
    expect(themeOffered(jumper, day(2026, 12, 4))).toBe(true)
    expect(themeOffered(jumper, day(2027, 1, 6))).toBe(true)
    expect(themeOffered(jumper, day(2027, 1, 7))).toBe(false)
    expect(offeredThemes(day(2027, 6, 1)).some(t => t.id === 'cosy-jumper')).toBe(false)
    expect(offeredThemes(day(2026, 12, 25)).some(t => t.id === 'cosy-jumper')).toBe(true)
    expect(seasonalOffer(day(2026, 12, 25))?.id).toBe('cosy-jumper')
    expect(seasonalOffer(day(2027, 3, 1))).toBeNull()
  })

  it('stays hidden when the build flag is off', () => {
    expect(themeOffered({ ...jumper, flag: false }, day(2026, 12, 25))).toBe(false)
  })

  it('sends a player back to their previous theme after the season, never during it', () => {
    const before = { theme: 'midnight', font: 'vt323' }
    expect(seasonRevert('cosy-jumper', before, day(2026, 12, 25))).toBeNull()
    expect(seasonRevert('cosy-jumper', before, day(2027, 1, 7))).toEqual({ theme: 'midnight', font: 'vt323' })
    expect(seasonRevert('cosy-jumper', null, day(2027, 1, 7))).toEqual({ theme: 'matcha', font: null })
    expect(seasonRevert('cosy-jumper', { theme: 'cosy-jumper' }, day(2027, 1, 7))).toEqual({ theme: 'matcha', font: null })
    expect(seasonRevert('midnight', before, day(2027, 1, 7))).toBeNull()
  })

  it('freezes the snow under Reduce Motion and removes it with CRT EFFECTS', () => {
    expect(css).toContain("html[data-motion='reduced'][data-theme='cosy-jumper']::before")
    expect(css).toMatch(/html:not\(\[data-motion='full'\]\)\[data-theme='cosy-jumper'\]::before/)
    expect(css).toContain("html[data-theme='cosy-jumper']:not([data-crt='off'])::before")
    // The wool and vignette ride the scanline layers, so the global CRT-off rule must still win.
    expect(css).not.toMatch(/\[data-theme='cosy-jumper'\] body::(before|after) \{ display:/)
  })

  it('paints the same window before first paint in index.html', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
    expect(html).toContain("theme === 'cosy-jumper'")
    expect(html).toMatch(/md >= 1201 \|\| md <= 106/)
  })
})
