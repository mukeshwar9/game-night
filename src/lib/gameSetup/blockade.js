import { BK_CELL_COUNT, BK_START_O, BK_START_X, BK_WALLS_PER_PLAYER, BK_WALL_SLOT_COUNT, applyBlockadeMove } from '../blockadeLogic'

export default {
  blockade: {
    boardSize: BK_WALL_SLOT_COUNT,
    getMoveIndex: (board, move) => {
      if (!move || typeof move !== 'object') return -1
      if (move.type === 'pawn') {
        return Number.isInteger(move.to) && move.to >= 0 && move.to < BK_CELL_COUNT ? move.to : -1
      }
      if (move.type === 'wall') {
        if (!Number.isInteger(move.slot) || move.slot < 0 || move.slot >= BK_WALL_SLOT_COUNT) return -1
        return board[move.slot] ? -1 : BK_CELL_COUNT + move.slot
      }
      return -1
    },
    // Full-move applier lives in blockadeLogic (pure, tested) — includes the
    // trapped-player skip house rule the old inline copy here lacked.
    applyMove: applyBlockadeMove,
    boardProps: (game) => ({
      pawns: { X: game.blockadePawnX ?? BK_START_X, O: game.blockadePawnO ?? BK_START_O },
      walls: { X: game.blockadeWallsX ?? BK_WALLS_PER_PLAYER, O: game.blockadeWallsO ?? BK_WALLS_PER_PLAYER },
    }),
    fresh: () => ({ boxes: null, round: null,
      board: Array(BK_WALL_SLOT_COUNT).fill(''), currentTurn: 'X',
      blockadePawnX: BK_START_X, blockadePawnO: BK_START_O,
      blockadeWallsX: BK_WALLS_PER_PLAYER, blockadeWallsO: BK_WALLS_PER_PLAYER,
      blockadeMoves: 0 }),
  },
}
