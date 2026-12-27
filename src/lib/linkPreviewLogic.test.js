// Intent (the request for link previews): a shared /solo/ or /game/ link shows its game's picture and name,
// and a room also its host's name and the seats left, and nothing else.
import { beforeAll, describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { GAME_TYPES, PARTY_LOBBY, buildChallengeRoom, buildPartyRoom, loadGameSetup } from './games'
import { previewGameOf } from './previewGameTable'
import games from './previewGames.json'
import { applyPreview, previewImagePath, roomIdOfPath, roomPreview, soloPreview } from './linkPreviewLogic'

// A challenge room's starting state comes with its game's setup chunk.
beforeAll(() => Promise.all(['tictactoe', 'connectfour'].map(loadGameSetup)))

const indexHtml = readFileSync('index.html', 'utf8')
const meta = (html, key) => new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`).exec(html)?.[1]
const asha = { name: 'Asha', avatar: null, playerId: 'uid-asha', now: 1_000 }
const ben = { name: 'Ben', joinedAt: 2_000, playerId: 'uid-ben', online: true }

describe('every game has its preview', () => {
  const entries = [...GAME_TYPES, PARTY_LOBBY]

  // A failure here after adding or renaming a game: run `npm run art:og`.
  it('keeps previewGames.json in step with the registry', () => {
    expect(games).toEqual(Object.fromEntries(entries.map(g => [g.type, previewGameOf(g)])))
  })

  it('has a picture for each', () => {
    expect(entries.filter(g => !existsSync(`public${previewImagePath(g.type)}`)).map(g => g.type)).toEqual([])
  })
})

describe('soloPreview', () => {
  it('names the game and points at its own picture', () => {
    const html = applyPreview(indexHtml, soloPreview('pong', games.pong), '/solo/pong')
    expect(meta(html, 'og:title')).toBe('PONG — Game Night')
    expect(meta(html, 'og:url')).toBe('https://game-night-91464.web.app/solo/pong')
    for (const key of ['og:image', 'twitter:image']) expect(meta(html, key)).toBe('https://game-night-91464.web.app/og/pong.jpg')
    expect(meta(html, 'og:image:type')).toBe('image/jpeg')
  })

  it('changes preview tags only, so the page loads as before', () => {
    const html = applyPreview(indexHtml, soloPreview('pong', games.pong), '/solo/pong')
    const withoutTags = (s) => s.replace(/<meta (?:property|name)="(?:og:|twitter:|description)[^>]*>/g, '')
    expect(withoutTags(html)).toBe(withoutTags(indexHtml))
  })
})

describe('roomPreview', () => {
  it('names the host, the game and the seat left in a new two-player room', () => {
    const room = buildChallengeRoom({ ...asha, gameType: 'connectfour' })
    expect(roomPreview(room, games)).toMatchObject({
      title: 'Asha invited you to CONNECT FOUR',
      description: '1 seat left · Open the link to play on Game Night, no account needed.',
      image: '/og/connectfour.jpg',
    })
  })

  it('offers watching once both seats are taken', () => {
    const room = buildChallengeRoom({ ...asha, gameType: 'connectfour' })
    room.players.O = ben
    expect(roomPreview(room, games).description).toBe('No seats left · Open the link to watch on Game Night, no account needed.')
  })

  it('counts a party against its own size', () => {
    const room = buildPartyRoom(asha)
    room.players['uid-ben'] = ben
    expect(roomPreview(room, games)).toMatchObject({ title: 'Asha invited you to a party', image: '/og/party.jpg' })
    expect(roomPreview(room, games).description).toMatch(/^2 seats left ·/)
  })

  it('keeps a party that came in with more than four at its own size', () => {
    const room = { ...buildPartyRoom(asha), partyCap: 6 }
    for (let i = 2; i <= 5; i++) room.players[`uid-${i}`] = { ...ben, playerId: `uid-${i}` }
    expect(roomPreview(room, games).description).toMatch(/^1 seat left ·/)
  })

  // Asked for: all six friends stay in, so an away friend's seat is not offered.
  it('offers no away friend\'s seat in a party of six with no saved size', () => {
    const room = buildPartyRoom(asha)
    delete room.partyCap
    for (let i = 2; i <= 6; i++) room.players[`uid-${i}`] = { ...ben, playerId: `uid-${i}` }
    room.players['uid-6'] = { ...room.players['uid-6'], online: false, offlineAt: 0 }
    expect(roomPreview(room, games).description).toMatch(/^No seats left ·/)
  })

  it('counts the waiting queue while a party plays a two-player game', () => {
    const room = {
      gameType: 'pong', status: 'playing', partyRoom: true, partyCap: 4, hostUid: 'uid-cara',
      players: { X: { name: 'Asha', joinedAt: 1_000, playerId: 'uid-asha' }, O: ben },
      queue: { 'uid-cara': { name: 'Cara', at: 3_000 } },
    }
    expect(roomPreview(room, games).description).toMatch(/^1 seat left ·/)
  })

  it('has no seats in a locked party', () => {
    const locked = { ...buildPartyRoom(asha), locked: true }
    expect(roomPreview(locked, games).description).toMatch(/^No seats left ·/)
  })

  // The invite screen says such a friend joins next round.
  it('keeps the free seats of a party in the middle of a game', () => {
    const room = { ...buildPartyRoom(asha), gameType: 'trivia', status: 'playing' }
    room.players['uid-ben'] = ben
    expect(roomPreview(room, games).description).toMatch(/^2 seats left ·/)
  })

  it('frees the seat of a player gone past the grace window', () => {
    const room = buildPartyRoom(asha)
    room.players['uid-ben'] = { ...ben, online: false, offlineAt: 2_000 }
    expect(roomPreview(room, games).description).toMatch(/^3 seats left ·/)
  })

  it('carries nothing else from the room', () => {
    const room = buildPartyRoom(asha)
    room.players['uid-ben'] = ben
    room.chatLog = { m1: { name: 'Ben', text: 'the word is giraffe' } }
    room.round = { secret: 'giraffe' }
    const card = JSON.stringify(roomPreview(room, games))
    for (const hidden of ['Ben', 'giraffe', 'uid-']) expect(card).not.toContain(hidden)
  })

  it('escapes a host name written to break out of the tag', () => {
    const room = buildChallengeRoom({ ...asha, name: '"><script>x' })
    const html = applyPreview(indexHtml, roomPreview(room, games), '/game/ABC123')
    expect(meta(html, 'og:title')).toBe('&quot;&gt;&lt;script&gt;x invited you to TIC TAC TOE')
    expect(html).not.toContain('<script>x')
  })

  it('keeps a dollar sign in a name as typed', () => {
    const room = buildChallengeRoom({ ...asha, name: "$& $'" })
    const html = applyPreview(indexHtml, roomPreview(room, games), '/game/ABC123')
    expect(meta(html, 'og:title')).toBe('$&amp; $&#39; invited you to TIC TAC TOE')
  })

  // Rules don't screen names written straight to the database.
  it('never shows a denied name', () => {
    const room = buildChallengeRoom({ ...asha, name: 'fuck' })
    expect(roomPreview(room, games).title).toBe('A friend invited you to TIC TAC TOE')
  })

  it('leaves the general card for a missing room or an unknown game', () => {
    expect(roomPreview(null, games)).toBeNull()
    expect(roomPreview({ gameType: 'constructor' }, games)).toBeNull()
  })
})

describe('roomIdOfPath', () => {
  it('takes a room id and refuses anything that is another database path', () => {
    expect(roomIdOfPath('/game/ABC123')).toBe('ABC123')
    for (const path of ['/game/', '/game/ABC123/players', '/game/a.b', '/game/%2F', '/solo/pong']) expect(roomIdOfPath(path)).toBeNull()
  })
})
