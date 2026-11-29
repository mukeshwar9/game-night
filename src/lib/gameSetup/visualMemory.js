import { VM_START_LEVEL, applyVmMove, generateVmPattern, normalizeVmArray } from '../visualMemoryLogic'

export default {
  visualmemory: {
    boardSize: 0,
    getMoveIndex: (_, cellIndex) => cellIndex,
    applyMove: ({ game, move, symbol }) => applyVmMove(game, move, symbol),
    boardProps: (game) => ({
      vmPattern: normalizeVmArray(game.vmPattern),
      vmClicked: normalizeVmArray(game.vmClicked),
      vmLevel: game.vmLevel ?? VM_START_LEVEL,
      vmMiss: game.vmMiss ?? null,
      finished: game.status === 'finished',
      vmDeadline: game.vmDeadline ?? null,
    }),
    fresh: () => ({ board: null, boxes: null, round: null,
      // Online duel state (VisualMemoryGame). vmRoundStartedAt is stamped by the first
      // client that sees the room playing; the pass-and-play board starts from
      // currentTurn/vmClicked like before.
      currentTurn: 'X',
      vmLevel: VM_START_LEVEL,
      vmPattern: generateVmPattern(VM_START_LEVEL),
      vmClicked: null,
      vmDoneX: false, vmDoneO: false, vmTimeX: 0, vmTimeO: 0 }),
  },
}
