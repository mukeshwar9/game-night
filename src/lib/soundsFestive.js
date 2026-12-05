// The festive cue set (COSY JUMPER's Christmas sound). Loaded on demand by sounds.js, so the
// entry bundle carries none of it; sounds.js hands in its own note()/noise()/ctx() so the
// game-sounds mute, the SFX volume and the music ducking apply unchanged.
// Error cues (miss, buzz) and each game's own effects stay as they are, so a wrong move still
// sounds wrong.

/**
 * @param {{ note: (...a: any[]) => void, noise: (...a: any[]) => void, ctx: () => AudioContext, duck: (level: number, secs: number) => void }} env
 */
export function createFestive({ note, noise, ctx, duck }) {
  const BELL = { C5: 523.25, E5: 659.25, G5: 783.99, C6: 1046.5, E6: 1318.5, G6: 1568, G4: 392, A4: 440, B4: 493.88, D5: 587.33 }

  // A small struck bell: inharmonic partials, the upper ones dying first.
  function chime(freq, start, dur, vol) {
    for (const [mult, level, life] of [[1, 1, 1], [2.76, 0.32, 0.55], [5.4, 0.14, 0.3]]) note(freq * mult, start, dur * life, 'sine', vol * level)
  }

  // One shake of sleigh bells: a band of noise plus three detuned high partials.
  function shake(start, vol) {
    noise(start, 0.09, vol * 1.4, 6800)
    ;[4186, 5274, 6645].forEach((f, i) => note(f, start + i * 0.004, 0.11 + i * 0.01, 'sine', vol * 0.5))
  }

  const festive = {
    tap: () => chime(2093, ctx().currentTime, 0.09, 0.035),
    move: (sym) => chime(sym === 'X' ? BELL.C6 : BELL.G5, ctx().currentTime, sym === 'X' ? 0.32 : 0.36, 0.08),
    join: () => { const t = ctx().currentTime; shake(t, 0.07); shake(t + 0.09, 0.09); chime(BELL.G5, t + 0.05, 0.3, 0.09); chime(BELL.C6, t + 0.17, 0.45, 0.1) },
    go: () => { const t = ctx().currentTime; chime(1760, t, 0.4, 0.1); shake(t, 0.05) },
    win: () => {
      duck(0.3, 1.0)
      const t = ctx().currentTime
      ;[BELL.C5, BELL.E5, BELL.G5, BELL.C6].forEach((f, i) => chime(f, t + i * 0.11, i === 3 ? 0.7 : 0.3, 0.075))
      shake(t + 0.33, 0.07); shake(t + 0.44, 0.05); chime(BELL.E6, t + 0.44, 0.6, 0.035)
    },
    // "...and a happy new year": the last phrase of We Wish You a Merry Christmas.
    matchWin: () => {
      duck(0.3, 1.9)
      const t = ctx().currentTime
      ;[[BELL.G4, 0, 0.26], [BELL.G4, 0.14, 0.26], [BELL.A4, 0.28, 0.36], [BELL.D5, 0.56, 0.36], [BELL.B4, 0.84, 0.36], [BELL.C5, 1.12, 0.8]]
        .forEach(([f, d, len]) => chime(f * 2, t + d, len, 0.08))
      ;[0, 0.28, 0.56, 0.84, 1.12].forEach((d, i) => shake(t + d, i === 4 ? 0.07 : 0.045))
      chime(BELL.G6, t + 1.14, 0.7, 0.03)
    },
    lose: () => { const t = ctx().currentTime; chime(BELL.E5, t, 0.3, 0.09); chime(BELL.C5, t + 0.16, 0.3, 0.085); chime(BELL.A4, t + 0.32, 0.6, 0.08) },
    draw: () => { const t = ctx().currentTime; chime(BELL.G5, t, 0.3, 0.09); chime(BELL.G5, t + 0.2, 0.45, 0.07) },
  }
  return festive
}
