// Runs a command inside `firebase emulators:exec` for the local demo project.
//
//   node scripts/with-emulators.mjs <services> <command> [args...]
//   npm run test:e2e -- tests/e2e/hex-swap.spec.js
//
// `firebase emulators:exec` takes the command as ONE quoted string, so npm's
// trailing `-- args` would land outside it ("Too many arguments"). This
// wrapper quotes the command and every forwarded argument into that string.
//
// When another checkout holds the usual ports, the run moves to free ones and
// tells the tests and the app through the environment.

import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { USUAL_PORTS, configWithPorts, pickPorts, portEnv } from './emulator-ports.mjs'

const [services, ...command] = process.argv.slice(2)
if (!services || command.length === 0) {
  console.error('usage: node scripts/with-emulators.mjs <auth,database> <command> [args...]')
  process.exit(2)
}

const quote = (arg) => (/^[\w@%+=:,./-]+$/.test(arg) ? arg : `'${arg.replace(/'/g, `'\\''`)}'`)

// Choosing the ports yourself (FIREBASE_CONFIG_FILE, a private copy of
// firebase.json, with E2E_DB_PORT and its siblings) turns the search off.
let configFile = process.env.FIREBASE_CONFIG_FILE
let ownConfig = null
if (!configFile && !process.env.E2E_DB_PORT && !process.env.E2E_AUTH_PORT) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)))
  const usual = { ...USUAL_PORTS, app: Number(process.env.E2E_PORT) || USUAL_PORTS.app }
  const ports = await pickPorts(root, { usual })
  if (ports !== usual) {
    ownConfig = configFile = `.tmp-firebase-${ports.database}.json`
    writeFileSync(configFile, JSON.stringify(configWithPorts(JSON.parse(readFileSync('firebase.json', 'utf8')), ports), null, 2))
    Object.assign(process.env, portEnv(ports))
    console.log(`The usual emulator ports are taken, so this run uses ${Object.entries(ports).map(([name, port]) => `${name} ${port}`).join(', ')}.`)
  }
}
const config = configFile ? ['--config', configFile] : []

const processes = () => (process.platform === 'win32' ? [] : execFileSync('ps', ['-A', '-o', 'pid=,ppid=,args='], { encoding: 'utf8', maxBuffer: 1 << 26 })
  .split('\n')
  .map((line) => line.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/))
  .filter(Boolean)
  .map(([, pid, parent, args]) => ({ pid: Number(pid), parent: Number(parent), args })))

const signalAll = (pids, signal) => {
  for (const pid of pids) {
    try { process.kill(pid, signal) } catch (error) { if (error.code !== 'ESRCH') throw error }
  }
}

function descendants(pid, all = processes()) {
  const found = [pid]
  for (const parent of found) found.push(...all.filter((p) => p.parent === parent).map((p) => p.pid))
  return found
}

// The CLI starts the Database emulator in a session of its own and gives up on
// one that does not stop within 4 s, which leaves a Java process holding its
// port and its heap. Once the CLI has exited nothing ties that process to this
// run, and its port does not either: another checkout may have started there in
// the meantime. So it is noted while it is still below our CLI.
const isEmulator = ({ args }) => /java .*firebase-database-emulator/.test(args)
let ourEmulator = null
process.on('exit', () => {
  // Checked again by name: the system may have given the number to another program.
  signalAll(processes().filter((p) => p.pid === ourEmulator && isEmulator(p)).map((p) => p.pid), 'SIGKILL')
  if (ownConfig) rmSync(ownConfig, { force: true })
})

const { firebaseCli } = await import('./emulator-tools.mjs')
const child = spawn(
  await firebaseCli(),
  ['emulators:exec', ...config, '--only', services, '--project', 'demo-game-night', command.map(quote).join(' ')],
  { stdio: 'inherit', shell: process.platform === 'win32' },
)
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 1))

// The CLI does not say when it starts the emulator, and it may fail or be
// cancelled before it runs the command, so look until the emulator is there.
const WATCH_MS = 500
if (services.split(',').includes('database')) {
  const watch = setInterval(() => {
    const all = processes()
    const below = new Set(descendants(child.pid, all))
    const emulator = all.find((p) => below.has(p.pid) && isEmulator(p))
    if (!emulator) return
    ourEmulator = emulator.pid
    clearInterval(watch)
  }, WATCH_MS)
}

// A cancelled run used to end only this wrapper; the tests, their web server,
// the browsers and the emulators went on. SIGINT is the signal all of them
// treat as a clean stop.
const STOP_MS = 15_000
let stopping = false
function stop() {
  if (stopping) return
  stopping = true
  signalAll(descendants(child.pid), 'SIGINT')
  setTimeout(() => {
    signalAll(descendants(child.pid), 'SIGKILL')
    process.exit(1)
  }, STOP_MS)
}
process.on('SIGTERM', stop)
process.on('SIGHUP', stop)
// Ctrl-C reaches every process in the terminal by itself, and Playwright reads
// a second one as "quit without a report": only wait for them here.
process.on('SIGINT', () => {})
