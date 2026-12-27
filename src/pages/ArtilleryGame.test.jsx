import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import ArtilleryGame from './ArtilleryGame'

// Hoisted: sounds.js reads localStorage while it is imported.
vi.hoisted(() => { globalThis.localStorage = { getItem: () => null, setItem: () => {} } })

// One online match as the room held it: before the first shot, after it, and
// once Maya's fourth shot had finished Arjun's tank.
const start = {
  gameType: 'artillery',
  status: 'playing',
  currentTurn: 'X',
  artillerySeed: 346025044,
  players: {
    X: { name: 'Maya', playerId: 'pOJ48AgDNYnzI6d3XnYE5TNdXBKW', avatar: 'K19g056210000b90193420190', joinedAt: 1798413671402 },
    O: { name: 'Arjun', playerId: 'HrIyUCHD9Wgu5luFgy8LhfXF0bev', avatar: 'K122c021000014b0069980190', joinedAt: 1798413673536 },
  },
  scores: { X: 0, O: 0 },
}
const firstShot = { '-P9tnjQ_9Ffnjm7-748h': { by: 'X', angleDeg: 51, power: 69 } }
const afterOneShot = { ...start, currentTurn: 'O', artilleryShots: firstShot }
const over = {
  ...start,
  status: 'finished',
  currentTurn: 'O',
  winner: 'X',
  scores: { X: 1, O: 0 },
  artilleryShots: {
    ...firstShot,
    '-P9tnkSTnGlcFaBj4pZj': { by: 'O', angleDeg: 5, power: 44 },
    '-P9tnkzpTVkamvqSM6mO': { by: 'X', angleDeg: 43, power: 76 },
    '-P9tnlVqg5C3aiXAPhGY': { by: 'O', angleDeg: 5, power: 41 },
    '-P9tnm3JVDXr_8WQh2di': { by: 'X', angleDeg: 36, power: 85 },
    '-P9tnmix3GMALs2_blFk': { by: 'O', angleDeg: 5, power: 35 },
    '-P9tnoLjAuRItV_nNrX6': { by: 'X', angleDeg: 47, power: 63 },
  },
}

const statusFor = (mySymbol, game) => {
  const html = renderToStaticMarkup(<ArtilleryGame gameId="2YE6AN" game={game} mySymbol={mySymbol} opponentOnline />)
  return [...html.matchAll(/>([^<>]* (?:TURN|WINS?!))</g)].map(([, text]) => text.replaceAll('&#x27;', "'"))
}

// Bug: the status label got no turn, no players and seat X for a watcher, so
// everyone read "OPPONENT'S TURN", the shooter included, the loser read
// "X WINS!" and a watcher read "YOU WIN!".
it.each([
  ['the first player', 'X', ['YOUR TURN', "ARJUN'S TURN", 'YOU WIN!']],
  ['the second player', 'O', ["MAYA'S TURN", 'YOUR TURN', 'MAYA WINS!']],
  ['a watcher', null, ["MAYA'S TURN", "ARJUN'S TURN", 'MAYA WINS!']],
])('Artillery online: %s reads whose turn it is and who won', (_, mySymbol, expected) => {
  expect([start, afterOneShot, over].map(game => statusFor(mySymbol, game))).toEqual(expected.map(text => [text]))
})
