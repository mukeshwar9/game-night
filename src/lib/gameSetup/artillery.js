import { generateSeed } from '../mathLogic'

export default {
  artillery: {
    fresh: () => ({ board: null, boxes: null, round: null,
      currentTurn: 'X',
      artillerySeed: generateSeed(),
      artilleryShots: null }),
  },
}
