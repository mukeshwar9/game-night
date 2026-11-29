import { generateSeed } from '../mathLogic'
import { startStackMatch } from '../animalStackCore'

export default {
  animalstack: {
    startRound: (players) => startStackMatch(players, generateSeed()),
  },
}
