import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const SRC = join(import.meta.dirname, '..')
const files = readdirSync(SRC, { recursive: true }).map(String).filter(f => /\.(jsx|css)$/.test(f))
const read = f => readFileSync(join(SRC, f), 'utf8')

// The phone type floor in index.css lifts the 7-9 px classes to 10 px. Nothing
// lifts a smaller size, so none may be written.
describe('phone type floor', () => {
  it('has no text class under 7 px', () => {
    expect(files.filter(f => /text-\[[0-6](\.\d+)?px\]/.test(read(f)))).toEqual([])
  })
  it('has no CSS font size under 7 px', () => {
    // `.ar-*` is SVG text inside the Arrows board: user units, not screen px.
    const small = f => read(f).split('\n').filter(l => /font-size:\s*[1-6](\.\d+)?px/.test(l) && !l.startsWith('.ar-'))
    expect(files.flatMap(small)).toEqual([])
  })
})

// One name for each way to play: VS CPU and ONE PHONE.
describe('mode names', () => {
  it('uses no other name on screen', () => {
    const other = /['">`][^'"<`\n]*\b(VS AI|VS BOTS?|SAME[- ]DEVICE|PASS & PLAY)\b[^'"<`\n]*['"<`]/
    const code = f => read(f).split('\n').filter(l => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join('\n')
    expect(files.filter(f => f.endsWith('.jsx') && other.test(code(f)))).toEqual([])
  })
})
