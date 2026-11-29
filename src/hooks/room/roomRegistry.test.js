import { describe, it, expect, beforeAll, vi } from 'vitest'

// The registry fields the room page (Game.jsx + these hooks) relies on.
// games.js pulls in modules that touch localStorage at load time
// (src/lib/sounds.js) — stub it before the dynamic import.
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = { getItem: () => null, setItem: () => {} }
}

const LAZY = Symbol.for('react.lazy')
let GAME_TYPES, getGameConfig, runPigSeedProtocol, runPigRoomEffect, runPigRollResolver

beforeAll(async () => {
  let loadGameSetup
  ;({ GAME_TYPES, getGameConfig, loadGameSetup } = await import('../../lib/games'))
  // Move hooks and starting states come with each game's setup chunk.
  await Promise.all(GAME_TYPES.map(t => loadGameSetup(t.type)))
  ;({ runPigSeedProtocol, runPigRoomEffect, runPigRollResolver } = await import('./pigSeedProtocol'))
})

describe('registry components are code-split', () => {
  it('gives every custom game a lazy Page', () => {
    for (const cfg of GAME_TYPES.filter(c => c.custom)) {
      expect(cfg.Page?.$$typeof, cfg.type).toBe(LAZY)
    }
  })

  it('gives every registry-board game a lazy BoardComponent', () => {
    for (const cfg of GAME_TYPES.filter(c => !c.custom)) {
      expect(cfg.BoardComponent?.$$typeof, cfg.type).toBe(LAZY)
    }
  })
})

describe('per-game room fields', () => {
  it('seeds rolls for both Pig variants only', () => {
    const seeded = GAME_TYPES.filter(c => c.rollFace).map(c => c.type).sort()
    expect(seeded).toEqual(['dice', 'dice-big'])
    for (const t of seeded) expect(getGameConfig(t).roomEffect).toBe(runPigRoomEffect)
  })

  it('tracks Blockade moves by counter and tightens Chain Reaction', () => {
    expect(getGameConfig('blockade').moveCountKey).toBe('blockadeMoves')
    expect(GAME_TYPES.filter(c => c.compactLayout).map(c => c.type)).toEqual(['chainreaction'])
  })
})

describe('runPigRollResolver', () => {
  const room = {
    gameType: 'dice', status: 'playing', currentTurn: 'X', diceSeed: 'ab'.repeat(32),
    diceScoreX: 0, diceScoreO: 0, diceTurnScore: 0, diceRollIndex: 3,
    diceRoll: { i: 3, by: 'X', at: 1_700_000_000_123 },
  }

  it('resolves a pending roll once per request, from either seat', async () => {
    const transact = vi.fn(async fn => fn({ ...room }))
    const memo = {}
    runPigRollResolver({ game: room, mySymbol: 'O', memo, transact })
    runPigRollResolver({ game: room, mySymbol: 'O', memo, transact })
    expect(transact).toHaveBeenCalledTimes(1)
    const next = await transact.mock.results[0].value
    expect(next.diceRollIndex).toBe(4)
  })

  it('leaves rooms with nothing pending, spectators and finished rooms alone', () => {
    const transact = vi.fn(async () => {})
    runPigRollResolver({ game: { ...room, diceRollIndex: 4 }, mySymbol: 'X', memo: {}, transact })
    runPigRollResolver({ game: room, mySymbol: null, memo: {}, transact })
    runPigRollResolver({ game: { ...room, status: 'finished' }, mySymbol: 'X', memo: {}, transact })
    expect(transact).not.toHaveBeenCalled()
  })

  it('retries after a failed transaction', async () => {
    const transact = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({})
    const memo = {}
    runPigRollResolver({ game: room, mySymbol: 'X', memo, transact })
    await Promise.resolve(); await Promise.resolve()
    runPigRollResolver({ game: room, mySymbol: 'X', memo, transact })
    expect(transact).toHaveBeenCalledTimes(2)
  })
})

describe('runPigSeedProtocol', () => {
  it('runs commit, contribute, reveal and derive in turn', async () => {
    const memoX = {}
    const memoO = {}
    const room = { status: 'playing', players: { X: {}, O: {} } }
    const writes = []
    const write = (patch) => { writes.push(patch); Object.assign(room, patch); return Promise.resolve() }

    runPigSeedProtocol({ game: { ...room }, gameId: 'G', mySymbol: 'X', memo: memoX, write })
    await vi.waitFor(() => expect(room.diceSeedCommitX).toBeTruthy())
    runPigSeedProtocol({ game: { ...room }, gameId: 'G', mySymbol: 'O', memo: memoO, write })
    await vi.waitFor(() => expect(room.diceSeedB).toBeTruthy())
    runPigSeedProtocol({ game: { ...room }, gameId: 'G', mySymbol: 'X', memo: memoX, write })
    await vi.waitFor(() => expect(room.diceSeedRevealX).toBe(memoX.seedA))
    runPigSeedProtocol({ game: { ...room }, gameId: 'G', mySymbol: 'X', memo: memoX, write })
    await vi.waitFor(() => expect(room.diceSeed).toBeTruthy())
    expect(writes.map(w => Object.keys(w)[0]))
      .toEqual(['diceSeedCommitX', 'diceSeedB', 'diceSeedRevealX', 'diceSeed'])
  })

  it('does nothing outside a live round or for spectators', () => {
    const write = vi.fn(() => Promise.resolve())
    runPigSeedProtocol({ game: { status: 'finished', players: { O: {} } }, gameId: 'G', mySymbol: 'X', memo: {}, write })
    runPigSeedProtocol({ game: { status: 'playing', players: { O: {} } }, gameId: 'G', mySymbol: null, memo: {}, write })
    expect(write).not.toHaveBeenCalled()
  })

  it('re-arms the coin flip once a reset clears the seed state', async () => {
    const memo = {}
    const write = vi.fn(() => Promise.resolve())
    const cleared = { status: 'playing', players: { O: {} } }
    runPigSeedProtocol({ game: cleared, gameId: 'G', mySymbol: 'X', memo, write })
    await vi.waitFor(() => expect(memo.busy).toBe(false))
    runPigSeedProtocol({ game: cleared, gameId: 'G', mySymbol: 'X', memo, write })
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2))
    expect(Object.keys(write.mock.calls[1][0])).toEqual(['diceSeedCommitX'])
  })
})
