import { Suspense } from 'react'
import { lazyWithRetry } from '../lib/lazyWithRetry'

// HOW TO PLAY text for every game (src/lib/rules.js) is ~40 KB, and no page
// needs it until someone taps a rules button, so it downloads on demand
// instead of with the first load or with a room (the service worker still
// precaches it: SHELL_CHUNKS in vite.config.js). The sheet is
// small enough that showing nothing for the moment it loads reads as a tap
// delay, not a missing screen.
const RulesModal = lazyWithRetry(() => import('./RulesModal'))

export default function LazyRulesModal(props) {
  return (
    <Suspense fallback={null}>
      <RulesModal {...props} />
    </Suspense>
  )
}
