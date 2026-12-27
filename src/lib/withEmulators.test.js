import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, expect, it } from 'vitest'

const WRAPPER = fileURLToPath(new URL('../../scripts/with-emulators.mjs', import.meta.url))

// A port no checkout uses, so that a broken wrapper cannot reach a real run.
const PORT = 19_731
// As `ps` showed them for a real run of firebase-tools 15.40.
const EMULATOR_ARGS = [
  '-XX:+IgnoreUnrecognizedVMOptions', '-XX:UseAVX=2', '-Duser.language=en',
  '-jar', '/home/dev/.cache/firebase/emulators/firebase-database-emulator-v4.11.2.jar',
  '--host', '127.0.0.1', '--port', String(PORT), '--single_project_mode', 'Warning',
]

// An emulator that hangs: it ignores the CLI's SIGINT.
const JAVA = `#!/usr/bin/env node
if (process.argv[2] === '-version') {
  console.error('openjdk version "21.0.13.1" 2026-10-20 LTS')
} else {
  process.on('SIGINT', () => {})
  setTimeout(() => {}, 60_000)
  console.log('up')
}
`

// What firebase-tools 15.40 does with one: a session of its own, the command
// once it is up, then SIGINT and an exit 4 s later whether or not it stopped.
const FIREBASE = `#!/usr/bin/env node
const { spawn, spawnSync } = require('node:child_process')
const emulator = spawn('java', ${JSON.stringify(EMULATOR_ARGS)}, { detached: true, stdio: ['ignore', 'pipe', 'ignore'] })
emulator.stdout.once('data', () => {
  console.log('emulator ' + emulator.pid)
  spawnSync(process.argv.at(-1), { shell: true, stdio: 'inherit' })
  emulator.kill('SIGINT')
  setTimeout(() => process.exit(), 4000)
})
`

let dir, env
const started = []
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'with-emulators-'))
  for (const [name, text] of [['java', JAVA], ['firebase', FIREBASE]]) {
    writeFileSync(join(dir, name), text)
    chmodSync(join(dir, name), 0o755)
  }
  const config = join(dir, 'firebase.json')
  writeFileSync(config, JSON.stringify({ emulators: { database: { port: PORT } } }))
  env = { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, FIREBASE_CONFIG_FILE: config }
})
afterEach(() => {
  for (const pid of started.splice(0)) if (isRunning(pid)) process.kill(pid, 'SIGKILL')
  rmSync(dir, { recursive: true, force: true })
})

function isRunning(pid) {
  try { return process.kill(pid, 0) } catch { return false }
}

// The bug: a run ended every Database emulator on its port that was not there
// when it began, so it also ended the one another checkout had started since.
it('ends its own hung emulator and leaves one another checkout started on the same port', async () => {
  const run = spawn(process.execPath, [WRAPPER, 'auth,database', 'true'], { env, stdio: ['ignore', 'pipe', 'inherit'] })
  const runEnded = once(run, 'exit')
  const [line] = await once(run.stdout, 'data')
  const ours = Number(String(line).match(/emulator (\d+)/)[1])
  const theirs = spawn('java', EMULATOR_ARGS, { env, detached: true, stdio: 'ignore' })
  const theirsEnded = once(theirs, 'exit')
  started.push(run.pid, ours, theirs.pid)

  expect(await runEnded).toEqual([0, null])
  await expect.poll(() => isRunning(ours)).toBe(false)
  // Whichever signal came first ended it: ours, unless the run had sent one.
  theirs.kill('SIGTERM')
  expect(await theirsEnded).toEqual([null, 'SIGTERM'])
})
