// Intent: the v1 line-up the owner chose. No list offers a hidden game, every
// hidden game's link still opens, near-copies sit on one card, and one game
// count is quoted everywhere.
import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const stored = new Map()
globalThis.localStorage = {
  getItem: (k) => stored.get(k) ?? null,
  setItem: (k, v) => { stored.set(k, String(v)) },
  removeItem: (k) => { stored.delete(k) },
}

const HIDDEN = [
  'sim', 'chomp', 'quarto', 'loa', 'yavalath', 'tictactoe4', 'connectfour5', 'sumo', 'spaceduel',
  'twotruths', 'bluff', 'lanterns', 'docking', 'verbalmemory', 'nback', 'splitsignal',
  'ataxx', 'breakthrough', 'kamisado', 'orderchaos', 'santorini', 'hex',
]
// card → the games folded under it by this line-up
const FOLDS = {
  wordduel: ['wordrace', 'wordcoop'],
  sidekick: ['dustkick'],
  archery: ['archery4'],
  gomokuswap: ['gomoku'],
  simon: ['chimp', 'numbermemory', 'visualmemory', 'cupshuffle', 'whatchanged', 'kimsgame', 'nametags'],
}
const hidden = new Set(HIDDEN)
const offered = (types) => types.filter(t => hidden.has(t))

let games, scope, search, party, vote, night, onePhone, matchmaking, favorites, recent, tags, rules
beforeAll(async () => {
  games = await import('./games')
  // Starting states come with each game's setup chunk (games.js loadGameSetup).
  await Promise.all(games.GAME_TYPES.map(t => games.loadGameSetup(t.type)))
  scope = await import('./pickerScope')
  search = await import('./gameSearch')
  party = await import('./partyLogic')
  vote = await import('./partyVoteLogic')
  night = await import('./localNightLogic')
  onePhone = await import('./onePhoneLogic')
  matchmaking = await import('./matchmaking')
  favorites = await import('./favorites')
  recent = await import('./recentRail')
  tags = {
    headline: (await import('./adLanding')).HEADLINE_GAMES.map(g => g.type),
    startHere: (await import('./catalogTags')).START_HERE,
    daily: (await import('./memoryDailyLogic')).DAILY_MEMORY_GAMES,
    playground: (await import('./playgroundLogic')).STATIONS.map(s => s.type),
  }
  rules = await import('./rules')
})

describe('no list offers a hidden game', () => {
  it('catalogue, in-room switcher and solo hub', () => {
    const scopes = [
      scope.makePickerScope(),
      scope.makePickerScope({ excludeType: 'tictactoe' }),
      scope.makePickerScope({ excludeType: 'simon' }),
      scope.makePickerScope({ excludeType: 'sketch', crossFamily: true }),
      scope.makePickerScope({ allowTypes: games.GAME_TYPES.map(g => g.type) }),
    ]
    for (const s of scopes) {
      expect(offered(games.GAME_TYPES.filter(t => !s.isHidden(t)).map(t => t.type))).toEqual([])
      expect(offered(games.GAME_TYPES.flatMap(t => s.variantsFor(t.type)).map(t => t.type))).toEqual([])
    }
  })

  it('search, by any hidden game\'s own name', () => {
    for (const type of HIDDEN) {
      const label = games.getGameConfig(type).label
      expect(offered(search.searchGames(label).map(t => t.type)), label).toEqual([])
    }
  })

  it('party lobby, party vote, one-phone, night and public lobby', () => {
    for (const n of [1, 2, 3, 4, 8]) {
      const g = party.groupPickerForParty(games.GAME_TYPES, n)
      expect(offered([...g.all, ...g.rotate, ...g.short.map(s => s.cfg)].map(t => t.type))).toEqual([])
      expect(offered(vote.tableCards({ cards: HIDDEN, extra: { ...HIDDEN } }, games.GAME_TYPES, n).map(c => c.type))).toEqual([])
      expect(offered(night.dealPool(games.GAME_TYPES, games.supportsLocalPlay, n))).toEqual([])
      expect(offered(onePhone.gamesForCount(games.GAME_TYPES, n, games.supportsLocalPlay).map(t => t.type))).toEqual([])
    }
    expect(offered(matchmaking.getPublicGameTypes().map(t => t.type))).toEqual([])
    for (const type of HIDDEN) expect(matchmaking.isPublicGameType(type), type).toBe(false)
  })

  it('favorites and JUMP BACK IN, which keep what a player stored', () => {
    stored.set('gn-favs', JSON.stringify(['sumo', 'pong']))
    expect(favorites.getFavorites()).toEqual(['pong'])
    favorites.toggleFavorite('tron')
    expect(JSON.parse(stored.get('gn-favs'))).toEqual(['sumo', 'pong', 'tron'])
    stored.set('gn-recent-plays', JSON.stringify([{ type: 'sumo', mode: 'solo', ts: 2 }, { type: 'pong', mode: 'solo', ts: 1 }]))
    expect(recent.readRecent().map(r => r.type)).toEqual(['pong'])
  })

  it('hand-picked rows, the playground and DAILY MEMORY', () => {
    for (const list of Object.values(tags)) expect(offered(list)).toEqual([])
    expect(tags.daily.every(t => games.isKnownGameType(t))).toBe(true)
  })
})

describe('a hidden game\'s link still opens', () => {
  it('resolves to itself with a fresh room and rules', () => {
    for (const type of HIDDEN) {
      expect(games.isKnownGameType(type), type).toBe(true)
      expect(games.getGameConfig(type).type, type).toBe(type)
      expect(games.freshGameState(type, {}), type).toBeTruthy()
      expect(rules.getRules(type), type).toBeTruthy()
    }
  })
})

describe('folded games sit on one card', () => {
  it('each is a mode of its card, and the card offers it', () => {
    for (const [card, folded] of Object.entries(FOLDS)) {
      const modes = scope.makePickerScope().variantsFor(card).map(t => t.type)
      expect(modes, card).toEqual(expect.arrayContaining(folded))
      expect(games.getGameConfig(card).variantOf, card).toBeUndefined()
    }
  })

  it('MEMORY and GOMOKU are the names on those cards', () => {
    expect(games.cardName(games.getGameConfig('simon'))).toBe('MEMORY')
    expect(games.cardName(games.getGameConfig('gomokuswap'))).toBe('GOMOKU')
    expect(search.searchGames('memory').map(t => t.type)).toContain('simon')
  })

  it('the room of a folded card\'s own game still lists the other games of that card', () => {
    const s = scope.makePickerScope({ excludeType: 'simon' })
    expect(games.GAME_TYPES.filter(t => !s.isHidden(t)).map(t => t.type)).toEqual(expect.arrayContaining(FOLDS.simon))
  })

  it('the party lobby asks which game, for as many as can start it', () => {
    const modes = (type, n) => party.partyModes(games.GAME_TYPES, games.getGameConfig(type), n).map(t => t.type)
    expect(modes('archery', 4)).toEqual(['archery4'])
    expect(modes('sidekick', 3)).toEqual(['dustkick'])
    expect(modes('tictactoe', 2)).toEqual([])
    const g = party.groupPickerForParty(games.GAME_TYPES, 2)
    expect(party.filterPartyGroups(g, 'chimp').all.map(t => t.type)).toContain('simon')
  })
})

describe('one game count', () => {
  it('is 65 cards', () => {
    expect(games.GAME_COUNT).toBe(65)
    const s = scope.makePickerScope()
    expect(games.GAME_TYPES.filter(t => !s.isHidden(t))).toHaveLength(65)
  })

  it('is the figure the link preview and the install manifest quote', () => {
    for (const file of ['../../index.html', '../../vite.config.js']) {
      const quoted = [...readFileSync(new URL(file, import.meta.url), 'utf8').matchAll(/(\d+)\+? quick games/g)].map(m => Number(m[1]))
      expect(quoted.length, file).toBeGreaterThan(0)
      expect(new Set(quoted), file).toEqual(new Set([games.GAME_COUNT]))
    }
  })
})
