// Error and crash monitoring (Sentry). A no-op until VITE_SENTRY_DSN is set.
//
//   web          plain @sentry/browser (sentryWeb.js), loaded after start-up
//                (afterStartup.js), or at once when the first error comes in
//   ios/android  @sentry/capacitor on @sentry/react, started at boot as before:
//                the same JS errors plus native crashes (the native SDK starts
//                with the JS init; `npx cap sync` links it)
//
// The SDK is a lazy chunk so a build without a DSN carries none of it, and a
// build with one keeps it out of the entry bundle. Errors raised before it has
// loaded (telemetry.js's window handlers forward them here) wait in a small
// queue and are sent once it is up. Release = the git sha baked in by
// vite.config.js; environment = web | ios | android.
//
// The in-house reporter (telemetry.js) keeps running next to this one: it feeds
// the /notes admin view, this feeds Sentry.

import { OPT_OUT_KEY, SENTRY_IGNORE_ERRORS, doNotTrack, isIgnoredError, scrubSentryEvent, sentryEnvironment } from './trackLogic'
import { nativePlatform } from './platform'
import { afterStartup } from './afterStartup'

const DSN = import.meta.env?.VITE_SENTRY_DSN || ''
/** True when this build was given a DSN. */
export const monitoringConfigured = !!DSN
const QUEUE_MAX = 20
const TRACES_RATE = 0.1

/** @type {any} */
let sentry = null
let started = false
let optedOut = false
/** @type {Array<(s: any) => void>} */
let queue = []
/** @type {(() => void) | null} loads the web SDK now instead of after start-up */
let loadNow = null

/** @param {boolean} value Mirrors the Settings switch (track.js owns the flag). */
export function setMonitoringOptOut(value) {
  optedOut = value
  if (value) queue = []
  else initMonitoring()
}

/** @param {(s: any) => void} job */
function run(job) {
  if (optedOut || !DSN) return
  if (sentry) { job(sentry); return }
  if (queue.length < QUEUE_MAX) queue.push(job)
}

/**
 * Start Sentry. Call first thing in main: iOS and Android start the SDK right
 * away (native crash reporting starts with it); the web loads it after
 * start-up or on the first error, whichever comes first. Respects Do Not Track
 * and the usage-data switch.
 */
export function initMonitoring() {
  if (started || !DSN) return
  let flag = null
  try { flag = localStorage.getItem(OPT_OUT_KEY) } catch { /* storage unavailable */ }
  const nav = /** @type {any} */ (typeof navigator === 'undefined' ? null : navigator)
  const win = /** @type {any} */ (typeof window === 'undefined' ? null : window)
  if (flag === '0' || doNotTrack(nav, win)) { optedOut = true; return }
  optedOut = false
  started = true
  if (nativePlatform) load()
  else loadNow = afterStartup(load)
}

function sentryOptions() {
  return {
    dsn: DSN,
    release: import.meta.env?.VITE_SENTRY_RELEASE || undefined,
    environment: sentryEnvironment(nativePlatform),
    sendDefaultPii: false,
    ignoreErrors: SENTRY_IGNORE_ERRORS,
    /** @param {any} event */
    beforeSend: event => (optedOut ? null : scrubSentryEvent(event)),
    tracesSampleRate: TRACES_RATE,
    // Firebase and PostHog requests are cross-origin: never add trace headers to them.
    tracePropagationTargets: [],
  }
}

/** @returns {Promise<any>} the SDK, initialised */
function startSdk() {
  if (nativePlatform) {
    return Promise.all([import('@sentry/capacitor'), import('@sentry/react')]).then(([Capacitor, React]) => {
      Capacitor.init({ ...sentryOptions(), integrations: [React.browserTracingIntegration()] }, React.init)
      return React
    })
  }
  return import('./sentryWeb').then(web => {
    web.init({ ...sentryOptions(), integrations: [web.browserTracingIntegration()] })
    return web
  })
}

function load() {
  loadNow = null
  if (!started || sentry) return
  startSdk().then(sdk => {
    sentry = sdk
    const jobs = queue
    queue = []
    for (const job of jobs) { try { job(sentry) } catch { /* never break the app */ } }
  }).catch(() => { started = false; queue = [] })
}

/**
 * Report a caught error (the ErrorBoundary and telemetry.reportError call this).
 * @param {unknown} err
 * @param {{ kind?: string, componentStack?: string, gameType?: string }} [extra]
 */
export function captureError(err, extra = {}) {
  // Once Sentry is up its own window handlers see uncaught errors and rejections;
  // forwarding them too would report each twice. Only the boundary needs us.
  if (sentry && extra.kind && extra.kind !== 'boundary') return
  run(s => s.captureException(err, {
    tags: { kind: extra.kind || 'error', ...(extra.gameType ? { game: extra.gameType } : {}) },
    ...(extra.componentStack ? { contexts: { react: { componentStack: extra.componentStack } } } : {}),
  }))
  // A real error is worth loading the SDK for now; known noise can wait.
  if (loadNow && !optedOut && !isIgnoredError(err)) loadNow()
}

/**
 * The Firebase uid is the only identity Sentry sees.
 * @param {string | null} uid
 */
export function setMonitoringUser(uid) {
  run(s => s.setUser(uid ? { id: uid } : null))
}
