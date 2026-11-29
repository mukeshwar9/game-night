import { DB_BOX_COUNT, DB_BOX_COUNT_CLASSIC, DB_EDGE_COUNT, DB_EDGE_COUNT_CLASSIC, DB_SIZE, DB_SIZE_CLASSIC, applyEdgeMove, boxMargin, dbConfig, getDotsAndBoxesWinner } from '../dotsAndBoxesLogic'
import { normalizeBoard } from '../gameLogic'

function dotsAndBoxesMove(size) {
  const { boxCount } = dbConfig(size)
  return ({ board, game, index, symbol }) => {
    const boxes = normalizeBoard(game.boxes, boxCount)
    const moved = applyEdgeMove(board, boxes, index, symbol, size)
    if (!moved) return null
    const extraTurn = moved.completedBoxes.length > 0
    return {
      updates: {
        board: moved.edges,
        boxes: moved.boxes,
        currentTurn: extraTurn ? symbol : (symbol === 'X' ? 'O' : 'X'),
        extraTurn: extraTurn ? true : null,
      },
      result: getDotsAndBoxesWinner(moved.boxes, size),
    }
  }
}

const BOX_UNIT = ['box', 'boxes']
const withUnit = (m, unit) => (m ? { ...m, unit } : null)

export default {
  dotsandboxes: {
    boardSize: DB_EDGE_COUNT,
    getMoveIndex: (board, index) => (board[index] ? -1 : index),
    applyMove: dotsAndBoxesMove(DB_SIZE),
    boardProps: (game) => ({ boxes: normalizeBoard(game.boxes, DB_BOX_COUNT), size: DB_SIZE }),
    resultMargin: (game, sym) => withUnit(boxMargin(normalizeBoard(game.boxes, DB_BOX_COUNT), sym, DB_SIZE), BOX_UNIT),
    fresh: () => {
      const { edgeCount, boxCount } = dbConfig(DB_SIZE)
      return { round: null,
        board: Array(edgeCount).fill(''), boxes: Array(boxCount).fill(''), currentTurn: 'X' }
    },
  },
  dotsandboxes4: {
    boardSize: DB_EDGE_COUNT_CLASSIC,
    getMoveIndex: (board, index) => (board[index] ? -1 : index),
    applyMove: dotsAndBoxesMove(DB_SIZE_CLASSIC),
    boardProps: (game) => ({ boxes: normalizeBoard(game.boxes, DB_BOX_COUNT_CLASSIC), size: DB_SIZE_CLASSIC }),
    resultMargin: (game, sym) => withUnit(boxMargin(normalizeBoard(game.boxes, DB_BOX_COUNT_CLASSIC), sym, DB_SIZE_CLASSIC), BOX_UNIT),
    fresh: () => {
      const { edgeCount, boxCount } = dbConfig(DB_SIZE_CLASSIC)
      return { round: null,
        board: Array(edgeCount).fill(''), boxes: Array(boxCount).fill(''), currentTurn: 'X' }
    },
  },
}
