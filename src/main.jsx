import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './focusRing.css'
import './phone.css'
import App from './App.jsx'
import { installGlobalErrorHandlers } from './lib/telemetry'
import { initMonitoring } from './lib/monitoring'
import { initTracking, track } from './lib/track'
import { captureFirstTouch } from './lib/attribution'
import { recordFunnel } from './lib/analytics'
import { isNative, nativePlatform } from './lib/platform'
import { NATIVE_PUSH } from './lib/features'
import { parseAppStoreId, smartBannerContent } from './lib/storeLinks'
import { installStaleBuildRecovery } from './lib/lazyWithRetry'
import { endSeasonTheme } from './lib/theme'
import { applyFont } from './lib/font'

// Before the first render, so errors thrown while the app boots are reported
// too. ErrorBoundary covers render-time crashes; these cover event handlers,
// timers and async code (telemetry.js).
installGlobalErrorHandlers()
// Sentry (VITE_SENTRY_DSN) is set up here, ahead of the first render: the
// shell starts it now (native crashes), the web loads it once start-up is over
// or the first error comes in. Both it and PostHog are no-ops without their key
// and load as lazy chunks (docs/ANALYTICS.md).
initMonitoring()
// A tab left open across a deploy reloads once onto the new build when one of
// its lazy chunks is gone (lazyWithRetry.js).
installStaleBuildRecovery()

// Remember where this visitor came from (UTM / click id / referrer) before the
// first render, then count the landing. In-house only: see attribution.js.
captureFirstTouch()
recordFunnel('landed')

// Capacitor shell only; the web never loads any of it. data-native is set
// before the first render so the native-only CSS (index.css) is in place when
// React paints. initNativeShell hides the splash once the first screen is up,
// themes the system bars and handles Android back and app pause/resume. Deep
// links and notification taps (which can cold-start the app) are listened for
// before the router mounts; the path waits in lib/native/navigation.js.
if (isNative) {
  document.documentElement.dataset.native = nativePlatform
  import('./lib/native/shell').then(m => m.initNativeShell())
  import('./lib/native/deepLinks').then(m => m.initDeepLinks())
  if (NATIVE_PUSH) import('./lib/native/nativePush').then(m => m.initNativePush())
}

// Press feedback for every .press / .press-card control (one delegated
// listener). Loaded after the entry: CSS :active covers the first moments.
// The festive tap tick (sounds.tap) rides the same listener.
Promise.all([import('./lib/pressFeedback'), import('./lib/sounds')])
  .then(([m, s]) => m.installPressFeedback(document, { onTick: () => s.sounds.tap() }))

// Safari's Smart App Banner (the meta tag vite.config.js adds once
// VITE_APPSTORE_ID is set): hand the page itself, usually an invite link, to
// the app when the player opens it from the banner.
const appStoreId = parseAppStoreId(import.meta.env.VITE_APPSTORE_ID)
const bannerMeta = !isNative && appStoreId ? document.querySelector('meta[name="apple-itunes-app"]') : null
if (bannerMeta) bannerMeta.setAttribute('content', smartBannerContent(appStoreId, window.location.href))

// A seasonal theme (COSY JUMPER) steps back to the player's previous theme once its
// window has closed; the line below tells them why (shown by SeasonEndedNotice).
const seasonEnded = endSeasonTheme(applyFont)
if (seasonEnded) { try { sessionStorage.setItem('gn-season-ended', JSON.stringify(seasonEnded)) } catch { /* storage unavailable */ } }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// PostHog starts once start-up is over (first tap, or a few seconds after
// load); app_opened waits in its queue with the time it happened.
initTracking()
let firstOpen = false
try {
  firstOpen = !localStorage.getItem('gn-opened')
  if (firstOpen) localStorage.setItem('gn-opened', '1')
} catch { /* storage unavailable: counts as not first */ }
track('app_opened', { platform: nativePlatform ?? 'web', first_open: firstOpen })
