import { freshDuel, nextFortIndex } from '../birdseyeCore'

export default {
  birdseye: {
    fresh: (previous) => {
      // PLAY AGAIN walks the five forts; a fresh room starts on 1-1.
      const prevFort = previous?.gameType === 'birdseye' ? previous.bsFort : undefined
      return { board: null, boxes: null, round: null,
        currentTurn: 'X', ...freshDuel(prevFort === undefined ? 0 : nextFortIndex(prevFort)) }
    },
  },
}
