import { createContext } from 'react'

// The places SoloHeader keeps for the game below it: DOM nodes the game portals
// its CPU level chip and full-screen button into. Null outside a solo page,
// where both render in the page instead.
/** @type {import('react').Context<null | { level: Element | null, focus: Element | null }>} */
export const SoloHeaderContext = createContext(null)
