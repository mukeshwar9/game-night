// Intent (approved design-system plan, shared parts): "a test holds today's
// count of raw buttons, raw colours and raw text sizes per file, and fails
// when a count rises", unnamed durations included. Counts only go down.
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { BASELINE, countFile, countSources, lowered, rises } from '../scripts/design-ratchet.mjs'

test('no file has more raw buttons, colours, text sizes or durations than recorded', () => {
  const recorded = JSON.parse(readFileSync(BASELINE, 'utf8'))
  expect(rises(recorded, countSources()), 'use src/components/ui/ and the theme tokens').toEqual([])
})

test('each kind of hand-rolled style is counted and comments are not', () => {
  // Lines as they stand in the app's own screens and stylesheet.
  const source = `
    // #fff in a comment
    <button type="button" className="text-[9px] duration-300" />
    <span style={{ color: '#e63946', animation: 'place-pop 0.2s ease-out' }} />
  `
  expect(countFile('src/pages/Example.jsx', source)).toEqual({ buttons: 1, colours: 1, textSizes: 1, durations: 2 })
  expect(countFile('src/index.css', '  --dur-fast: 120ms;\n  box-shadow: 0 4px 0 rgb(var(--c-text) / .55);\n'))
    .toEqual({ buttons: 0, colours: 0, textSizes: 0, durations: 0 })
})

test('a rise is reported, a new file starts at zero, and lowering never raises', () => {
  const recorded = { 'src/a.jsx': { buttons: 2, colours: 1 } }
  const current = { 'src/a.jsx': { buttons: 3 }, 'src/b.jsx': { textSizes: 1 } }
  expect(rises(recorded, current)).toEqual(['src/a.jsx: buttons 2 -> 3', 'src/b.jsx: textSizes 0 -> 1'])
  expect(lowered(recorded, current)).toEqual({ 'src/a.jsx': { buttons: 2 } })
})
