// Seasonal windows for themes and sound (docs/themes/THEMES.md "Shared contract").
// A season is { from: 'MM-DD', to: 'MM-DD' }, inclusive. `to` earlier than `from`
// wraps over New Year (Christmas runs 12-01 to 01-06). Pure: no DOM, no storage.

/** @typedef {{ from: string, to: string }} Season */

const md = (s) => {
  const [m, d] = String(s).split('-').map(Number)
  return m * 100 + d
}

/**
 * Is `date` inside `season`? A missing season is always in season (a theme
 * with no window is offered all year).
 * @param {Season | null | undefined} season
 * @param {Date} [date]
 */
export function inSeason(season, date = new Date()) {
  if (!season) return true
  const from = md(season.from)
  const to = md(season.to)
  const now = (date.getMonth() + 1) * 100 + date.getDate()
  return from <= to ? now >= from && now <= to : now >= from || now <= to
}

/**
 * The season year a date belongs to, so "Not now" can last for one season only:
 * 5 Jan 2027 is still the season that opened in December 2026.
 * @param {Season} season
 * @param {Date} [date]
 */
export function seasonYear(season, date = new Date()) {
  const wraps = md(season.from) > md(season.to)
  const now = (date.getMonth() + 1) * 100 + date.getDate()
  return wraps && now <= md(season.to) ? date.getFullYear() - 1 : date.getFullYear()
}

export const CHRISTMAS = { from: '12-01', to: '01-06' }
