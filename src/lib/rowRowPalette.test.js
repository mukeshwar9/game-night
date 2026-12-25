import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  MIN_HULL_GAP, MIN_HULL_WATER, MIN_STRIPE_CONTRAST, MIN_WATER_LAND,
  contrast, css, dist, readRiverTokens, riverMaterials,
} from './rowRowPalette'

const cssSrc = readFileSync(new URL('../index.css', import.meta.url), 'utf8')
const themeSrc = readFileSync(new URL('./theme.js', import.meta.url), 'utf8')
const themeIds = [...themeSrc.matchAll(/\{ id: '([a-z0-9-]+)',\s*label:/g)].map((m) => m[1])

/** One theme's tokens from src/index.css, falling back to :root (MIDNIGHT) like the browser. */
function tokensOf(id) {
  const root = cssSrc.slice(0, cssSrc.indexOf('[data-theme="phosphor"] {'))
  const block = id === 'midnight' ? '' : (cssSrc.match(new RegExp(`\\[data-theme="${id}"\\] \\{([\\s\\S]*?)\\n\\}`)) || ['', ''])[1]
  const get = (k) => {
    const re = new RegExp(`--c-${k}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)`)
    const m = block.match(re) || root.match(re)
    return m ? `${m[1]} ${m[2]} ${m[3]}` : ''
  }
  return readRiverTokens({ getPropertyValue: (name) => get(name.replace('--c-', '')) })
}

describe('rowRowPalette', () => {
  it('knows every theme in the app', () => {
    expect(themeIds.length).toBeGreaterThan(20)
    expect(themeIds).toContain('matcha')
  })

  it('MATCHA: a pale blue river between green banks', () => {
    const p = riverMaterials(tokensOf('matcha'))
    expect(p.water).toEqual([215, 232, 242])
    expect(p.land).toEqual([220, 238, 205])
    expect(p.isDark).toBe(false)
    expect(p.stripe).toEqual(tokensOf('matcha').danger) // red-and-white hazard stripes, in the theme's danger red
  })

  for (const id of themeIds) {
    it(`${id}: water differs from land, stripes read on the water, 8 distinct hulls`, () => {
      const p = riverMaterials(tokensOf(id))
      expect(dist(p.water, p.land)).toBeGreaterThanOrEqual(MIN_WATER_LAND)
      expect(contrast(p.stripe, p.water)).toBeGreaterThanOrEqual(MIN_STRIPE_CONTRAST)
      expect(dist(p.stripe, p.stripeAlt)).toBeGreaterThan(40)
      expect(p.hulls).toHaveLength(8)
      for (let i = 0; i < 8; i++) {
        expect(dist(p.hulls[i], p.water), `hull ${i} on water`).toBeGreaterThanOrEqual(MIN_HULL_WATER)
        for (let j = i + 1; j < 8; j++) expect(dist(p.hulls[i], p.hulls[j]), `hulls ${i} ${j}`).toBeGreaterThanOrEqual(MIN_HULL_GAP)
      }
      for (const c of [p.water, p.land, p.stripe, ...p.hulls]) {
        for (const v of c) { expect(Number.isInteger(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(255) }
      }
    })
  }

  it('reads tokens from a style source and falls back for missing ones', () => {
    const t = readRiverTokens({ getPropertyValue: (n) => (n === '--c-p1' ? ' 1 2 3 ' : '') })
    expect(t.p1).toEqual([1, 2, 3])
    expect(t['tint-p4']).toEqual([215, 232, 242])
  })

  it('writes canvas colours', () => {
    expect(css([1, 2, 3])).toBe('rgb(1,2,3)')
    expect(css([1, 2, 3], 0.5)).toBe('rgba(1,2,3,0.5)')
  })
})
