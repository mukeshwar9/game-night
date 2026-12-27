import { ref, onValue, set } from 'firebase/database'
import { db } from './firebase'

// Long enough for the room page to load on a slow phone and take over.
const HOLD_MS = 15_000

// Writes a room this player just made, and keeps it in memory until the room
// page's own listener attaches: the page then opens from it instead of
// downloading the same room again (one more trip to the server). Resolves when
// the server has the room, rejects if it refuses it.
export function saveNewRoom(gameId, room) {
  const roomRef = ref(db, `games/${gameId}`)
  const saved = set(roomRef, room)
  const letGo = onValue(roomRef, () => {}, () => {})
  setTimeout(letGo, HOLD_MS)
  return saved
}
