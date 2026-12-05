// @ts-check
// Festive sound: the Christmas music loops and cue set (musicTracksXmas.js, sounds.js).
// One player switch, separate from the theme: on by default only while the Christmas
// theme is worn and Christmas is on (1 Dec to 6 Jan); a player can keep the theme and
// today's sounds, or take the festive sounds on another theme. Out of season it stops by
// itself, whatever the switch says. Nothing about it is stored in a room, so two players
// in one room can each hear their own choice. Pure: no DOM, no storage.

import { CHRISTMAS, inSeason } from './season.js'

export const FESTIVE_KEY = 'retro-festive'

/** The theme that turns festive sound on by default. */
export const FESTIVE_THEME = 'cosy-jumper'

/**
 * Is festive sound on right now?
 * @param {{ stored: string | null, theme: string | null | undefined, date?: Date, enabled?: boolean }} s
 *   `stored` is the player's own choice ('on' | 'off' | null for never chosen);
 *   `enabled` is the build flag (VITE_XMAS).
 */
export function resolveFestiveSound({ stored, theme, date = new Date(), enabled = true }) {
  if (!enabled || !inSeason(CHRISTMAS, date)) return false
  if (stored === 'on') return true
  if (stored === 'off') return false
  return theme === FESTIVE_THEME
}

/** Is the switch worth showing? Only while Christmas is on and the build offers it. @param {Date} [date] @param {boolean} [enabled] */
export function festiveSwitchOffered(date = new Date(), enabled = true) {
  return enabled && inSeason(CHRISTMAS, date)
}
