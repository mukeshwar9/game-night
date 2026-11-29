import { MAX_PLAYERS as YACHT_MAX_PLAYERS, MIN_PLAYERS as YACHT_MIN_PLAYERS, createRound as createYachtRound } from '../yachtLogic'
import { generateSeedHex } from '../diceLogic'

export default {
  yacht: {
    startRound: (players) => {
      // Turn order is the lobby's seat order: joinedAt, then uid.
      const seats = Object.values(players || {})
        .filter(p => p && p.playerId && p.online !== false)
        .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || String(a.playerId).localeCompare(String(b.playerId)))
        .slice(0, YACHT_MAX_PLAYERS)
        .map(p => p.playerId)
      if (seats.length < YACHT_MIN_PLAYERS) return null
      return { board: null, currentTurn: null, scores: {}, round: createYachtRound(seats, generateSeedHex()) }
    },
  },
}
