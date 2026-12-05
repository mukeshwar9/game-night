// Arrows cues. They live apart from sounds.js on purpose: they share its audio
// context, mute switch (`sfx`) and volume (`sfxVolume`), and the HAPTICS switch,
// but add their own synth so the shared sound module stays untouched.
//
// Every cue also buzzes in the browser: navigator.vibrate on Android (an
// iPhone browser has no vibration API, so haptic() is a no-op there; the native
// app shell translates the pattern to its own haptics).

import { haptic } from './haptics'
import { duckMusic, resumeAudio } from './audioContext'

const muted = () => { try { return localStorage.getItem('sfx') === 'off' } catch { return false } }
const volume = () => {
  try {
    const v = Number(localStorage.getItem('sfxVolume') ?? 1)
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1
  } catch { return 1 }
}

function note(c, freq, start, dur, type, vol, slideTo = 0) {
  const gain = c.createGain()
  const osc = c.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur)
  // ~4 ms attack so square/saw beeps do not click on start
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * volume()), start + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(gain)
  gain.connect(c.destination)
  osc.start(start)
  osc.stop(start + dur)
}

function burst(c, start, dur, vol, freq) {
  const n = Math.max(1, Math.floor(c.sampleRate * dur))
  const buffer = c.createBuffer(1, n, c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let k = 0; k < n; k++) data[k] = (Math.random() * 2 - 1) * (1 - k / n)
  const src = c.createBufferSource()
  const filter = c.createBiquadFilter()
  const gain = c.createGain()
  src.buffer = buffer
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(freq, start)
  gain.gain.setValueAtTime(Math.max(0.0001, vol * volume()), start)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(c.destination)
  src.start(start)
  src.stop(start + dur)
}

// notes: [freq, delay, dur, type?, vol?, slideTo?]; noises: [delay, dur, vol, freq]
function play(notes, noises = []) {
  if (muted() || volume() <= 0) return
  try {
    const c = resumeAudio()
    if (!c) return
    const t = c.currentTime
    const total = Math.max(0, ...notes.map(([, d, dur]) => d + dur), ...noises.map(([d, dur]) => d + dur))
    duckMusic(total < 0.1 ? 0.7 : 0.55, total)
    for (const [freq, delay, dur, type = 'square', vol = 0.1, slideTo = 0] of notes) note(c, freq, t + delay, dur, type, vol, slideTo)
    for (const [delay, dur, vol, freq] of noises) burst(c, t + delay, dur, vol, freq)
  } catch { /* audio unavailable */ }
}

export const arrowsSounds = {
  // Touch-down on an arrow: the haptic alone, the sound waits for release.
  arm: () => { haptic(6) },
  // A clear: the melodic note, plus on every fifth in a row a harmony note a
  // fifth above and a firmer tick.
  clear: (freq, harmony = 0) => {
    play([[freq, 0, 0.08, 'square', 0.1], ...(harmony ? [[harmony, 0.02, 0.1, 'triangle', 0.08]] : [])])
    haptic(harmony ? 14 : 6)
  },
  // A blocked tap, at the moment the head meets the blocker: a low thunk and a
  // short noise burst, two firm pulses.
  blocked: () => {
    play([[110, 0, 0.06, 'triangle', 0.2, 70]], [[0, 0.05, 0.09, 700]])
    haptic([0, 18, 40, 18])
  },
  hint: () => { play([[660, 0, 0.07, 'triangle', 0.13], [990, 0.09, 0.12, 'triangle', 0.11]]); haptic(12) },
  // A piece passes through a portal ring or tunnel.
  portal: () => { play([[400, 0, 0.05, 'sine', 0.08], [700, 0.05, 0.05, 'sine', 0.08], [1100, 0.1, 0.08, 'sine', 0.08]]) },
  crate: () => { play([[170, 0, 0.07, 'triangle', 0.16, 110]], [[0, 0.07, 0.1, 500]]); haptic(12) },
  wake: () => { play([[523, 0, 0.07, 'triangle', 0.1], [784, 0.08, 0.1, 'triangle', 0.1]]) },
  // Race countdown: a tick per number (higher on the last); GO stays sounds.go().
  tick: (n = 3) => { play([[n <= 1 ? 740 : 560, 0, 0.05, 'square', 0.08]]); haptic(10) },
  rivalFinish: () => { play([[660, 0, 0.08, 'triangle', 0.1], [440, 0.09, 0.14, 'triangle', 0.09]]); haptic(12) },
  thaw: () => { play([[1400, 0, 0.025, 'square', 0.06], [900, 0.03, 0.04, 'triangle', 0.06]]); haptic(8) },
}
