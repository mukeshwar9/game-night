import { applySimonMove, normalizeSimonSequence } from '../simonLogic'

export default {
  simon: {
    boardSize: 0,
    getMoveIndex: (_, padIndex) => padIndex,
    applyMove: ({ game, move, symbol }) => applySimonMove(game, move, symbol),
    boardProps: (game) => ({
      simonSequence: normalizeSimonSequence(game.simonSequence),
      simonProgress: game.simonProgress ?? 0,
      simonMiss: game.simonMiss ?? null,
      finished: game.status === 'finished',
      simonDeadline: game.simonDeadline ?? null,
      simonReplayUsed: !!game.simonReplayUsed,
    }),
  },
}
