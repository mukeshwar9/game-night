// Room-level decisions shared by the room page and its hooks: who hosts a
// party room, whether a latecomer gets a seat, what the invite screen shows,
// how many people are watching, and the turn/result line read to screen
// readers. Pure — no DOM/Firebase/React.
import { partyMembers } from './nightLogic'
import { isGhost, isSeatOnline } from './presenceLogic'

const PARTY_DEFAULT_MAX = 8

/** Most people a party holds (captain call D4). */
export const PARTY_CAP = 4

// Seated party players in join order (joinedAt, then uid) — the first is the
// room's creator. Matches the ordering the party pages use for their host.
function partyJoinOrder(players) {
  return Object.values(players || {})
    .filter(p => p && typeof p === 'object' && p.playerId)
    .sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0) || String(a.playerId).localeCompare(String(b.playerId)))
    .map(p => p.playerId)
}

// The party room's host for START / NEW MATCH — coordinator.js
// `roomCoordinator`'s rule: a TRANSFER HOST override (`game.hostUid`) while
// that player is seated and online, else the first ONLINE seat in join order
// (the creator while connected, then the next player to have joined), falling
// back to the creator when nobody looks online. Reads per-connection presence,
// so a second tab closing never hands the controls away from a present host.
export function pickRoomHost(players, hostUid = null) {
  const override = hostUid ? players?.[hostUid] : null
  if (override?.playerId && isSeatOnline(override)) return hostUid
  const order = partyJoinOrder(players)
  return order.find(id => isSeatOnline(players[id])) ?? order[0] ?? null
}

// Party seats that still hold a place toward the room cap.
export function activePartySeats(players, now = Date.now()) {
  return Object.entries(players || {})
    .filter(([, p]) => p && typeof p === 'object' && p.playerId && !isGhost(p, now))
    .map(([id]) => id)
}

// A lobby with no saved size holding more than a party's four takes its size
// from the seats, so a freed seat lets nobody in: an away friend keeps it.
export function sizedByItsSeats(game, cfg) {
  return !!game?.partyRoom && !game.partyCap && cfg?.type === 'party' && partyMembers(game, true).length > PARTY_CAP
}

/**
 * The room's effective cap: the game's own maximum, and in a party room never
 * more than its `partyCap`. Counted over seats AND queue (partyMembers).
 * The party lobby is not a game with its own maximum: `partyCap` alone decides.
 * A party that began as a party game's own room has none; its lobby keeps
 * everyone already there, and its games keep their own maximums.
 * @param {any} game
 * @param {{ type?: string, nPlayer?: boolean, maxPlayers?: number } | null | undefined} cfg
 */
export function effectiveCap(game, cfg) {
  if (game?.partyRoom && !game.partyCap && cfg?.type === 'party') return Math.max(PARTY_CAP, partyMembers(game, true).length)
  const own = cfg?.nPlayer ? cfg.maxPlayers || 8 : Infinity
  const cap = game?.partyRoom && typeof game.partyCap === 'number' && game.partyCap > 0 ? game.partyCap : Infinity
  const out = cfg?.type === 'party' && Number.isFinite(cap) ? cap : Math.min(own, cap)
  return Number.isFinite(out) ? out : 8
}

// Can `myId` take a party seat? Only while the room is in its lobby
// (`waiting`) — or, for a game that takes players mid-match (registry
// `midJoin`), while it is `playing` — and below `maxPlayers`; a returning
// player always reclaims their own seat. A joiner only ever writes their OWN
// seat (`players/{myId}`), so a full room stays full until a member sweeps
// out its ghosts (ghostsToSweep).
//   → { action: 'reclaim' | 'join' | 'spectate' }
export function partyJoinPlan({ players, myId, status, maxPlayers = PARTY_DEFAULT_MAX, midJoin = false }) {
  if (players?.[myId]) return { action: 'reclaim' }
  if (status !== 'waiting' && !(midJoin && status === 'playing')) return { action: 'spectate' }
  const seats = Object.values(players || {}).filter(p => p && typeof p === 'object' && p.playerId)
  return { action: seats.length < maxPlayers ? 'join' : 'spectate' }
}

// The players node after `myId` joins per `plan` (null = no change). Kept for
// callers that model a whole-node write; the room itself writes only
// `players/{myId}`.
export function applyPartyJoin(players, plan, mySeat) {
  if (plan?.action !== 'join') return null
  return { ...(players || {}), [mySeat.playerId]: mySeat }
}

// The JOIN offer for a watcher of a match in progress, in a game that takes
// players mid-match (registry `midJoin`): null when it does not apply
// (seated already, not playing, or kicked/removed, who see their own notice),
// 'locked' when the host locked the room, 'full' at the cap, else 'open'.
export function midJoinOffer({ game, myId, midJoin = false, maxPlayers = PARTY_DEFAULT_MAX }) {
  if (!midJoin || !game || !myId || game.status !== 'playing' || game.players?.[myId]) return null
  if (game.kicked?.[myId] || game.removed?.[myId]) return null
  if (game.locked) return 'locked'
  return partyJoinPlan({ players: game.players, myId, status: game.status, maxPlayers, midJoin }).action === 'join' ? 'open' : 'full'
}

// The `joinedAt` for a seat taken while a match is playing: server time, but
// never at or before the current round's start, so the round in flight never
// counts the newcomer (they take part from the next round).
export function midJoinSeatTime(now, game) {
  const started = game?.round?.startedAt
  return typeof started === 'number' && Number.isFinite(started) ? Math.max(now, started + 1) : now
}

// Ghost sweep, run by a seated member (the room host) while the lobby is
// full and people are waiting to get in: the seats to remove, longest-gone
// first — offline past the grace window (isGhost), so they no longer hold a
// place. Only as many as the waiting players need. A swept player who comes
// back joins again like any latecomer. `game` and `cfg` spare a lobby that a
// sweep would only shrink.
export function ghostsToSweep({ players, status, maxPlayers = PARTY_DEFAULT_MAX, waiting = 0, now = Date.now(), game, cfg }) {
  if (status !== 'waiting' || waiting <= 0 || sizedByItsSeats(game, cfg)) return []
  const seats = Object.entries(players || {}).filter(([, p]) => p && typeof p === 'object' && p.playerId)
  const need = seats.length + waiting - maxPlayers
  if (need <= 0) return []
  return seats
    .filter(([, p]) => isGhost(p, now))
    .sort(([, a], [, b]) => (a.offlineAt ?? 0) - (b.offlineAt ?? 0) || (a.joinedAt || 0) - (b.joinedAt || 0))
    .slice(0, need)
    .map(([id]) => id)
}

/**
 * How many more people can sit down and play, for the invite screen's party
 * rooms and every link preview.
 * @param {any} room
 * @param {{ type?: string, nPlayer?: boolean, maxPlayers?: number }} cfg
 */
export function seatsLeft(room, cfg) {
  if (room.locked) return 0
  // A party seats latecomers at its next lobby, so a running round leaves its free seats free.
  if (cfg.nPlayer) {
    // An away friend keeps that seat, so it is not on offer.
    if (sizedByItsSeats(room, cfg)) return 0
    return Math.max(0, effectiveCap(room, cfg) - activePartySeats(room.players).length)
  }
  // A party playing a two-player game: latecomers queue, up to the party's cap.
  if (room.partyRoom) return Math.max(0, effectiveCap(room, cfg) - partyMembers(room, false).length)
  return ['X', 'O'].filter(seat => !room.players?.[seat]?.playerId).length
}

// The invite card's "places left" line for an inviteSummary() result.
export function inviteSeatsLine(invite) {
  if (!invite) return null
  if (invite.party) {
    const players = `${invite.playerCount}/${invite.capacity} PLAYERS`
    if (invite.locked) return `${players} · LOCKED — YOU'LL WATCH`
    // Before the lines that promise a turn: nobody joins a full party later either.
    if (invite.seatsLeft <= 0) return `${players} · FULL — YOU'LL WATCH`
    if (invite.joinsLine) return `${players} · TWO PLAY AT A TIME — YOU'LL JOIN THE LINE`
    if (invite.midJoin) return `${players} · MATCH IN PROGRESS — JOIN AS A GUESSER NEXT ROUND`
    if (invite.joinsNextRound) return `${players} · ROUND IN PROGRESS — YOU'LL JOIN NEXT ROUND`
    return `${players} · ${invite.seatsLeft} ${invite.seatsLeft === 1 ? 'SEAT' : 'SEATS'} LEFT`
  }
  if (invite.seatsLeft == null) return null
  if (invite.seatsLeft <= 0) return "ROOM FULL — YOU'LL WATCH"
  return `${invite.seatsLeft} ${invite.seatsLeft === 1 ? 'SEAT' : 'SEATS'} LEFT`
}

// Who is in the room and how many places are left — for the invite screen.
// `party` counts people against the room's size: a party game, or any game a
// party room plays.
export function inviteSummary(game, cfg) {
  const nPlayer = !!cfg?.nPlayer
  const players = game?.players || {}
  if (nPlayer) {
    const order = partyJoinOrder(players)
    const host = players[pickRoomHost(players) ?? order[0]] || null
    return {
      party: true,
      hostName: host?.name || null,
      hostAvatar: host?.avatar || null,
      playerCount: sizedByItsSeats(game, cfg) ? partyMembers(game, true).length : activePartySeats(players).length,
      capacity: effectiveCap(game, cfg),
      seatsLeft: seatsLeft(game, cfg),
      locked: !!game.locked,
      // Party latecomers are seated at the next lobby, not mid-round —
      // except in games that take a guesser mid-match (registry `midJoin`).
      joinsNextRound: game?.status !== 'waiting',
      midJoin: !!cfg.midJoin && game?.status === 'playing',
    }
  }
  const host = players.X || players.O || null
  if (game?.partyRoom) {
    return {
      party: true,
      hostName: host?.name || null,
      hostAvatar: host?.avatar || null,
      playerCount: partyMembers(game, false).length,
      capacity: effectiveCap(game, cfg),
      seatsLeft: seatsLeft(game, cfg),
      locked: !!game.locked,
      // A guest sits down at once only in the second seat; otherwise they line up.
      joinsLine: !!players.O,
      joinsNextRound: false,
    }
  }
  const count = (players.X ? 1 : 0) + (players.O ? 1 : 0)
  return {
    party: false,
    hostName: host?.name || null,
    hostAvatar: host?.avatar || null,
    playerCount: count,
    capacity: 2,
    seatsLeft: 2 - count,
    joinsNextRound: false,
  }
}

// Unique spectators with at least one open connection, excluding anyone who
// is also seated (a latecomer's spectator entry can outlive their seating by
// one snapshot). Node shape: `spectators/{uid}/{pushId}: { name, at }`.
export function spectatorCount(spectators, seatedIds = []) {
  const seated = new Set(seatedIds)
  return Object.entries(spectators || {})
    .filter(([uid, conns]) => !seated.has(uid) && conns && typeof conns === 'object' && Object.keys(conns).length > 0)
    .length
}

// Uids holding a seat — X/O `players.*.playerId` or party uid keys.
export function seatedIds(players) {
  return Object.values(players || {}).map(p => p?.playerId).filter(Boolean)
}

// 2P spectator seat offer: a seat is free while the room is in its lobby.
export function openSeat(game) {
  if (!game || game.status !== 'waiting') return null
  if (!game.players?.X) return 'X'
  if (!game.players?.O) return 'O'
  return null
}

// Is it this client's turn? `me` is the 2P seat or the party uid.
export function isMyTurn(game, me) {
  return !!me && game?.status === 'playing' && game.currentTurn != null && game.currentTurn === me
}

// The waiting-room line while the second seat is empty: co-op games
// (registry `coop: true`) wait for a partner, not an opponent.
export function waitingForLabel(coop = false) {
  return coop ? 'WAITING FOR PARTNER' : 'WAITING FOR OPPONENT'
}

// The one-line turn/result text for the room's live region (null = silent).
// Worded as a sentence, not a copy of the on-screen status ("YOUR TURN",
// "YOU WIN!"): the live region is real DOM text, and duplicating the visible
// label would make text lookups ambiguous for tests and assistive-tech
// "find" alike.
// `coop` (registry `coop: true`) speaks of a partner, and a co-op match ends
// with no draw to announce.
export function roomAnnouncement(game, { me, party = false, coop = false } = {}) {
  if (!game) return null
  const players = game.players || {}
  const nameOf = (id) => players[id]?.name || (party ? 'Someone' : id) || ''
  if (game.status === 'finished') {
    const w = game.winner
    if (!w) return party ? 'Round over.' : null
    if (w === 'draw') return coop ? 'Your team finished the match.' : "It's a draw."
    if (me && w === me) return 'You won.'
    return `${nameOf(w)} won.`
  }
  if (game.status !== 'playing' || game.currentTurn == null) return null
  if (me && game.currentTurn === me) return "It's your move."
  if (me && !party) return `Waiting for your ${coop ? 'partner' : 'opponent'}'s move.`
  return `${nameOf(game.currentTurn)} to move.`
}
