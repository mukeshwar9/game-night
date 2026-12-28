// Writes a modified client could make must be refused, and the writes the app
// itself makes must still be accepted.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { freshGameState, loadGameSetup } from '../../src/lib/games.js'
import { kickPatch } from '../../src/lib/nightLogic.js'
import { assertFails, assertSucceeds, dbAs, gameNode, partyNode, seed, rulesEnvFor } from './helpers.js'

const ALICE = 'alice'
const BOB = 'bob'
const CAROL = 'carol'

const T = rulesEnvFor({ beforeAll, afterEach, afterAll })
const as = (uid) => dbAs(T.env, uid)
const put = (path, value) => seed(T.env, path, value)

const VERIFIED = ['tictactoe', 'tictactoe4', 'connectfour', 'connectfour5', 'gomoku', 'gomokuswap', 'hex', 'sim', 'reversi', 'orderchaos']
// freshGameState throws until the game's setup chunk has loaded.
beforeAll(() => Promise.all(VERIFIED.map(loadGameSetup)))
const empty = ['', '', '', '', '', '', '', '', '']
const board = (stones) => empty.map((_, i) => stones[i] || '')

// First round (0-0): X opened in the corner and O is to move.
const firstRound = (extra = {}) => gameNode({
  x: ALICE, o: BOB, status: 'playing',
  extra: { currentTurn: 'O', board: board({ 0: 'X' }), lastMove: 0, ...extra },
})

describe('a player cannot step around the only-on-your-turn check', () => {
  it('refuses the off-turn player every way of taking the turn or ending the round', async () => {
    await put('games/g1', firstRound())
    const x = as(ALICE).ref('games/g1')
    await assertFails(x.update({ currentTurn: 'X' }))
    await assertFails(x.update({ 'board/1': 'X' }))
    await assertFails(x.update({ 'board/1': 'X', lastMove: null }))
    await assertFails(x.update({ lastMove: 2 }))
    await assertFails(x.update({ winner: 'X' }))
    await assertFails(x.update({ status: 'finished', winner: 'X', 'scores/X': 1 }))
    await assertFails(x.update({ status: 'waiting' }))
    await assertFails(x.update({ board: board({ 0: 'X', 1: 'X', 2: 'X', 3: 'O', 4: 'O' }), currentTurn: 'X', lastMove: 2, winner: 'X', status: 'finished', 'scores/X': 1 }))
  })

  it('refuses stones placed ahead of a round, or written along with a game switch', async () => {
    const x = (id) => as(ALICE).ref(`games/${id}`)
    await put('games/waiting', gameNode({ x: ALICE, o: BOB, status: 'waiting' }))
    await assertFails(x('waiting').update({ 'board/0': 'X', 'board/1': 'X' }))
    await put('games/finished', firstRound({ status: 'finished', winner: 'draw' }))
    await assertFails(x('finished').update({ board: board({ 0: 'X', 1: 'X' }), status: 'playing', winner: null, lastMove: null }))
    await put('games/switch', firstRound())
    await assertFails(x('switch').update({ gameType: 'connectfour', board: ['X', 'X', 'X'], currentTurn: 'X', lastMove: null }))
  })

  it('accepts the moves of the player on turn, including the winning one', async () => {
    await put('games/g1', firstRound())
    await assertSucceeds(as(BOB).ref('games/g1').update({ 'board/4': 'O', currentTurn: 'X', lastMove: 4 }))
    await assertSucceeds(as(ALICE).ref('games/g1').update({ 'board/1': 'X', 'board/2': 'X', currentTurn: 'O', lastMove: 2, winner: 'X', status: 'finished', winningLine: [0, 1, 2], 'scores/X': 1 }))
  })

  const aliceSeat = { name: 'Alice', joinedAt: 1, playerId: ALICE }
  const bobSeat = { name: 'Bob', joinedAt: 2, playerId: BOB }

  it('refuses the waiting player exchanging seats with the player on turn', async () => {
    await put('games/g1', firstRound())
    await assertFails(as(ALICE).ref('games/g1').update({ 'players/X': bobSeat, 'players/O': aliceSeat }))
  })

  it('refuses a removal that keeps the removed player in the room to be seated again', async () => {
    await put('games/g1', firstRound({ hostUid: ALICE }))
    const removal = { 'kicked/bob': true, 'players/O': null, lastMove: null, currentTurn: 'X' }
    await assertFails(as(ALICE).ref('games/g1').update({ ...removal, 'queue/bob': { playerId: BOB, name: 'Bob', at: 1 } }))
    await assertFails(as(ALICE).ref('games/g1').update({ ...removal, 'players/bob': bobSeat }))
  })

  it('refuses turning a room into a party room to use the starter swap', async () => {
    await put('games/g1', firstRound({ currentTurn: 'X', board: board({}), lastMove: null, startsAt: Date.now() }))
    await assertFails(as(BOB).ref('games/g1').update({ partyRoom: true }))
  })

  it('lets the host remove the player on turn and seat the next in line', async () => {
    const room = firstRound({ hostUid: ALICE, partyRoom: true, queue: { carol: { playerId: CAROL, name: 'Carol', joinedAt: 3, at: 1 } } })
    await put('games/g1', room)
    const { updates } = kickPatch(room, BOB, false, 10)
    const fresh = freshGameState('tictactoe')
    delete fresh.kicked
    await assertSucceeds(as(ALICE).ref('games/g1').update({
      ...fresh, ...updates, scores: { X: 0, O: 0 }, winner: null, winningLine: null, starter: 'X', status: 'playing', currentTurn: 'X',
    }))
  })

  it('lets the waiting player claim the round only once the player on turn has gone', async () => {
    const claim = { winner: 'X', status: 'finished', 'scores/X': 1 }
    await put('games/here', firstRound({ presence: { O: { online: true, conns: { c1: 1 } } } }))
    await assertFails(as(ALICE).ref('games/here').update(claim))
    await put('games/gone', firstRound({ presence: { O: { online: false, leftAt: 5 } } }))
    await assertSucceeds(as(ALICE).ref('games/gone').update(claim))
  })

  it('still lets others write their own entries while a turn is running', async () => {
    await put('games/g1', firstRound())
    await assertSucceeds(as(ALICE).ref('games/g1/presence/X').update({ online: true, awayAt: 1 }))
    await assertSucceeds(as(CAROL).ref('games/g1/spectators/carol/c1').set({ name: 'Carol', at: 1 }))
    await assertSucceeds(as(ALICE).ref('games/g1').update({ lastActivityAt: 7 }))
  })

  it('lets the party starter swap during the countdown, and not after it', async () => {
    const countdown = (startsAt) => gameNode({
      x: ALICE, o: BOB, status: 'playing',
      extra: { currentTurn: 'X', starter: 'X', partyRoom: true, hostUid: ALICE, startsAt },
    })
    await put('games/early', countdown(Date.now()))
    await assertSucceeds(as(BOB).ref('games/early').update({ currentTurn: 'O', starter: 'O' }))
    await put('games/late', countdown(Date.now() - 60_000))
    await assertFails(as(BOB).ref('games/late').update({ currentTurn: 'O', starter: 'O' }))
  })

  it('lets the host remove the player on turn, which restarts the match', async () => {
    const room = firstRound({ hostUid: ALICE, scores: { X: 1, O: 0 } })
    await put('games/g1', room)
    const { updates } = kickPatch(room, BOB, false, 10)
    const fresh = freshGameState('tictactoe')
    delete fresh.kicked
    await assertSucceeds(as(ALICE).ref('games/g1').update({
      ...fresh, ...updates, scores: { X: 0, O: 0 }, winner: null, winningLine: null, starter: 'X', status: 'waiting', currentTurn: 'X',
    }))
  })

  // The other game keeps its own board rules, so it is where stones could be parked.
  const parked = { gameType: 'checkers', currentTurn: 'O' }

  it('refuses switching to another game and back over the old stones', async () => {
    await put('games/g1', firstRound())
    const x = as(ALICE).ref('games/g1')
    await assertSucceeds(x.update(parked))
    await assertFails(x.update({ gameType: 'tictactoe', currentTurn: 'X' }))
    await assertFails(x.update({ gameType: 'tictactoe' }))
    await assertSucceeds(x.update({ gameType: 'tictactoe', board: empty, lastMove: null, currentTurn: 'X' }))
  })

  it('refuses reopening a finished round over its stones, directly or through the waiting room', async () => {
    await put('games/g1', firstRound({ status: 'finished', winner: 'draw' }))
    const x = as(ALICE).ref('games/g1')
    await assertFails(x.update({ status: 'playing', winner: null, currentTurn: 'X' }))
    await assertFails(x.update({ status: 'playing' }))
    await assertSucceeds(x.update({ status: 'waiting', winner: null, currentTurn: 'X' }))
    await assertFails(x.update({ status: 'playing' }))
  })

  it('refuses removing the opponent and seating them again over the old stones', async () => {
    await put('games/g1', firstRound({ hostUid: ALICE, partyRoom: true }))
    const x = as(ALICE).ref('games/g1')
    const removal = { 'kicked/bob': true, 'players/O': null, lastMove: null, currentTurn: 'X' }
    await assertFails(x.update(removal))
    await assertSucceeds(x.update({ ...removal, status: 'waiting' }))
    await assertSucceeds(x.update({ 'kicked/bob': null }))
    await assertSucceeds(as(BOB).ref('games/g1/queue/bob').set({ playerId: BOB, name: 'Bob', at: 1 }))
    await assertFails(x.update({ 'players/O': bobSeat, 'queue/bob': null, status: 'playing' }))
    await assertSucceeds(x.update({ 'players/O': bobSeat, 'queue/bob': null, status: 'playing', board: empty }))
  })

  it('refuses a move that also exchanges the seats, which would keep the turn', async () => {
    await put('games/g1', firstRound())
    const move = { 'board/4': 'O', lastMove: 4, currentTurn: 'X' }
    await assertFails(as(BOB).ref('games/g1').update({ ...move, 'players/X': bobSeat, 'players/O': aliceSeat }))
    await assertSucceeds(as(BOB).ref('games/g1').update(move))
  })

  it('refuses the party starter swap once a stone is down', async () => {
    await put('games/g1', firstRound({ lastMove: null, starter: 'X', partyRoom: true, hostUid: ALICE, startsAt: Date.now() }))
    await assertFails(as(ALICE).ref('games/g1').update({ currentTurn: 'X', starter: 'O' }))
  })

  it('refuses a removal marked before the stones went down', async () => {
    await put('games/g1', firstRound({ hostUid: ALICE, kicked: { bob: true }, queue: { carol: { playerId: CAROL, name: 'Carol', at: 1 } } }))
    const seated = { 'players/O': { name: 'Carol', joinedAt: 3, playerId: CAROL }, 'queue/carol': null }
    await assertFails(as(BOB).ref('games/g1').update(seated))
    await assertFails(as(ALICE).ref('games/g1').update({ ...seated, 'kicked/bob': true, lastMove: null, currentTurn: 'X' }))
  })

  it('refuses starting a round with nobody, or a seat that does not exist, on turn', async () => {
    const opening = { board: empty, lastMove: null, winner: null, status: 'playing' }
    const x = (id) => as(ALICE).ref(`games/${id}`)
    await put('games/finished', firstRound({ status: 'finished', winner: 'draw' }))
    await put('games/waiting', firstRound({ status: 'waiting', board: empty, lastMove: null }))
    await put('games/switched', firstRound(parked))
    for (const currentTurn of [null, 'alice']) {
      await assertFails(x('finished').update({ ...opening, currentTurn }))
      await assertFails(x('waiting').update({ status: 'playing', currentTurn }))
      await assertFails(x('switched').update({ ...opening, gameType: 'tictactoe', currentTurn }))
    }
    // The turn can also be deleted first and the start left without one.
    await assertSucceeds(x('waiting').update({ currentTurn: null }))
    await assertFails(x('waiting').update({ status: 'playing' }))
    await assertSucceeds(x('waiting').update({ status: 'playing', currentTurn: 'X' }))
  })

  it('refuses bringing a board won in another game back as a finished round', async () => {
    const won = { board: board({ 0: 'X', 1: 'X', 2: 'X', 3: 'O', 4: 'O' }), lastMove: 2 }
    const finish = { status: 'finished', winner: 'X', 'scores/X': 1 }
    await put('games/g1', firstRound(parked))
    const x = as(ALICE).ref('games/g1')
    await assertSucceeds(x.update(won))
    await assertFails(x.update({ gameType: 'tictactoe', ...finish }))
    await assertSucceeds(x.update({ winner: 'X' }))
    await assertSucceeds(x.update({ gameType: 'tictactoe', status: 'waiting' }))
    await assertFails(x.update({ status: 'finished', 'scores/X': 1 }))
    await assertFails(x.update({ status: 'finished' }))
  })

  it('refuses leaving a running round with nobody on turn', async () => {
    await put('games/g1', firstRound())
    await assertFails(as(BOB).ref('games/g1').update({ 'board/4': 'O', lastMove: 4, currentTurn: null }))
  })

  // The check is repeated on each field whose change can start a round, and
  // each copy names every cell, so each way in is tried over each cell.
  const carolNext = { carol: { playerId: CAROL, name: 'Carol', at: 1 } }
  const waysToStart = {
    'the first start': [{ status: 'waiting' }, () => ({ status: 'playing' })],
    'a game switch': [{ gameType: 'checkers' }, (gameType) => ({ gameType })],
    'the party starter swap': [{ partyRoom: true, startsAt: Date.now() + 60_000 }, () => ({ currentTurn: 'X' })],
    'a removal': [{ hostUid: ALICE, queue: carolNext }, () => ({ 'kicked/bob': true, 'players/O': { name: 'Carol', joinedAt: 3, playerId: CAROL }, 'queue/carol': null })],
  }

  it.each(Object.entries(waysToStart))('refuses %s over a stone on any cell, and accepts it on the opening board', async (_, [before, change]) => {
    for (const gameType of VERIFIED) {
      const start = freshGameState(gameType).board
      // Every cell of the largest board and of Reversi, whose centre opens
      // filled; for the others the last cell shows how far the check reaches.
      const cells = start.map((_, i) => i).filter((i) => ['gomoku', 'reversi'].includes(gameType) || i === start.length - 1)
      const room = (board) => firstRound({ gameType, lastMove: null, board, ...before })
      await put('games', {
        opening: room(start),
        ...Object.fromEntries(cells.map((i) => [`cell${i}`, room(start.map((cell, at) => (at !== i ? cell : cell === 'X' ? 'O' : 'X')))])),
      })
      await Promise.all(cells.map((i) => assertFails(as(ALICE).ref(`games/cell${i}`).update(change(gameType)))))
      await assertSucceeds(as(ALICE).ref('games/opening').update(change(gameType)))
    }
  }, 30_000)

  it.each(VERIFIED)('accepts a new %s room, a rematch and a switch to it', async (type) => {
    const fresh = freshGameState(type)
    const room = { ...gameNode({ x: ALICE }), board: null, currentTurn: null, ...fresh, gameType: type }
    await assertSucceeds(as(ALICE).ref('games/new').set(JSON.parse(JSON.stringify(room))))
    await put('games/done', firstRound({ gameType: type, status: 'finished', winner: 'X', scores: { X: 1, O: 0 } }))
    await assertSucceeds(as(ALICE).ref('games/done').update({ ...fresh, winner: null, winningLine: null, status: 'playing' }))
    await put('games/switch', firstRound({ gameType: 'checkers', board: ['x'] }))
    await assertSucceeds(as(ALICE).ref('games/switch').update({ ...fresh, gameType: type, winner: null, winningLine: null, scores: { X: 0, O: 0 }, status: 'playing' }))
    expect(fresh.lastMove).toBeNull()
  })
})

describe('a racer writes only their own race entries', () => {
  const race = (gameType) => partyNode({ uids: [ALICE, BOB], gameType, status: 'playing', extra: { round: { id: 'r1', seed: 7 } } })
  const report = { hearts: 3, v: 2, hits: 0, coins: 1, x: 400, y: 400 }

  it('refuses another racer’s Bamboozle result and accepts your own', async () => {
    await put('games/g1', race('bamboozle'))
    await assertFails(as(ALICE).ref('games/g1/round/stats/r1/bob').update({ ...report, out: 1 }))
    await assertFails(as(ALICE).ref('games/g1/round/stats/r1/bob/out').set(1))
    await assertSucceeds(as(ALICE).ref('games/g1/round/stats/r1/alice').update(report))
    await assertSucceeds(as(BOB).ref('games/g1/round/stats/r1/bob').update({ ...report, out: 3 }))
  })

  it.each(['bamboozle', 'chopchop', 'sidekick', 'dustkick', 'arrowsparty'])('refuses readying another player for %s', async (gameType) => {
    await put('games/g1', { ...race(gameType), status: 'waiting' })
    await assertFails(as(ALICE).ref('games/g1/round/ready/bob').set(true))
    await assertSucceeds(as(ALICE).ref('games/g1/round/ready/alice').set(true))
    // The ready toggle is a whole-room transaction that carries the others' marks.
    await assertSucceeds(as(BOB).ref('games/g1/round/ready').set({ alice: true, bob: true }))
  })
})

describe('shared nodes refuse fields the app never writes', () => {
  const big = 'x'.repeat(100_000)
  const room = () => gameNode({
    x: ALICE, o: BOB, status: 'playing',
    extra: {
      queue: { carol: { playerId: CAROL, name: 'Carol', at: 1 } },
      spectators: { carol: { c1: { name: 'Carol', at: 1 } } },
    },
  })

  it.each([
    ['players/X/junk'],
    ['presence/X/junk'],
    ['spectators/carol/c1/junk'],
    ['queue/carol/junk'],
  ])('refuses %s', async (path) => {
    await put('games/g1', room())
    const who = path.includes('carol') ? CAROL : ALICE
    await assertFails(as(who).ref(`games/g1/${path}`).set(big))
  })

  it('refuses extra fields on a chat line, a reaction and a race result', async () => {
    const now = { '.sv': 'timestamp' }
    const line = { by: ALICE, name: 'Alice', text: 'gg', ts: now, seat: 'X' }
    await put('games/g1', room())
    const g = as(ALICE).ref('games/g1')
    await assertFails(g.update({ 'chatLog/m1': { ...line, junk: big }, 'chatLast/alice': now }))
    await assertSucceeds(g.update({ 'chatLog/m2': line, 'chatLast/alice': now }))
    await assertFails(g.child('emote').set({ by: ALICE, glyph: 'x', ts: now, junk: big }))
    await assertSucceeds(g.child('emote').set({ by: ALICE, glyph: 'x', ts: now, name: 'Alice', spectator: false }))
    const result = { roundId: 'r1', gameType: 'reaction', at: 5, order: [ALICE], ranks: { alice: 1 } }
    await assertFails(g.child('raceResult').set({ ...result, junk: big }))
    await assertSucceeds(g.child('raceResult').set(result))
  })

  it('refuses extra fields on a public listing and an invite', async () => {
    await put('games/g1', gameNode({ x: ALICE, visibility: 'public' }))
    const listing = { gameId: 'g1', gameType: 'tictactoe', visibility: 'public', hostUid: ALICE, hostName: 'Alice', hostAvatar: 'cat', hostOnline: true, createdAt: Date.now(), updatedAt: Date.now(), expiresAt: Date.now() + 1000 }
    await assertFails(as(ALICE).ref('matchmaking/g1').set({ ...listing, junk: big }))
    await assertSucceeds(as(ALICE).ref('matchmaking/g1').set(listing))
    await put(`friends/${BOB}/${ALICE}`, { since: 1 })
    const invite = { gameId: 'g1', gameType: 'tictactoe', fromUid: ALICE, fromName: 'Alice', fromAvatar: 'cat', at: 5, kind: 'party', size: 1, cap: 4 }
    await assertFails(as(ALICE).ref('invites/bob/i1').set({ ...invite, junk: big }))
    await assertSucceeds(as(ALICE).ref('invites/bob/i1').set(invite))
  })

  it('refuses extra fields on feedback, and keeps the server’s triage through a status change', async () => {
    const now = { '.sv': 'timestamp' }
    const item = { type: 'bug', message: 'The board did not update.', page: '/games', by: ALICE, name: 'Alice', status: 'open', createdAt: now, updatedAt: now }
    const send = (extra) => as(ALICE).ref().update({ 'feedback/f1': { ...item, ...extra }, 'users/alice/lastFeedbackAt': now })
    await assertFails(send({ junk: big }))
    await assertFails(send({ triage: { label: 'bug' } }))
    await assertSucceeds(send({}))
    await put('feedback/f1/triage', { label: 'bug' })
    await put(`users/${CAROL}/admin`, true)
    await assertSucceeds(as(CAROL).ref('feedback/f1').update({ status: 'done', updatedAt: now }))
  })
})

describe('the first vote and the first JUST ONE clue are checked too', () => {
  const party = (gameType) => partyNode({ uids: [ALICE, BOB], gameType, status: 'playing', extra: { round: { id: 'r1', phase: 'vote' } } })
  const hash = 'ab'.repeat(32)

  it.each(['spyfair', 'chameleon'])('refuses a first %s vote that is not a short string', async (gameType) => {
    await put('games/g1', party(gameType))
    const mine = as(ALICE).ref('games/g1/round/votes/alice')
    await assertFails(mine.set('x'.repeat(5000)))
    await assertFails(mine.set({ nested: 'x' }))
    await assertFails(mine.set(7))
    await assertSucceeds(mine.set(BOB))
  })

  it('refuses a first clue without a proper hash, and oversized sealed text', async () => {
    await put('games/g1', party('justone'))
    const round = (path) => as(ALICE).ref(`games/g1/round/${path}`)
    await assertFails(round('clues/alice').set({ h: 'not a hash' }))
    await assertFails(round('clues/alice').set({ word: 'x'.repeat(5000) }))
    await assertSucceeds(round('clues/alice').set({ h: hash }))
    await assertFails(round('enc/alice').set({ iv: 'abc', ct: 'x'.repeat(5000) }))
    await assertFails(round('enc/alice').set({ junk: 'x' }))
    await assertSucceeds(round('enc/alice').set({ iv: 'abc', ct: 'def' }))
  })
})
