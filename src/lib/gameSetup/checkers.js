import { INITIAL_CHECKERS } from '../checkersLogic'

export default {
  checkers: {
    fresh: () => ({ boxes: null, round: null,
      board: INITIAL_CHECKERS(),
      currentTurn: 'X' }),
  },
}
