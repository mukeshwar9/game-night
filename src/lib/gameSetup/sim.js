import { SIM_EDGE_COUNT, getSimWinner, getMoveIndex as simMoveIndex } from '../simLogic'

export default {
  sim: {
    boardSize: SIM_EDGE_COUNT,
    getMoveIndex: simMoveIndex,
    getWinner: getSimWinner,
  },
}
