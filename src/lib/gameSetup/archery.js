import { ARCHERY_SEATS, archeryFormat } from '../archeryLogic'
import { generateSeed } from '../mathLogic'

export default {
  archery: {
    fresh: (previous) => {
      const keep = previous?.gameType === 'archery' ? previous : null
      return { board: null, boxes: null, round: null,
        currentTurn: 'X', archeryFormat: archeryFormat(keep?.archeryFormat),
        archerySeed: generateSeed(), archeryShots: null, archeryPhase: 'main',
        archeryTied: null, archeryShootOffShots: null, archerySeatUids: null,
        archeryTurnStartedAt: null }
    },
  },
  archery4: {
    startRound: (players, game = {}) => {
      const ordered = Object.values(players || {}).filter(p => p?.playerId)
        .sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0) || String(a.playerId).localeCompare(String(b.playerId)))
        .slice(0, 4)
      if (ordered.length < 2) return null
      const archerySeatUids = Object.fromEntries(ordered.map((p, i) => [ARCHERY_SEATS[i], p.playerId]))
      return {
        currentTurn: 'X', archerySeatUids, archerySeed: generateSeed(),
        archeryFormat: archeryFormat(game.archeryFormat), archeryPhase: 'main',
        archeryShots: null, archeryShootOffShots: null, archeryTied: null,
        archeryTurnStartedAt: null,
      }
    },
    fresh: (previous) => {
      const keep = previous?.gameType === 'archery4' ? previous : null
      return { board: null, boxes: null, currentTurn: null, round: null,
        archeryFormat: archeryFormat(keep?.archeryFormat) }
    },
  },
}
