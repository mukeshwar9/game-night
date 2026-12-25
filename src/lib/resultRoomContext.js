import { createContext } from 'react'

// What the room adds to the result card (GameStatus renders the card on
// ~30 pages, so Game.jsx hands this down as context instead of as page props).
// `null` in a room with neither a party nor a line. A party's host gets the way
// back to the party, the others a line saying whose pick it is. `upNext` names
// the winner-stays line, which the docked card would otherwise cover.
/** @type {import('react').Context<null | { onBackToParty: (() => Promise<unknown>) | null, note: string | null, upNext: string | null }>} */
export const ResultRoomContext = createContext(null)
