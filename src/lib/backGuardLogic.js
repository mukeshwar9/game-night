// @ts-check
// When Back (Android key, iOS edge swipe, browser back) or a HOME link must
// ask before leaving a room. Pure: no DOM, Firebase or React; unit-tested in
// backGuardLogic.test.js.
import { partyMembers, partyPresentMembers } from './partyLogic'

/**
 * 'match' for a seated player in a live round; 'party' for a member of a party
 * room that is waiting to start while someone else is there (leaving would hand
 * their party away); null when leaving needs no question.
 * @param {any} game
 * @param {{ uid: string, mySeat?: string | null, nPlayer?: boolean }} who
 *   `mySeat` is the 2P seat ('X' / 'O'); `nPlayer` the game's seat family
 * @returns {'match' | 'party' | null}
 */
export function backGuardKind(game, { uid, mySeat = null, nPlayer = false }) {
  if (!game) return null
  if (game.status === 'playing') return (nPlayer ? game.players?.[uid] : mySeat) ? 'match' : null
  if (game.status !== 'waiting' || !game.partyRoom) return null
  if (!partyMembers(game, nPlayer).some(m => m.uid === uid)) return null
  return partyPresentMembers(game, nPlayer).some(m => m.uid !== uid) ? 'party' : null
}
