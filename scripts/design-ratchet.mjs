// Counts the hand-rolled styling that the shared parts (src/components/ui/)
// replace, per source file. src/designRatchet.test.js fails when a count rises
// above src/designRatchet.json.
//
//   node scripts/design-ratchet.mjs --write   record counts that went down
//
// --write never raises a count. A rise that is meant (artwork with its own
// palette) is typed into the JSON by hand, where a reviewer sees it.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
export const BASELINE = join(root, 'src', 'designRatchet.json')

const count = (text, pattern) => text.match(pattern)?.length ?? 0

// A comment opens at a line start or after a space or bracket, so that
// 'image/*' and 'https://' are left alone.
const stripComments = (text) => text
  .replace(/(^|[\s{(])\/\*[\s\S]*?\*\//g, '$1')
  .replace(/(^|\s)\/\/.*$/gm, '$1')

// Lines that define a custom property are where a colour or duration gets its name.
const stripDefinitions = (text) => text.replace(/^\s*--[\w-]+\s*:[^;]*;?/gm, '')

/** The four counts for one file's source; `path` is relative to the repository root. */
export function countFile(path, source) {
  const code = stripDefinitions(stripComments(source))
  const timed = code.split('\n').filter((line) => /transition|animation/i.test(line)).join('\n')
  return {
    // The parts themselves are where the one raw button of each kind lives.
    buttons: path.startsWith('src/components/ui/') ? 0 : count(code, /<button\b/g),
    colours: count(code, /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\b(?:rgba?|hsla?)\(\s*[\d.]/g),
    textSizes: count(code, /\btext-\[\d*\.?\d+(?:px|rem|em)\]|\bfont(?:Size|-size)\s*[:=]\s*[{'"]*\d/g),
    durations: count(code, /\bduration-(?:\d+\b|\[\d[^\]]*\])/g) + count(timed, /(?<![\w.-])(?!0m?s)\d*\.?\d+m?s\b/g),
  }
}

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.(jsx?|css)$/.test(entry.name) && !/\.test\.jsx?$/.test(entry.name) ? [path] : []
  })
}

/** Every file with a count above zero, by path. */
export function countSources() {
  const found = {}
  for (const file of sourceFiles(join(root, 'src')).sort()) {
    const path = relative(root, file).replaceAll('\\', '/')
    const counts = Object.entries(countFile(path, readFileSync(file, 'utf8'))).filter(([, n]) => n > 0)
    if (counts.length) found[path] = Object.fromEntries(counts)
  }
  return found
}

/** One line for each count now above its record; a file with no record starts at zero. */
export function rises(recorded, current) {
  return Object.entries(current).flatMap(([path, counts]) => Object.entries(counts)
    .filter(([kind, n]) => n > (recorded[path]?.[kind] ?? 0))
    .map(([kind, n]) => `${path}: ${kind} ${recorded[path]?.[kind] ?? 0} -> ${n}`))
}

/** The record with every fall taken and no rise. */
export function lowered(recorded, current) {
  return Object.fromEntries(Object.entries(current).flatMap(([path, counts]) => {
    const kept = Object.entries(counts)
      .map(([kind, n]) => [kind, Math.min(n, recorded[path]?.[kind] ?? 0)])
      .filter(([, n]) => n > 0)
    return kept.length ? [[path, Object.fromEntries(kept)]] : []
  }))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href && process.argv.includes('--write')) {
  const current = countSources()
  const next = existsSync(BASELINE) ? lowered(JSON.parse(readFileSync(BASELINE, 'utf8')), current) : current
  writeFileSync(BASELINE, `${JSON.stringify(next, null, 1)}\n`)
}
