// The Firebase CLI and Java for the emulators: the installed ones when there
// are any, otherwise one pinned copy per user, shared by every checkout.
//
//   node scripts/emulator-tools.mjs emulators:start --only auth,database   runs the CLI with them

import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIREBASE_TOOLS = '15.40.0'

// Checksums from the publisher's release list (api.adoptium.net).
const JAVA = {
  release: 'jdk-21.0.13.1+2',
  file: '21.0.13.1_2',
  sha256: {
    'linux-x64': ['x64_linux', '18f44fab9065217f3ba61d0eef8a7b5f3c3713aa7293001b0d4ac10ede3850f0'],
    'linux-arm64': ['aarch64_linux', '52bc58323d9266538a6361a3cf8365fc1186dd9510d7f33f623681c4aabb7e72'],
    'darwin-x64': ['x64_mac', '10cee6ba4cd83fd4613a3f0bb3ef9dddd68c68d5f3ccfcc7e456707c9e1eafe0'],
    'darwin-arm64': ['aarch64_mac', '848feb1906c7de79de4f8391636042193fbd46eff86e26299506c4656f62c260'],
  },
}

export const cacheRoot = () => join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'game-night-emulators')

// Builds `name` once. Two checkouts may start at the same moment, so each fills
// a folder of its own and the first to finish renames it into place.
export async function cached(name, build, root = cacheRoot()) {
  const target = join(root, name)
  if (existsSync(target)) return target
  mkdirSync(root, { recursive: true })
  const work = mkdtempSync(join(root, `.${name}-`))
  try {
    await build(work)
    try {
      renameSync(work, target)
    } catch (error) {
      if (!existsSync(target)) throw error
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
  return target
}

function run(command, args) {
  const { status, error } = spawnSync(command, args, { stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' })
  if (error || status !== 0) throw new Error(`${command} ${args[0]} failed${error ? `: ${error.message}` : ''}`)
}

// macOS ships a /usr/bin/java that only says where to get one, so ask the
// version instead of looking for the file. The emulators need 21.
function hasJava() {
  const { status, stderr } = spawnSync('java', ['-version'], { encoding: 'utf8', shell: process.platform === 'win32' })
  return status === 0 && Number(stderr.match(/version "(\d+)/)?.[1]) >= 21
}

async function sharedJava() {
  const pinned = JAVA.sha256[`${process.platform}-${process.arch}`]
  if (!pinned) throw new Error('The Firebase emulators need Java 21 or newer on the PATH.')
  const [platform, sha256] = pinned
  const folder = await cached(JAVA.release, async (work) => {
    console.log('Java 21 is not installed; downloading a runtime every checkout will share (about 50 MB, once).')
    const url = `https://github.com/adoptium/temurin21-binaries/releases/download/${encodeURIComponent(JAVA.release)}/OpenJDK21U-jre_${platform}_hotspot_${JAVA.file}.tar.gz`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Java download failed: ${res.status} ${url}`)
    const archive = Buffer.from(await res.arrayBuffer())
    if (createHash('sha256').update(archive).digest('hex') !== sha256) throw new Error(`Java download does not match its checksum: ${url}`)
    const file = join(work, 'java.tar.gz')
    writeFileSync(file, archive)
    run('tar', ['-xzf', file, '-C', work])
    rmSync(file)
  })
  const home = join(folder, readdirSync(folder).find((name) => name.startsWith('jdk-')))
  return process.platform === 'darwin' ? join(home, 'Contents', 'Home', 'bin') : join(home, 'bin')
}

const FIREBASE = process.platform === 'win32' ? 'firebase.cmd' : 'firebase'
const installed = (file) => process.env.PATH.split(delimiter).some((dir) => dir && existsSync(join(dir, file)))

// Returns the CLI to run and puts Java on this process's PATH, where the CLI
// looks for it.
export async function firebaseCli() {
  if (!hasJava()) process.env.PATH = `${await sharedJava()}${delimiter}${process.env.PATH}`
  if (installed(FIREBASE)) return FIREBASE
  const folder = await cached(`firebase-tools-${FIREBASE_TOOLS}`, (work) => {
    console.log(`The Firebase CLI is not installed; installing ${FIREBASE_TOOLS} where every checkout will share it (about 280 MB, once).`)
    run('npm', ['install', '--prefix', work, '--no-audit', '--no-fund', '--prefer-offline', `firebase-tools@${FIREBASE_TOOLS}`])
  })
  return join(folder, 'node_modules', '.bin', FIREBASE)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cli = await firebaseCli()
  const child = spawn(cli, process.argv.slice(2), { stdio: 'inherit', shell: process.platform === 'win32' })
  // Ctrl-C reaches the CLI by itself; wait for it to stop its emulators.
  process.on('SIGINT', () => {})
  process.on('SIGTERM', () => child.kill('SIGTERM'))
  child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 1))
}
