// @ts-check
// PostHog's standard build (posthog-js/dist/module.js) keeps its optional parts
// out of the core: the session recorder, web vitals, exception autocapture and
// the rest are fetched when remote config turns them on, as <script>s from
// PostHog's CDN. Hosting's CSP blocks that origin, so installExtensionLoader
// points PostHog's loader at our own lazy chunks of the same files instead:
// self-hosted, content-hashed, and downloaded only by a session that uses them
// (a sampled replay, say). This is the set the old full "no-external" build
// carried inline (posthog-js all-external-dependencies).
//
// Anything else (toolbar, site apps, the script form of remote config) gets an
// error, as it did before: PostHog then reads its config as JSON instead.

/** @type {() => Promise<unknown>} */
const recorder = () => import('posthog-js/dist/lazy-recorder.js')

/** @type {Record<string, () => Promise<unknown>>} extension kind -> its chunk */
export const EXTENSION_CHUNKS = {
  'lazy-recorder': recorder,
  'posthog-recorder': recorder,
  recorder,
  'exception-autocapture': () => import('posthog-js/dist/exception-autocapture.js'),
  'web-vitals': () => import('posthog-js/dist/web-vitals.js'),
  'web-vitals-with-attribution': () => import('posthog-js/dist/web-vitals-with-attribution.js'),
  'web-vitals-soft-navs': () => import('posthog-js/dist/web-vitals-soft-navs.js'),
  'web-vitals-with-attribution-soft-navs': () => import('posthog-js/dist/web-vitals-with-attribution-soft-navs.js'),
  'tracing-headers': () => import('posthog-js/dist/tracing-headers.js'),
  'dead-clicks-autocapture': () => import('posthog-js/dist/dead-clicks-autocapture.js'),
  surveys: () => import('posthog-js/dist/surveys.js'),
  logs: () => import('posthog-js/dist/logs.js'),
}

/**
 * Replaces PostHog's external script loader on `target` (the window). Call it
 * after posthog-js/dist/module.js has loaded (it installs its own loader) and
 * before posthog.init().
 * @param {any} target
 * @param {Record<string, () => Promise<unknown>>} [chunks]
 */
export function installExtensionLoader(target, chunks = EXTENSION_CHUNKS) {
  /** @type {Record<string, unknown>} */
  const ext = target.__PosthogExtensions__ = target.__PosthogExtensions__ || {}
  /**
   * @param {unknown} _posthog
   * @param {string} kind
   * @param {(error?: unknown) => void} callback
   */
  ext.loadExternalDependency = (_posthog, kind, callback) => {
    const load = Object.prototype.hasOwnProperty.call(chunks, kind) ? chunks[kind] : null
    if (!load) { callback(`${kind} is not bundled with this app`); return }
    load().then(() => callback(), error => callback(error || `${kind} failed to load`))
  }
  /**
   * @param {unknown} _posthog
   * @param {string} _url
   * @param {(error?: unknown) => void} callback
   */
  ext.loadSiteApp = (_posthog, _url, callback) => callback('site apps are not loaded')
}
