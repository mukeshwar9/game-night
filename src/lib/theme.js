import { track } from './track'
import { CHRISTMAS, inSeason } from './season'
import { XMAS } from './features'

// `tier` marks cosmetics sold as 'premium' or time-limited ('seasonal'). Those
// entries also carry `premium: true` and the `pack` that unlocks them (see
// premiumCatalog.js); the pickers lock them through isUnlocked(). Everything
// without the flag is free for good.
// `font` pairs a theme with a FONTS id that picking the theme also applies
// (the player can still change the font afterwards). `backdrop` names the
// animated scene ThemeBackdrop draws behind the menus. `season` ({ from, to },
// lib/season.js) lists a theme only inside its window: the picker and the Home
// card hide it outside, and a player still wearing it after the window goes back
// to the theme they had before (endSeasonTheme).
export const THEMES = [
  { id: 'midnight',  label: 'MIDNIGHT ARCADE' },
  { id: 'phosphor',  label: 'PHOSPHOR' },
  { id: 'amber',     label: 'AMBER CRT' },
  { id: 'synthwave', label: 'SYNTHWAVE' },
  { id: 'grid',      label: 'THE GRID' },
  { id: 'mono',      label: '1-BIT MONO' },
  { id: 'virtualboy', label: 'VIRTUAL BOY' },
  { id: 'c64',        label: 'COMMODORE 64' },
  { id: 'blueprint',  label: 'BLUEPRINT' },
  { id: 'sakura',     label: 'SAKURA' },
  { id: 'matcha',     label: 'MATCHA' },
  { id: 'matcha-strawberry', label: 'MATCHA STRAWBERRY' },
  { id: 'matcha-blueberry',  label: 'MATCHA BLUEBERRY' },
  { id: 'cotton-candy',      label: 'COTTON CANDY' },
  { id: 'arctic-frost',      label: 'ARCTIC FROST' },
  { id: 'shoreline',  label: 'SHORELINE', font: 'fredoka', backdrop: 'beach' },
  { id: 'glass',      label: 'GLASS', backdrop: 'glass' },
  { id: 'glass-night', label: 'GLASS NIGHT', backdrop: 'glass' },
  { id: 'cartridge',  label: 'CARTRIDGE' },
  { id: 'notebook',   label: 'NOTEBOOK' },
  { id: 'hicontrast', label: 'HIGH CONTRAST' },
  { id: 'fantasy',    label: 'FANTASY CONSOLE' },
  { id: 'sweetie',    label: 'SWEETIE 16' },
  { id: 'cga',        label: 'CGA' },
  { id: 'riso',       label: 'RISO PRINT' },
  { id: 'gold',       label: '24K' },
  { id: 'holo',       label: 'HOLOFOIL' },
  { id: 'carpet',     label: 'COSMIC CARPET' },
  { id: 'radar',      label: 'P7 RADAR' },
  { id: 'cosy-jumper', label: 'COSY JUMPER', font: 'pixelify', backdrop: 'christmas', season: CHRISTMAS, flag: XMAS },
  { id: 'pumpkin',    label: 'PUMPKIN NIGHT', tier: 'seasonal', premium: true, pack: 'themes-seasonal' },
  { id: 'campfire',   label: 'CAMPFIRE', tier: 'premium', premium: true, pack: 'themes-seasonal' },
]

const STORAGE_KEY = 'retro-theme'
const BEFORE_KEY = 'retro-theme-before'

/** Is `theme` offered today? Seasonal themes need their window and their build flag. */
export function themeOffered(theme, date = new Date()) {
  if (!theme) return false
  if (theme.flag === false) return false
  return inSeason(theme.season, date)
}

/** The themes the picker lists today. */
export function offeredThemes(date = new Date()) {
  return THEMES.filter(t => themeOffered(t, date))
}

/** The Christmas theme entry when it is on offer today, else null. */
export function seasonalOffer(date = new Date()) {
  return THEMES.find(t => t.season && themeOffered(t, date)) ?? null
}

/**
 * Pure: what a stored theme should become once its season has ended.
 * Returns the theme to switch to, or null when nothing changes.
 * @param {string|null} stored
 * @param {{ theme?: string, font?: string }|null} before what the player wore before the seasonal theme
 * @param {Date} [date]
 */
export function seasonRevert(stored, before, date = new Date()) {
  const current = THEMES.find(t => t.id === stored)
  if (!current?.season || themeOffered(current, date)) return null
  const back = THEMES.find(t => t.id === before?.theme && !t.season)
  return { theme: back ? back.id : 'matcha', font: back ? before?.font ?? null : null }
}

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)) } catch { return null }
}

/** The font picking `id` also applies, or null when the theme has none. */
export function pairedFont(id) {
  return THEMES.find(t => t.id === id)?.font ?? null
}

/** The animated backdrop `id` draws behind the menus, or null. */
export function themeBackdrop(id) {
  return THEMES.find(t => t.id === id)?.backdrop ?? null
}

// Retired ids fall back to the default (index.html does the same before first paint).
export function getStoredTheme() {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored && THEMES.some(t => t.id === stored)) return stored
  return 'matcha'
}

/**
 * A player's theme pick: switchTheme() from themeSwitch.js, loaded on demand
 * so the entry bundle does not carry the transition code. If the chunk cannot
 * load (offline, mid-deploy) the theme still applies, without the transition.
 * @param {string} id
 * @param {{ from?: { left: number, top: number, width: number, height: number } | null, alsoApply?: () => void }} [opts]
 */
export function pickTheme(id, opts = {}) {
  track('theme_changed', { theme: id })
  rememberBefore(id)
  import('./themeSwitch')
    .then(m => m.switchTheme(id, opts))
    .catch(() => { applyTheme(id); opts.alsoApply?.() })
}

export function applyTheme(id) {
  document.documentElement.dataset.theme = id
  localStorage.setItem(STORAGE_KEY, id)

  const channels = getComputedStyle(document.documentElement)
    .getPropertyValue('--c-cta')
  const color = `rgb(${channels.trim().split(/\s+/).join(' ')})`

  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', color)
}

/** Remember the theme and font a player leaves for a seasonal theme, so the season's end can restore them. */
export function rememberBefore(nextId) {
  try {
    const next = THEMES.find(t => t.id === nextId)
    const current = THEMES.find(t => t.id === getStoredTheme())
    if (next?.season && !current?.season) {
      localStorage.setItem(BEFORE_KEY, JSON.stringify({ theme: current?.id ?? 'matcha', font: localStorage.getItem('retro-font') }))
    }
  } catch { /* storage unavailable */ }
}

/**
 * Run once at boot: a player still on a seasonal theme after its window goes
 * back to what they wore before. Returns { from, to } for a one-line notice, or null.
 * @param {(font: string) => void} [setFont]
 */
export function endSeasonTheme(setFont, date = new Date()) {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    const revert = seasonRevert(stored, readJson(BEFORE_KEY), date)
    if (!revert) return null
    applyTheme(revert.theme)
    if (revert.font && setFont) setFont(revert.font)
    localStorage.removeItem(BEFORE_KEY)
    return { from: THEMES.find(t => t.id === stored)?.label, to: THEMES.find(t => t.id === revert.theme)?.label }
  } catch { return null }
}
