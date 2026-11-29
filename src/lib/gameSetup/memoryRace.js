import { memLevelStart, memStreamStart, newSeed } from '../memoryRaceLogic'

export default {
  verbalmemory: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      // memoryRaceLogic.js: one seeded stream for both seats.
      mem: memStreamStart(newSeed()) }),
  },
  nback: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      // memoryRaceLogic.js: one seeded stream for both seats.
      mem: memStreamStart(newSeed()) }),
  },
  cupshuffle: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      // memoryRaceLogic.js: one seeded deal per level for both seats.
      mem: memLevelStart(1, newSeed()) }),
  },
  whatchanged: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      // memoryRaceLogic.js: one seeded deal per level for both seats.
      mem: memLevelStart(1, newSeed()) }),
  },
  kimsgame: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      // memoryRaceLogic.js: one seeded deal per level for both seats.
      mem: memLevelStart(1, newSeed()) }),
  },
  nametags: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      // memoryRaceLogic.js: one seeded deal per level for both seats.
      mem: memLevelStart(1, newSeed()) }),
  },
  splitsignal: {
    fresh: () => ({ board: null, boxes: null, round: null, currentTurn: null,
      mem: { level: 1, seed: newSeed(), startAt: null, lives: 3, found: null } }),
  },
}
