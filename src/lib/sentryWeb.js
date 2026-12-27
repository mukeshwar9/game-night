// @ts-check
// The web Sentry SDK: plain @sentry/browser, re-exported by name so the lazy
// chunk keeps only these (no Session Replay, no Spotlight, no Capacitor
// bridge). Importing '@sentry/browser' itself dynamically would keep its whole
// namespace. iOS and Android use @sentry/capacitor instead (monitoring.js).
export { init, browserTracingIntegration, captureException, setUser } from '@sentry/browser'
