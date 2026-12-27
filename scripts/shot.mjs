// Screenshots of the running app in one command: starts the emulators and the
// app on free ports, takes the pictures and stops everything again.
//
//   npm run shot -- / /games --theme midnight
//   npm run shot -- --room "Connect Four"

import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { USAGE, parseShotArgs } from './shot/options.mjs'

let options
try {
  options = parseShotArgs(process.argv.slice(2))
} catch (error) {
  console.error(`${error.message}\n\n${USAGE}`)
  process.exit(2)
}

// Paths the caller typed are relative to where they typed them.
const from = process.env.INIT_CWD ?? process.cwd()
options.out = resolve(from, options.out)
if (options.steps) options.steps = resolve(from, options.steps)

const child = spawn(
  process.execPath,
  ['scripts/with-emulators.mjs', 'auth,database', 'npx', 'playwright', 'test', '--config', 'playwright.shot.config.js'],
  {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    stdio: 'inherit',
    env: { ...process.env, SHOT_OPTIONS: JSON.stringify(options), E2E_PREVIEW: options.dev ? '' : '1' },
  },
)
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal))
child.on('exit', (code) => process.exit(code ?? 1))
