import { CHIMP_START_LEVEL, generateChimpLayout } from '../chimpLogic'

export default {
  chimp: {
    fresh: () => ({ board: null, boxes: null, round: null,
      currentTurn: null,
      chimpLevel: CHIMP_START_LEVEL,
      chimpLayout: generateChimpLayout(CHIMP_START_LEVEL),
      chimpProgressX: 0, chimpProgressO: 0,
      chimpDoneX: false, chimpDoneO: false,
      // Stamped (server time) by the first client that sees the room playing — a
      // creation-time stamp had already expired round 1 by the time O joined.
      chimpRoundStartedAt: null, chimpMiss: null,
      chimpFailX: null, chimpFailO: null, chimpTimeX: 0, chimpTimeO: 0 }),
  },
}
