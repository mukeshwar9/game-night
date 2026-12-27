import { generateSeed } from '../mathLogic'
import { nextWireBomb } from '../wireMatchLogic'

export default {
  wirecrossed: {
    fresh: (previous) => ({ board: null, boxes: null, currentTurn: null, round: null,
      // New rooms begin on legacy generator v1 until both seats acknowledge the
      // updated client; v2 then asks for one difficulty and runs two role-swapped bombs.
      // Existing v1 rooms keep their old level climb until a new match.
      wire: nextWireBomb(previous?.wire, generateSeed()) }),
  },
}
