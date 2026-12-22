import { createContext } from 'react'

// What a party room adds to the result card (GameStatus renders the card on
// ~30 pages, so Game.jsx hands this down as context instead of as page props).
// `null` outside a party room. The host gets the way back to the party; the
// others get a line saying whose pick it is.
/** @type {import('react').Context<null | { onBackToParty: (() => Promise<unknown>) | null, note: string | null }>} */
export const ResultRoomContext = createContext(null)
