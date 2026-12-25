// The planner CI uses to split the end-to-end specs across runners
// (scripts/e2e-shards.mjs, .github/workflows/ci.yml).
import { describe, expect, it } from 'vitest'
import { UNTIMED_SECONDS, listSpecs, planShards, readTimings, timingsFromLog } from '../../scripts/e2e-shards.mjs'

describe('planShards', () => {
  it('puts every spec on disk in exactly one part, for any number of parts', () => {
    const specs = listSpecs()
    expect(specs.length).toBeGreaterThan(50)
    for (const count of [1, 2, 6, 11]) {
      const planned = planShards(specs, readTimings(), count).flatMap(p => p.specs)
      expect(planned.sort()).toEqual(specs)
    }
  })

  it('still runs a spec nobody has timed, and ignores a timing whose spec is gone', () => {
    const parts = planShards(['a.spec.js', 'new.spec.js'], { 'a.spec.js': 5, 'gone.spec.js': 500 }, 2)
    expect(parts).toEqual([
      { seconds: UNTIMED_SECONDS, specs: ['new.spec.js'] },
      { seconds: 5, specs: ['a.spec.js'] },
    ])
  })

  it('gives the same plan whatever order the specs are listed in', () => {
    const specs = listSpecs()
    expect(planShards([...specs].reverse(), readTimings(), 6)).toEqual(planShards(specs, readTimings(), 6))
  })

  it('keeps the parts even: the fullest is within one spec of the emptiest', () => {
    const timings = readTimings()
    const parts = planShards(listSpecs(), timings, 6).map(p => p.seconds)
    expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(Math.max(...Object.values(timings)))
  })
})

describe('timingsFromLog', () => {
  it('adds up passes, leaves out failed attempts and counts skipped specs as free', () => {
    const log = [
      'Browser tests\tx\t2026-12-25T06:48:01Z   ✓    2 [chromium] › tests/e2e/pig.spec.js:14:1 › holds (2.5s)',
      '  ✓    3 [chromium] › tests/e2e/pig.spec.js:39:1 › rolls › twice (500ms)',
      '  ✘    4 [chromium] › tests/e2e/race.spec.js:9:1 › a race (1.0m)',
      '  ✓    5 [chromium] › tests/e2e/race.spec.js:9:1 › a race (retry #1) (1.5m)',
      '  -    6 [chromium] › tests/e2e/crates.spec.js:26:1 › needs another build',
      '  390 passed (18.6m)',
    ].join('\n')
    expect(timingsFromLog(log)).toEqual({ 'pig.spec.js': 3, 'race.spec.js': 90, 'crates.spec.js': 0 })
  })
})
