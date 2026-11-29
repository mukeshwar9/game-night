import { generateNumber } from '../numberMemoryLogic'

export default {
  numbermemory: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      numRound: { phase: 'showing', level: 1, number: generateNumber(1) } }),
  },
}
