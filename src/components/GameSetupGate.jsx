import { use } from 'react'
import { isGameSetupLoaded, loadGameSetup } from '../lib/games'

// Stands in for a game's board or page while its setup chunk downloads
// (loadGameSetup in games.js): suspends to the nearest <Suspense> fallback, the
// same one the page or board chunk shows, and a failed load reaches the error
// boundary like a failed page chunk does. Renders its children once loaded.
export default function GameSetupGate({ type, children = null }) {
  if (type && !isGameSetupLoaded(type)) use(loadGameSetup(type))
  return children
}
