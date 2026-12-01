import { describe, expect, it } from 'vitest'
import { COURSES, COURSE_H, COURSE_W, HOLES, coursePar, getCourse } from './minigolfCourses'
import { BUMPERS, SURFACES, pointInPoly, surfaceAt } from './minigolfPhysics'

const inside = (hole, [x, y]) => hole.bounds.some(p => pointInPoly(x, y, p))

describe('minigolf courses', () => {
  it('has fifteen uniquely named holes inside the 360×600 course space', () => {
    expect(HOLES).toHaveLength(15)
    expect(new Set(HOLES.map(h => h.id)).size).toBe(15)
    for (const h of HOLES) {
      for (const poly of [...h.bounds, ...(h.blocks || [])]) {
        expect(poly.length).toBeGreaterThanOrEqual(3)
        for (const [x, y] of poly) {
          expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(COURSE_W)
          expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(COURSE_H)
        }
      }
    }
  })

  it('puts every tee and cup on open ground (not in a block, a hazard or sand)', () => {
    for (const h of HOLES) {
      for (const pt of [h.tee, h.cup]) {
        expect(inside(h, pt), `${h.id} ${pt}`).toBe(true)
        expect((h.blocks || []).some(p => pointInPoly(pt[0], pt[1], p))).toBe(false)
        const surf = SURFACES[surfaceAt(h, pt[0], pt[1])]
        expect(surf, `${h.id} ${pt}`).toBeTruthy()
        expect(!!surf.hazard || !!surf.sand, `${h.id} ${pt}`).toBe(false)
      }
      for (const pt of h.portals || []) {
        expect(inside(h, pt.a)).toBe(true)
        expect(inside(h, pt.b)).toBe(true)
      }
    }
  })

  it('uses only known surfaces and bumper materials', () => {
    for (const h of HOLES) {
      if (h.base) expect(SURFACES[h.base], h.id).toBeTruthy()
      for (const z of h.zones || []) {
        if (z.t === 'slope') expect(z.r, h.id).toBeTruthy()
        else expect(SURFACES[z.t], `${h.id} ${z.t}`).toBeTruthy()
        expect(!!z.r !== !!z.c, h.id).toBe(true)
      }
      for (const b of h.bumpers || []) if (b[3]) expect(BUMPERS[b[3]], `${h.id} ${b[3]}`).toBeTruthy()
    }
  })

  it('front 9 is par 26, quick 3 par 8, coastal par 18; unknown ids fall back to front 9', () => {
    expect(coursePar('front9')).toBe(26)
    expect(coursePar('quick3')).toBe(8)
    expect(coursePar('coastal')).toBe(18)
    expect(getCourse('coastal').holes.map(i => HOLES[i].id)).toEqual(['boardwalk', 'dunevalley', 'tidepools', 'lighthouse', 'shipwreck', 'piersend'])
    expect(getCourse('nope')).toBe(COURSES.front9)
    expect(getCourse(null)).toBe(COURSES.front9)
  })
})
