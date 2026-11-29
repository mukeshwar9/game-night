import { pickSpectrumIndex, seatOrder as seatOrderWL } from '../wavelengthLogic'

export default {
  wavelength: {
    // The room's seen history (seen/wavelength, kept across matches) is
    // skipped so a new match doesn't reopen on a pair the group just played.
    startRound: (players, game) => ({
      round: {
        clueGiver: seatOrderWL(players)[0] ?? null,
        phase: 'clue',
        spectrumIndex: pickSpectrumIndex({ seen: game?.seen?.wavelength }),
        clue: '', commitment: null, guesses: null, reveal: null,
      },
    }),
  },
}
