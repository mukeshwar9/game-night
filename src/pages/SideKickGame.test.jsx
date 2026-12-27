import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import SideKickGame, { DustKickGame } from './SideKickGame'

// Hoisted: sounds.js reads localStorage while it is imported.
vi.hoisted(() => { globalThis.localStorage = { getItem: () => null, setItem: () => {} } })

// A two-player race as the room held it once it was over. Maya's id sorts before
// Arjun's, and she finished last.
const MAYA = 'sqHE5wJzgUWfPqMNFqkViJE4kRtv'
const ARJUN = 'txbTFu7Zs0gXGMaPQWnvIzxHnWTR'
const finishedRoom = (gameType, track) => ({
  gameType,
  status: 'finished',
  cupRaces: 1,
  players: {
    [MAYA]: { name: 'Maya', playerId: MAYA, avatar: 'K16b7021000018b0001720120', joinedAt: 1798405663624, online: true },
    [ARJUN]: { name: 'Arjun', playerId: ARJUN, avatar: 'K11b7021000018b0062890110', joinedAt: 1798405664984, online: true },
  },
  scores: { [MAYA]: 0, [ARJUN]: 2 },
  winner: ARJUN,
  round: {
    id: 'rmy6casawph0m', gameType, track, seed: 909190783, startedAt: 1798405665224, endsAt: 1798405667429,
    racers: { [MAYA]: true, [ARJUN]: true },
    stats: { rmy6casawph0m: { bot1: { z: 2033, fin: 61420 }, [ARJUN]: { z: 1814, fin: 63870 }, bot2: { z: 2283, fin: 67150 }, [MAYA]: { z: 1533, fin: 69900 } } },
  },
  raceResult: {
    roundId: 'rmy6casawph0m', gameType, at: 1798405668498,
    order: [ARJUN, MAYA], ranks: { [ARJUN]: 1, [MAYA]: 2 }, scores: { [ARJUN]: 63870, [MAYA]: 69900 },
    points: { [ARJUN]: 2, [MAYA]: 0 },
    grid: ['bot1', ARJUN, 'bot2', MAYA],
  },
})

// Bug: the podium stood riders in the order of their ids, so the last one home
// could be on step 1 and a bot was never above a person.
it.each([
  ['Side Kick', SideKickGame, 'sidekick', 'meadow', ['1ST PLUM, 1:01.42', '2ND ARJUN (you), 1:03.87', '3RD RUBY, 1:07.15']],
  ['Dust Kick', DustKickGame, 'dustkick', 'canyon', ['1ST SADIE, 1:01.42', '2ND ARJUN (you), 1:03.87', '3RD CLINT, 1:07.15']],
])('%s online: the podium stands everyone in finishing order, bots included', (_, Game, gameType, track, steps) => {
  const game = finishedRoom(gameType, track)
  const html = renderToStaticMarkup(<Game gameId="KCUXHT" game={game} mySeat={ARJUN} players={game.players} />)
  const [, podium] = html.match(/data-testid="sidekick-podium"(.*?)data-testid="sidekick-cup"/s)
  expect([...podium.matchAll(/aria-label="(\d\w\w [^"]+)"/g)].map(([, label]) => label).sort()).toEqual(steps)
})
