import { useState } from 'react'
import { applyFont } from '../lib/font'
import { pairedFont, pickTheme, seasonalOffer, getStoredTheme } from '../lib/theme'
import { seasonYear } from '../lib/season'
import { setProfile } from '../lib/social'
import { syncMusic } from '../lib/music'

const DISMISS_KEY = 'gn-season-dismissed'

function read(key) {
  try { return localStorage.getItem(key) } catch { return null }
}

function takeEndedNotice() {
  try {
    const raw = sessionStorage.getItem('gn-season-ended')
    sessionStorage.removeItem('gn-season-ended')
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}

/**
 * Home card for the seasonal theme: in season it offers the theme (never
 * switches it for the player); after the season it says once that the player
 * is back on their own theme. "Not now" hides the offer for this season only.
 */
export default function SeasonCard() {
  const [offer] = useState(() => seasonalOffer())
  const [ended] = useState(takeEndedNotice)
  const [hidden, setHidden] = useState(() => !offer || getStoredTheme() === offer.id
    || read(DISMISS_KEY) === String(seasonYear(offer.season)))
  const [noticeGone, setNoticeGone] = useState(false)

  if (ended && !noticeGone) {
    return (
      <div className="max-w-md mx-auto w-full flex items-center gap-3 border border-retro-border bg-retro-card rounded p-3" data-testid="season-ended">
        <p className="flex-1 font-mono text-[11px] text-retro-dim">Christmas is over, so you are back on {ended.to}. See you next December.</p>
        <button type="button" onClick={() => setNoticeGone(true)} aria-label="Dismiss" className="min-h-11 min-w-11 font-pixel text-[9px] text-retro-dim hover:text-retro-text press">✕</button>
      </div>
    )
  }
  if (hidden || !offer) return null

  const apply = (e) => {
    const font = pairedFont(offer.id)
    pickTheme(offer.id, { from: e.currentTarget.getBoundingClientRect(), alsoApply: () => { if (font) applyFont(font); syncMusic() } })
    setProfile(font ? { theme: offer.id, fontFamily: font } : { theme: offer.id }).catch(() => {})
    setHidden(true)
  }
  const later = () => {
    try { localStorage.setItem(DISMISS_KEY, String(seasonYear(offer.season))) } catch { /* storage unavailable */ }
    setHidden(true)
  }

  return (
    <section className="max-w-md mx-auto w-full flex items-center gap-3 border border-retro-cta/40 bg-retro-tint-cta rounded p-3" data-testid="season-card" aria-label="Christmas theme">
      <div className="flex-1 min-w-0">
        <p className="font-pixel text-[10px] text-retro-text">IT'S CHRISTMAS AT GAME NIGHT</p>
        <p className="font-mono text-[11px] text-retro-dim mt-1">Snow, a knitted screen and festive sounds.</p>
      </div>
      <div className="flex flex-col gap-1 shrink-0">
        <button type="button" onClick={apply} className="min-h-11 px-3 bg-retro-cta text-retro-bg font-pixel text-[9px] rounded press">TRY IT</button>
        <button type="button" onClick={later} className="min-h-11 px-3 font-pixel text-[8px] text-retro-dim hover:text-retro-text press">NOT NOW</button>
      </div>
    </section>
  )
}
