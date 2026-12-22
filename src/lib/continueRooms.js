// @ts-check
// "Continue playing" — enrich the local gn-rooms list (raw room codes) with live
// status pulled from Firebase, so Home can show a rich resume row instead of a
// bare code. Pure helpers (deriveChip/getOpponent) take game+identity and are
// unit-tested without any Firebase mocking; fetchContinueRooms is the thin I/O
// wrapper that follows the get(ref(db, ...)) pattern from social.js.

import { ref, get, set } from 'firebase/database'
import { db } from './firebase'
import { getRooms, forgetRoom } from './profile'
import { getPlayerId } from './playerId'
import { partyMembers, partyPresentMembers } from './partyLogic'

const WAITING_ROOM_MAX_AGE_MS = 24 * 60 * 60 * 1000

// Party rooms key players by uid; 2P rooms always key by 'X'/'O' (see
// CLAUDE.md data model). Inferred from the players object shape rather than
// the games.js registry so this module stays free of the registry's
// component-tree import chain (kept import-light for unit testing).
function isNPlayerGame(game) {
  const players = game?.players
  if (!players) return false
  return !('X' in players) && !('O' in players)
}

// Resolve which seat (if any) `myId` occupies in this game.
function resolveSeat(game, myId, sessionSeat) {
  const players = game?.players || {}
  if (isNPlayerGame(game)) {
    return players[myId] ? myId : null
  }
  for (const seat of ['X', 'O']) {
    if (players[seat]?.playerId === myId) return seat
  }
  return sessionSeat || null
}

// Names of the friends currently in a party room (its seats and queue), me
// excluded; empty when I hold no place in it.
export function partyFriendsHere(game, myId) {
  if (!game?.partyRoom) return []
  const nPlayer = isNPlayerGame(game)
  if (!partyMembers(game, nPlayer).some(m => m.uid === myId)) return []
  return partyPresentMembers(game, nPlayer).filter(m => m.uid !== myId).map(m => m.name)
}

export function deriveChip(game, myId, sessionSeat) {
  const mySeat = resolveSeat(game, myId, sessionSeat)
  const isNPlayer = isNPlayerGame(game)

  if (game?.status === 'waiting') {
    if (partyFriendsHere(game, myId).length > 0) return { text: 'PARTY OPEN', tone: 'action' }
    const bothSeated = !isNPlayer && game.players?.X && game.players?.O
    if (bothSeated) return { text: 'READY TO START', tone: 'action' }
    return { text: 'WAITING FOR OPPONENT', tone: 'dim' }
  }

  if (game?.status === 'finished') {
    const won = !!game.winner && game.winner === mySeat
    return { text: 'FINISHED', tone: won ? 'win' : 'dim' }
  }

  if (game?.status === 'playing') {
    if (!isNPlayer && mySeat) {
      return game.currentTurn === mySeat
        ? { text: 'YOUR TURN', tone: 'action' }
        : { text: 'WAITING FOR OPPONENT', tone: 'dim' }
    }
    return { text: 'IN PROGRESS', tone: 'dim' }
  }

  return { text: 'IN PROGRESS', tone: 'dim' }
}

export function getOpponent(game, myId, sessionSeat) {
  const players = game?.players || {}
  const isNPlayer = isNPlayerGame(game)

  if (isNPlayer) {
    const others = Object.keys(players).filter(uid => uid !== myId)
    if (!others.length) return null
    const first = players[others[0]]
    const opp = { name: first?.name, avatar: first?.avatar }
    if (others.length > 1) opp.extra = others.length - 1
    return opp
  }

  const mySeat = resolveSeat(game, myId, sessionSeat)
  const otherSeat = mySeat === 'X' ? 'O' : mySeat === 'O' ? 'X' : null
  if (!otherSeat || !players[otherSeat]) return null
  return { name: players[otherSeat].name, avatar: players[otherSeat].avatar }
}

function readSessionSeat(id) {
  try {
    const raw = sessionStorage.getItem(`game-${id}`)
    const parsed = raw ? JSON.parse(raw) : null
    return parsed?.symbol || null
  } catch { return null }
}

// A room is "orphaned" once it's waited over 24h with nobody having joined —
// hide it from Continue Playing entirely rather than let stale WAITING rows
// pile up forever.
function isStaleWaitingRoom(game) {
  if (game?.status !== 'waiting') return false
  if (game.players?.O) return false
  return typeof game.createdAt === 'number' && Date.now() - game.createdAt > WAITING_ROOM_MAX_AGE_MS
}

// Rows for rooms that are over. `ts` is when this browser last opened the room
// (profile.js recordRoom). A finished match lingers for an hour (rematch
// window), a room nobody joined for six, and anything else for a day; after
// that the row only said "WAITING FOR OPPONENT" about a game nobody was in.
const FINISHED_ROOM_MAX_AGE_MS = 60 * 60 * 1000
const EMPTY_ROOM_MAX_AGE_MS = 6 * 60 * 60 * 1000
const ROOM_MAX_AGE_MS = 24 * 60 * 60 * 1000

export function isRoomOver(game, ts, now = Date.now()) {
  if (typeof ts !== 'number' || !ts) return false
  const age = now - ts
  if (game?.status === 'finished') return age > FINISHED_ROOM_MAX_AGE_MS
  if (game?.status === 'waiting' && !game.players?.O && !isNPlayerGame(game)) return age > EMPTY_ROOM_MAX_AGE_MS
  return age > ROOM_MAX_AGE_MS
}

export async function fetchContinueRooms({ limit = 4 } = {}) {
  const rooms = getRooms().slice(0, limit)
  if (!db || !rooms.length) return []

  const myId = getPlayerId()
  const results = await Promise.allSettled(rooms.map(r => get(ref(db, `games/${r.id}`))))

  const out = []
  results.forEach((res, i) => {
    const room = rooms[i]
    // Only forget rooms confirmed gone (expired/deleted); a rejected read may
    // be a transient network failure, so just skip the room this time.
    if (res.status !== 'fulfilled') return
    if (!res.value.exists()) {
      forgetRoom(room.id)
      return
    }
    const game = res.value.val()
    if (isStaleWaitingRoom(game)) return
    if (isRoomOver(game, room.ts)) { forgetRoom(room.id); return }
    const sessionSeat = readSessionSeat(room.id)
    out.push({
      id: room.id,
      gameType: game.gameType || room.gameType,
      status: game.status,
      chip: deriveChip(game, myId, sessionSeat),
      opponent: getOpponent(game, myId, sessionSeat),
      // Dismiss (Continue Playing hygiene): a still-waiting, opponent-less
      // room can be torn down entirely if I'm the creator (X seat); anyone
      // else dismissing just forgets it locally.
      isCreator: game.players?.X?.playerId === myId,
      partyFriends: partyFriendsHere(game, myId),
    })
  })
  return out
}

// Dismiss a waiting/no-opponent Continue Playing row. The creator's dismiss
// deletes the live Firebase room (null delete — see firebase-rules.md) so it
// stops existing for anyone with the link; a non-creator just drops it from
// their own local recent-rooms list.
export async function dismissContinueRoom(room) {
  if (room?.isCreator && db) {
    await set(ref(db, `games/${room.id}`), null)
  }
  forgetRoom(room.id)
}
