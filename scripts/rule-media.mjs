// Rebuild original and expanded carousel scenes against npm run dev:emu.
// npm run rules:media -- --stale                        only the sets the freshness test reports
// npm run rules:media -- --only=wordrace,wavelength
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { SCENES, ORIGINAL_TYPES } from './rule-media/scenes.mjs'
import { SCENES as BOARD_SCENES } from './rule-media/board-scenes.mjs'
import { staleTypes } from './rule-media/stale.mjs'
let only = process.argv.find(a => a.startsWith('--only='))?.slice(7).split(',')
if (only?.some(type => !ORIGINAL_TYPES.includes(type) && !SCENES[type])) {
  throw new Error('Unknown or unsupported scene in --only; see scripts/rule-media/README.md')
}
if (process.argv.includes('--stale')) {
  const boardSources = Object.fromEntries(Object.entries(BOARD_SCENES).map(([type, { sources }]) => [type, sources]))
  const stale = staleTypes(JSON.parse(readFileSync('src/lib/ruleMedia.json', 'utf8')), boardSources)
  only = only ? only.filter(type => stale.includes(type)) : stale
  console.log(only.length ? `recapturing ${only.length}: ${only.join(', ')}` : 'every picture set is up to date')
}
const board = ORIGINAL_TYPES.filter(type => !only || only.includes(type))
const expanded = Object.keys(SCENES).filter(type => !only || only.includes(type))
if (board.length) execFileSync(process.execPath, ['scripts/howtoplay-capture.mjs', `--only=${board.join(',')}`], { stdio: 'inherit' })
if (expanded.length) execFileSync(process.execPath, ['scripts/rule-media/capture-axi.mjs', `--only=${expanded.join(',')}`], { stdio: 'inherit' })
