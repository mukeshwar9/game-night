// The festive-sound switch, read where it is needed (music.js for loops, sounds.js for
// cues, pressFeedback.js for the button tick). Rules live in festiveSoundLogic.js.

import { XMAS } from './features'
import { FESTIVE_KEY, festiveSwitchOffered, resolveFestiveSound } from './festiveSoundLogic'

const read = () => { try { return localStorage.getItem(FESTIVE_KEY) } catch { return null } }

/** Is festive sound on now: the player's choice, else the Christmas theme, and only in season. */
export function isFestiveSound() {
  const theme = typeof document !== 'undefined' ? document.documentElement?.dataset?.theme ?? null : null
  return resolveFestiveSound({ stored: read(), theme, enabled: XMAS })
}

/** The Settings switch is shown only while Christmas is on. */
export const festiveSwitchShown = () => festiveSwitchOffered(new Date(), XMAS)

/** Remember the player's own choice. @param {boolean} on */
export function setFestiveSound(on) {
  try { localStorage.setItem(FESTIVE_KEY, on ? 'on' : 'off') } catch { /* storage unavailable */ }
}
