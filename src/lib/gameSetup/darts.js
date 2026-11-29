import { MAX_PLAYERS as DARTS_MAX_PLAYERS, MIN_PLAYERS as DARTS_MIN_PLAYERS, createRound as createDartsRound, normalizeCfg as normalizeDartsCfg } from '../dartsLogic'

export default {
  darts: {
    startRound: (players, game = {}) => {
      // Turn order is the lobby's seat order: joinedAt, then uid.
      const seats = Object.values(players || {})
        .filter(p => p && p.playerId && p.online !== false)
        .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || String(a.playerId).localeCompare(String(b.playerId)))
        .slice(0, DARTS_MAX_PLAYERS)
        .map(p => p.playerId)
      if (seats.length < DARTS_MIN_PLAYERS) return null
      return { board: null, currentTurn: null, scores: {}, round: createDartsRound(seats, normalizeDartsCfg(game.round?.dCfg)) }
    },
    fresh: (previous) => {
      // The lobby picks (game, start score, throw, legs, Nerves) ride a rematch.
      const keep = previous?.gameType === 'darts' && previous.round?.dCfg ? normalizeDartsCfg(previous.round.dCfg) : null
      return { board: null, boxes: null, currentTurn: null, round: keep ? { dCfg: keep } : null }
    },
  },
}
