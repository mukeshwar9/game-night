import { applyDiceBigMove, applyDiceMove, rollFace, rollFacePair } from '../diceLogic'
import { runPigRoomEffect } from '../../hooks/room/pigSeedProtocol'

export default {
  dice: {
    boardSize: 0,
    getMoveIndex: () => 0,
    // Rolls come from the room's shared seed (commit-reveal coin flip in
    // roomEffect) and the server time of each roll request (diceLogic.js);
    // Game.jsx gates rolls on the seed and verifies every resolved roll.
    rollFace,
    roomEffect: runPigRoomEffect,
    applyMove: ({ game, move, symbol }) => {
      const action = typeof move === 'string' ? move : move?.action
      const face = typeof move === 'string' ? undefined : move?.face
      return applyDiceMove(game, action, symbol, face)
    },
    boardProps: (game) => ({
      diceScoreX: game.diceScoreX ?? 0,
      diceScoreO: game.diceScoreO ?? 0,
      diceTurnScore: game.diceTurnScore ?? 0,
      diceLast: game.diceLast ?? null,
      diceRolls: Array.isArray(game.diceRolls) ? game.diceRolls : [],
      diceSeed: game.diceSeed ?? null,
    }),
  },
  'dice-big': {
    boardSize: 0,
    getMoveIndex: () => 0,
    // Rolls come from the room's shared seed (commit-reveal coin flip in
    // roomEffect) and the server time of each roll request (diceLogic.js);
    // Game.jsx gates rolls on the seed and verifies every resolved roll.
    rollFace: rollFacePair,
    roomEffect: runPigRoomEffect,
    applyMove: ({ game, move, symbol }) => {
      const action = typeof move === 'string' ? move : move?.action
      const face = typeof move === 'string' ? undefined : move?.face
      return applyDiceBigMove(game, action, symbol, face)
    },
    boardProps: (game) => ({
      isBig: true,
      diceScoreX: game.diceScoreX ?? 0,
      diceScoreO: game.diceScoreO ?? 0,
      diceTurnScore: game.diceTurnScore ?? 0,
      diceLast: game.diceLast ?? null,
      diceRolls: Array.isArray(game.diceRolls) ? game.diceRolls : [],
      diceSeed: game.diceSeed ?? null,
    }),
  },
}
