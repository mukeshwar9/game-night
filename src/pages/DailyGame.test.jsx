import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import DailyGame from './DailyGame'

// Hoisted: sounds.js reads localStorage while it is imported.
vi.hoisted(() => {
  // The best of 15 was scored on the puzzle of UTC Friday, 25 December.
  const saved = { 'gn-daily-2026-12-25': '{"best":15,"at":1798196400000}' }
  globalThis.localStorage = { getItem: (key) => saved[key] ?? null }
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

// Bug: just after midnight in India the page was dated SAT 26 DEC while the
// box marked as today read F. The puzzle still changes at midnight UTC, so the
// box holds Friday's score until then and is empty right after.
it.each([
  ['India, before the puzzle changes', 'Asia/Kolkata', '2026-12-25T20:08:00Z', '26', 'S', '2026-12-26: 15'],
  ['India, after the puzzle changes', 'Asia/Kolkata', '2026-12-26T07:30:00Z', '26', 'S', '2026-12-26'],
  ['Los Angeles, before the puzzle changes', 'America/Los_Angeles', '2026-12-25T20:08:00Z', '25', 'F', '2026-12-25: 15'],
  ['Los Angeles, after the puzzle changes', 'America/Los_Angeles', '2026-12-26T01:00:00Z', '25', 'F', '2026-12-25'],
])('dates the page and the box marked as today alike: %s', (_, zone, instant, dayOfMonth, initial, box) => {
  vi.stubEnv('TZ', zone)
  vi.useFakeTimers({ now: new Date(instant) })

  const html = renderToStaticMarkup(<DailyGame />)
  const [, date] = html.match(/>([^<]+) · #\d+</)
  const [, title, letter] = html.match(/aria-current="date".*?title="([^"]+)".*?<p[^>]*>(.)</)

  expect(date).toContain(dayOfMonth)
  expect(letter).toBe(initial)
  expect(title).toBe(box)
})
