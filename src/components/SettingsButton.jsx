import { Suspense, useState } from 'react'
import { lazyWithRetry } from '../lib/lazyWithRetry'

// The settings sheet is long (themes, fonts, audio, accessibility, avatar), so it loads on the
// first tap (or when the button is hovered or focused) instead of with the entry bundle.
const loadPanel = () => import('./SettingsPanel')
const SettingsPanel = lazyWithRetry(loadPanel)

export default function SettingsButton({ className = '' }) {
  const [open, setOpen] = useState(false)
  return <>
    <button
      type="button"
      onClick={() => setOpen(true)}
      onPointerEnter={loadPanel}
      onFocus={loadPanel}
      title="Settings"
      aria-label="Settings"
      className={`relative text-retro-dim hover:text-retro-text press transition-colors p-3.5 rounded ${className}`}
    >
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <line x1="4" y1="6" x2="20" y2="6" />
        <circle cx="9" cy="6" r="2" fill="rgb(var(--c-bg))" />
        <line x1="4" y1="12" x2="20" y2="12" />
        <circle cx="15" cy="12" r="2" fill="rgb(var(--c-bg))" />
        <line x1="4" y1="18" x2="20" y2="18" />
        <circle cx="11" cy="18" r="2" fill="rgb(var(--c-bg))" />
      </svg>
    </button>
    {open && <Suspense fallback={null}><SettingsPanel onClose={() => setOpen(false)} /></Suspense>}
  </>
}
