import { ref, runTransaction } from 'firebase/database'
import { db } from '../firebase'
import { claimAbandonedPatch, forfeitRoundPatch } from './connectionLogic'

// Claim the current round against an opponent whose room presence is offline
// (real-time games' "OPPONENT LEFT — CLAIM WIN" prompt). The transaction
// re-reads status + presence server-side (claimAbandonedPatch), so a
// last-second return by the opponent can't be clobbered.
//
// @returns {Promise<boolean>} true if this client's claim committed
export async function claimAbandonedRound(gameId, mySymbol) {
  const { committed } = await runTransaction(
    ref(db, `games/${gameId}`),
    cur => claimAbandonedPatch(cur, mySymbol),
  )
  return committed
}

// Give up the current round from the CONNECTION FAILED card, so a player is never
// stranded on a link that will not come up. The opponent is credited the round.
// @returns {Promise<string|null>} the room's status on the server afterwards ('finished'
//   when the round is over, whoever ended it), judged from the transaction's own server read
//   rather than this phone's possibly stale room view.
export async function forfeitRound(gameId, mySymbol) {
  const { snapshot } = await runTransaction(
    ref(db, `games/${gameId}`),
    cur => forfeitRoundPatch(cur, mySymbol),
  )
  return snapshot?.val()?.status ?? null
}
