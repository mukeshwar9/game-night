import { generateGrid } from '../wordhuntGrid'
import { generateSeed } from '../mathLogic'

export default {
  wordhunt: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      wordhuntGrid: generateGrid(generateSeed()),
      wordhuntScoreX: 0, wordhuntScoreO: 0 }),
  },
}
