// @ts-check
// The lazy PostHog chunk track.js imports after start-up: PostHog's standard
// module build, with its extension loader pointed at our own chunks
// (posthogExtensions.js). Kept apart from track.js so none of it, the
// extension table included, sits in the entry bundle.
import posthog from 'posthog-js/dist/module.js'
import { installExtensionLoader } from './posthogExtensions'

// module.js installs PostHog's CDN loader as it loads; replace it before init.
if (typeof window !== 'undefined') installExtensionLoader(window)

export default posthog
