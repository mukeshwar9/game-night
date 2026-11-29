import { arrowsFreshState, arrowsNextRound } from '../arrowsMatchLogic'

export default {
  arrows: {
    nextRound: arrowsNextRound,
    fresh: (previous) => {
      // A decided/final match must never advance into a 4th round: fall back to
      // a fresh round-0 board (scores are zeroed separately by applyNewMatch).
      // The host's difficulty pick rides along to the next round.
      const keep = previous?.gameType === 'arrows' ? previous : null
      const next = keep ? arrowsNextRound(keep) : null
      const arrowFields = next ?? arrowsFreshState()
      return { board: null, boxes: null, round: null, currentTurn: null,
        ...arrowFields, arrowsDifficulty: keep?.arrowsDifficulty ?? null }
    },
  },
}
