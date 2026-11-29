import { updraftFreshState } from '../updraftConfig'

export default {
  updraft: {
    fresh: (previous) => ({ board: null, boxes: null, round: null, currentTurn: null,
      // A new seed every round; a versus rematch keeps the host's CHAOS/PURE pick.
      ...updraftFreshState(previous, { coop: false }) }),
  },
  updraftduo: {
    fresh: (previous) => ({ board: null, boxes: null, round: null, currentTurn: null,
      ...updraftFreshState(previous, { coop: true }) }),
  },
}
