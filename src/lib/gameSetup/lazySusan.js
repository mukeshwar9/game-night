import { MAX_PLAYERS as SUSAN_MAX_PLAYERS, MIN_PLAYERS as SUSAN_MIN_PLAYERS, createRound as createSusanRound } from '../lazySusanRound'
import { generateSeed } from '../mathLogic'

export default {
  lazysusan: {
    startRound: (players, _room, ctx) => {
      // Seat order is the lobby's: joinedAt, then uid. startAt is the server
      // time the transaction was built at, so the countdown is shared.
      const seats = Object.values(players || {})
        .filter(p => p && p.playerId && p.online !== false)
        .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || String(a.playerId).localeCompare(String(b.playerId)))
        .slice(0, SUSAN_MAX_PLAYERS)
        .map(p => p.playerId)
      if (seats.length < SUSAN_MIN_PLAYERS) return null
      return { board: null, currentTurn: null, scores: {}, round: createSusanRound(seats, generateSeed(), ctx?.now ?? Date.now()) }
    },
  },
}
