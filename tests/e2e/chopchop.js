// Shared by the two Chop Chop specs (the crates and ROW ROW's river).
import { beamAt } from '../../src/lib/chopLogic.js'

// The first beam on a race's course, which a racer on its side always hits
// after exactly `row` taps. Every race draws its own course, and in one of
// twenty the first beam on a side picked beforehand hangs past row 12: a racer
// told to keep left until hit then beats the clean one.
export function firstBeam(seed) {
  let row = 1
  while (!beamAt(seed, row)) row++
  return { row, side: beamAt(seed, row) }
}
