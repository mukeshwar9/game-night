// The command line of `npm run shot` (scripts/shot.mjs).

export const USAGE = `usage: npm run shot -- <path> [<path>...] [options]
       npm run shot -- --room "<game name>" [options]

  --room <name>      create a room for this game and join it, one screenshot per player
  --players <n>      players in the room (default 2)
  --screen <name>    phone (Pixel 7, default), small (360x640), desktop or tv
  --theme <id>       a theme id from src/lib/theme.js
  --steps <file>     .mjs whose default export gets { players, shot } and drives the pages
  --out <dir>        where the pictures go (default test-results/shots)
  --dev              use the dev server instead of the cached production build`

const SCREENS = ['phone', 'small', 'desktop', 'tv']
const VALUED = ['room', 'players', 'screen', 'theme', 'steps', 'out']

export function parseShotArgs(argv) {
  const options = { paths: [], players: 2, screen: 'phone', out: 'test-results/shots', dev: false }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) {
      if (!arg.startsWith('/')) throw new Error(`a path starts with "/", not "${arg}"`)
      options.paths.push(arg)
      continue
    }
    const name = arg.slice(2)
    if (name === 'dev') { options.dev = true; continue }
    if (!VALUED.includes(name)) throw new Error(`unknown option ${arg}`)
    const value = argv[++i]
    if (value === undefined || value.startsWith('--')) throw new Error(`${arg} needs a value`)
    options[name] = name === 'players' ? Number(value) : value
  }
  if (!SCREENS.includes(options.screen)) throw new Error(`--screen is one of ${SCREENS.join(', ')}`)
  if (!Number.isInteger(options.players) || options.players < 1 || options.players > 8) throw new Error('--players is 1 to 8')
  if (!options.room && !options.paths.length) throw new Error('name a path such as / or a --room')
  if (options.room && options.paths.length) throw new Error('give paths or --room, not both')
  return options
}
