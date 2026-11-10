import { useEffect, useRef, useState } from 'react'
import { ref, child, get, onValue, update, runTransaction, remove, serverTimestamp, goOffline, goOnline } from 'firebase/database'
import { toast } from 'sonner'
import { db, configError } from '../../lib/firebase'
import { getGameConfig, isKnownGameType } from '../../lib/games'
import { effectiveCap, overCapMembers, partyFullFor } from '../../lib/partyLogic'

import { getPlayerId } from '../../lib/playerId'
import { defaultAvatarForId } from '../../lib/avatarKit'
import { recordRoom } from '../../lib/profile'
import { guestName, isGuestStyleName } from '../../lib/social'
import { isListableRoom, listingHost, removePublicListing, republishPublicRoom } from '../../lib/matchmaking'
import { isGhost, isSeatOnline, seatAway, seatLeft } from '../../lib/presenceLogic'
import { ghostsToSweep, inviteSummary, midJoinOffer, midJoinSeatTime, openSeat, partyJoinPlan, pickRoomHost, seatedIds, spectatorCount } from '../../lib/roomLogic'
import { canTakeSeat, normalizeQueue } from '../../lib/nightLogic'
import { hostUidOf, joinQueue } from '../../lib/night'
import { openAvatarStudio } from '../../lib/avatarStudioUi'
import useDbConnected from '../useDbConnected'
import useRoomPresence from './useRoomPresence'
import useArrivingSignal from './useArrivingSignal'
import { countdownEligible } from '../../lib/arrivalLogic'
import { buildSwitchUpdates } from './roomUpdates'
import { moderateRoomNames } from '../../lib/moderationLogic'
import { createRoomFeed } from '../../lib/roomFeedLogic'
import { trackRoomJoined } from '../../lib/track'
import { getServerNow } from '../useServerClock'

// error value for a room whose game this build doesn't know (Game.jsx shows
// an update screen for it)
export const UPDATE_NEEDED_ERROR = 'UPDATE_NEEDED'

const GAME_TTL_MS = 24 * 60 * 60 * 1000

function readName() {
  try { return localStorage.getItem('playerName') || '' } catch { return '' }
}

function readAvatar() {
  try { return localStorage.getItem('playerAvatar') || defaultAvatarForId(getPlayerId()) } catch { return defaultAvatarForId(getPlayerId()) }
}

function readStoredSeat(gameId) {
  try { return JSON.parse(sessionStorage.getItem(`game-${gameId}`) || 'null') } catch { return null }
}

// The 2P room patch once the second seat fills: non-lobby games start
// straight away, while challenge lobbies and registry games with waitForStart
// stay in WaitingRoom for first-mover/setup choices.
function secondSeatUpdates(data) {
  if (data.lobby || getGameConfig(data.gameType)?.waitForStart) return { lastActivityAt: Date.now() }
  const updates = { status: 'playing', lastActivityAt: Date.now() }
  // The arrival beat (arrivalLogic.js): one server timestamp both players read
  // for the "IS HERE!" banner and the 3·2·1 before a duel's first move. A
  // rematch never passes through here, and clears the key.
  if (countdownEligible(getGameConfig(data.gameType), data)) updates.startsAt = serverTimestamp()
  if (data.gameType === 'hangwoman') {
    updates['round/setter'] = 'X'
    updates['round/phase'] = 'setting'
    updates['round/wrongCount'] = 0
  }
  return updates
}

// Room session for /game/:gameId — joins the room (seat claim or reclaim for
// 2P rooms, uid-keyed join for party rooms), subscribes to games/{gameId},
// and publishes presence. Returns the live `game` snapshot plus this client's
// seat: `mySymbol` (ref) is the source of truth read inside effects/handlers/
// async callbacks; `mySeat` (state) mirrors it for reads during render.
//
// A visitor who isn't seated yet and still has a placeholder name gets the
// invite screen first (`needName` + `invite`, a live summary of the room). Party
// latecomers are seated whenever the room is back in its lobby; 2P spectators
// get `takeSeat` when a seat frees up there. `joinRoom` answers the invite
// screen; `lookOffer` is then non-null ({ pick, dismiss }) until the guest saves
// a look or says no.
export default function useRoomSession(gameId) {
  const [game, setGame] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [errorGameType, setErrorGameType] = useState(null)
  const [needName, setNeedName] = useState(false)
  const [invite, setInvite] = useState(null)
  const [lookOffer, setLookOffer] = useState(false)
  // Seats this visitor from the invite screen, with the room as it is now.
  const enterFromInvite = useRef(null)
  // Every change of seat goes through assignSeat() to keep the ref and the
  // state in lockstep. Entering a room (enter() in the effect below) assigns it
  // before that flow's listen() first sets `game` — so a render can never
  // observe `game` populated while `mySeat` is still stale.
  const mySymbol = useRef(null)
  const [mySeat, setMySeat] = useState(null)
  const assignSeat = (s) => { mySymbol.current = s; setMySeat(s) }
  const spectatorToastShown = useRef(false)
  const partyJoining = useRef(false)
  const connected = useDbConnected()
  const myId = getPlayerId()

  // Firebase init: join room, set up listeners
  useEffect(() => {
    if (configError || !db) {
      // configError/db are module-level constants set once at import time
      // (see src/lib/firebase.js) — this is a one-time sync of that static
      // condition into state on mount, not a reactive cascade.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(configError || 'Firebase is not configured.')
      setLoading(false)
      return
    }

    const gameRef = ref(db, `games/${gameId}`)
    const publicListingRef = ref(db, `matchmaking/${gameId}`)
    let cancelled = false
    let unsubGame = null
    // Side Kick style races write position reports many times a second; the page
    // reads those itself, so the room tree hears of a stats-only change only now and then.
    const roomFeed = createRoomFeed(setGame)
    // The first read comes from a listener rather than get(), and that
    // listener stays attached until the long-lived one below takes over: the
    // room stays synced, so that one fires from the local cache instead of
    // downloading the whole room a second time, and the seat claims
    // start from the real room instead of an empty guess.
    let unsubWarm = null
    // What that listener last delivered: the invite screen can stay open for a
    // while, and its JOIN acts on this rather than reading the room again.
    let latest = null
    let joining = null
    // The invite screen's JOIN GAME, and its TRY AGAIN. The client keeps an
    // unanswered claim and sends it on its next connection, so pressing again
    // asks for a new connection, never for a second seat.
    const join = () => {
      if (joining) { goOffline(db); goOnline(db); return joining }
      // Set first: enter() hears its own claim before it returns the promise.
      joining = true
      joining = enter(true).finally(() => { joining = null })
      return joining
    }
    // The invite card, kept in step with the room until JOIN GAME is pressed:
    // from then on the room holds this visitor's own unanswered claim, which
    // would read as a seat somebody else took. A room this build cannot open
    // (gone, or on a game it does not know) leaves the card to JOIN's answer.
    const showInvite = () => {
      const data = latest?.val()
      if (joining || !isKnownGameType(data?.gameType)) return
      setInvite({ gameType: data.gameType, ...inviteSummary(data, getGameConfig(data.gameType)) })
    }
    const dropWarm = () => { if (unsubWarm) { unsubWarm(); unsubWarm = null } }
    const listen = () => {
      unsubGame = onValue(gameRef, snap => { if (!cancelled && snap.exists()) roomFeed.push(moderateRoomNames(snap.val())) })
      dropWarm()
    }

    const init = async () => {
      try {
        await new Promise((resolve, reject) => {
          unsubWarm = onValue(gameRef, snap => {
            latest = snap
            if (enterFromInvite.current) showInvite()
            resolve()
          }, reject)
        })
      } catch {
        unsubWarm = null
        if (!cancelled) { setError('CONNECTION ERROR. CHECK YOUR NETWORK.'); setLoading(false) }
        return
      }

      if (!cancelled) await enter(false)
    }

    // Opens the room in `latest`: the invite screen first when this visitor
    // needs one (`invited` once they have answered it), else a seat.
    const enter = async (invited) => {
      const snap = latest
      // Also leaves the invite screen: the room can go while it is open.
      const fail = (message) => {
        dropWarm()
        setError(message)
        setNeedName(false)
        setLoading(false)
      }
      if (!snap.exists()) return fail('GAME NOT FOUND — CODE MAY BE WRONG OR GAME HAS EXPIRED.')

      let data = snap.val()
      // A game this build doesn't have (the room was switched by a newer
      // build): never claim a seat or write anything; Game.jsx asks for an
      // update. getGameConfig would otherwise read it as tic-tac-toe.
      if (!isKnownGameType(data.gameType)) {
        return fail(UPDATE_NEEDED_ERROR)
      }
      // Start the game's page/board download now, alongside the seat claim,
      // instead of after it when the room first renders.
      const preCfg = getGameConfig(data.gameType)
      preCfg.Page?.preload?.()
      preCfg.BoardComponent?.preload?.()

      if (data.visibility === 'public' && (data.status !== 'waiting' || !listingHost(data))) remove(publicListingRef).catch(() => {})

      const lastActive = data.lastActivityAt ?? data.createdAt
      if (lastActive && Date.now() - lastActive > GAME_TTL_MS) {
        setErrorGameType(data.gameType || null)
        return fail('THIS GAME HAS EXPIRED. CREATE A NEW ONE!')
      }

      const myId = getPlayerId()
      const cfgData = getGameConfig(data.gameType)
      const storedName = readName()
      const alreadySeated = cfgData.nPlayer
        ? !!data.players?.[myId]
        : data.players?.X?.playerId === myId || data.players?.O?.playerId === myId || !!readStoredSeat(gameId)?.symbol

      // Invite screen — anyone about to take a seat or watch under a
      // placeholder (or no) name. Checked against the room, not just an empty
      // localStorage: ensureProfile may already have mirrored Guest-XXXX there.
      if (!alreadySeated && !invited && isGuestStyleName(storedName)) {
        enterFromInvite.current = join
        showInvite()
        setNeedName(true)
        setLoading(false)
        return
      }

      const playerName = storedName || guestName(myId)
      const playerAvatar = readAvatar()
      // TRY AGAIN can come with another name than the one the claim was sent with.
      const keepLatestName = (seat) => {
        const name = readName()
        if (invited && name && name !== playerName) update(ref(db, `games/${gameId}/players/${seat}`), { name }).catch(() => {})
      }

      if (cfgData.nPlayer && (data.players?.X || data.players?.O)) {
        // A game type that became a party game (the N-player races) in a room
        // still seated X/O from before: reseat it uid-keyed on read — the same
        // patch a 2P → party switch writes — or every client would hit the
        // family-mismatch screen.
        try {
          const { snapshot } = await runTransaction(gameRef, cur => (
            cur && cur.gameType === data.gameType && (cur.players?.X || cur.players?.O)
              ? { ...cur, ...buildSwitchUpdates(cur, cur.gameType) }
              : undefined
          ))
          if (snapshot?.exists()) data = snapshot.val()
        } catch { /* rules or network — the room shows the mismatch notice */ }
        if (cancelled) return
      }

      if (cfgData.nPlayer) {
        let amPlayer = !!data.players?.[myId]
        if (amPlayer) {
          update(ref(db, `games/${gameId}/players/${myId}`), { name: playerName, avatar: playerAvatar }).catch(() => {})
        } else if (data.status === 'waiting' && canTakeSeat(data, myId)) {
          amPlayer = await joinPartySeat(gameId, data, cfgData, { name: playerName, avatar: playerAvatar, askAgain: () => !cancelled })
          if (amPlayer) trackRoomJoined(data.gameType, 'link')
        }
        if (cancelled) return
        setLoading(false)
        if (amPlayer) keepLatestName(myId)
        listen()
        closeInvite(invited)
        return
      }

      const stored = readStoredSeat(gameId)

      if (stored?.symbol) {
        // 1. Valid sessionStorage record
        assignSeat(stored.symbol)
      } else {
        // 2. Try playerId reclaim
        if (data.players?.X?.playerId === myId) {
          assignSeat('X')
          sessionStorage.setItem(`game-${gameId}`, JSON.stringify({ symbol: 'X', name: playerName }))
          update(ref(db, `games/${gameId}/players/X`), { name: playerName, avatar: playerAvatar }).catch(() => {})
        } else if (data.players?.O?.playerId === myId) {
          assignSeat('O')
          sessionStorage.setItem(`game-${gameId}`, JSON.stringify({ symbol: 'O', name: playerName }))
          update(ref(db, `games/${gameId}/players/O`), { name: playerName, avatar: playerAvatar }).catch(() => {})
        } else if (!data.players?.O) {
          // 3. Claim the O slot
          try {
            const seat = { name: playerName, joinedAt: Date.now(), playerId: getPlayerId(), avatar: playerAvatar }
            if (await claimSecondSeat(gameRef, data, seat, () => !cancelled)) {
              assignSeat('O')
              sessionStorage.setItem(`game-${gameId}`, JSON.stringify({ symbol: 'O', name: playerName }))
              trackRoomJoined(data.gameType, data.visibility === 'public' ? 'public' : 'link')
              if (data.visibility === 'public') remove(publicListingRef).catch(() => {})
            } else {
              assignSeat(null)
              sessionStorage.setItem(`game-${gameId}`, JSON.stringify({ symbol: null }))
              // We lost the race for O — someone else's write committed first.
              // Mark the generic full-room notice as already shown so it doesn't
              // also fire once `game` reflects both seats filled.
              spectatorToastShown.current = true
              if (!data.partyRoom) toast("SEAT TAKEN — YOU'RE SPECTATING")
            }
          } catch { assignSeat(null) }
        } else {
          // 4. Spectator
          assignSeat(null)
        }
      }

      if (cancelled) return
      setLoading(false)
      if (mySymbol.current) keepLatestName(mySymbol.current)

      listen()
      closeInvite(invited)
    }

    // After listen(), so the screen goes straight from the invite to the room.
    const closeInvite = (invited) => {
      if (!invited) return
      setNeedName(false)
      setInvite(null)
      setLookOffer(true)
    }

    init()

    return () => {
      cancelled = true
      enterFromInvite.current = null
      roomFeed.cancel()
      dropWarm()
      if (unsubGame) unsubGame()
    }
  }, [gameId])

  const latestGame = useRef(null)
  useEffect(() => { latestGame.current = game }, [game])

  const cfg = game ? getGameConfig(game.gameType) : null
  const party = !!cfg?.nPlayer
  const partySeated = party && !!game?.players?.[myId]

  // --- Game night (night agent): 2P seats can change after init — a party
  // room switching into a 2P game, winner-stays rotation, a host kick — so
  // follow the live snapshot by uid. Plain 2P rooms only ever gain a seat
  // here (a legacy sessionStorage seat is never taken away); losing one needs
  // a party-origin room (`partyRoom`) or a kick. See src/lib/nightLogic.js.
  const seatX = party ? null : game?.players?.X?.playerId ?? null
  const seatO = party ? null : game?.players?.O?.playerId ?? null
  const reseatable = !!game?.partyRoom || !!game?.kicked?.[myId]
  useEffect(() => {
    if (!game) return
    // Party rooms have no X/O seat: drop one left over from a 2P game (it
    // would otherwise tag this client's emotes and chat as 'X'/'O').
    if (party) {
      if (mySymbol.current) assignSeat(null)
      return
    }
    const uidSeat = seatX === myId ? 'X' : seatO === myId ? 'O' : null
    if (uidSeat === mySymbol.current) return
    if (!uidSeat && !reseatable) return
    // Syncing the seat from the Firebase snapshot (an external system) —
    // one update per seat change, not a render cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    assignSeat(uidSeat)
    try { sessionStorage.setItem(`game-${gameId}`, JSON.stringify({ symbol: uidSeat, name: readName() })) } catch { /* private mode */ }
    // Keyed on the seat holders, not every snapshot (chat, presence).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [party, seatX, seatO, reseatable, gameId])
  // --- end game night

  // Home's saved room (CONTINUE PLAYING, JUMP BACK IN), written for whoever
  // holds a seat: on taking one and again on each switch of game, which can
  // keep every seat as it was. Party seats come from the room itself, as this
  // client's X/O seat lags a switch into a party game by a render.
  const seated = party ? partySeated : !!mySeat
  const roomGame = game?.gameType
  useEffect(() => {
    if (seated && isKnownGameType(roomGame)) recordRoom({ id: gameId, gameType: roomGame })
  }, [seated, roomGame, gameId])

  // "Someone opened your link" — the invite screen announces this visitor to
  // the room, anonymously, until they join or leave (useArrivingSignal).
  useArrivingSignal(gameId, needName)

  // Presence — one entry per connection (useRoomPresence). Party seats live
  // on players/{uid}; 2P seats on presence/{X|O}; everyone else is counted as
  // a spectator. Recomputed from the live snapshot, so a latecomer who gets
  // seated (or a spectator who takes a free seat) switches over by itself.
  const presenceKind = !game ? null : party ? (partySeated ? 'party' : 'spectator') : (mySeat ? 'seat' : 'spectator')
  useRoomPresence({
    gameId,
    kind: presenceKind,
    seat: presenceKind === 'seat' ? mySeat : null,
    uid: myId,
    name: presenceKind === 'spectator' ? (readName() || guestName(myId)) : null,
  })

  // Party latecomers — seated whenever the room is back in its lobby (after a
  // NEW MATCH or a switch), not only when they first opened the link; also
  // retried when a place frees up (a member sweeps out a ghost seat).
  const playersNode = game?.players
  const partySeatCount = party ? Object.keys(playersNode || {}).length : 0
  // Game night's LOCK ROOM / KICK (nightLogic.canTakeSeat) bar it.
  const partyLobbyOpen = party && game?.status === 'waiting' && !partySeated && !needName && canTakeSeat(game, myId)
  const [seatRecheck, setSeatRecheck] = useState(0)
  useEffect(() => {
    if (!partyLobbyOpen || partyJoining.current || !cfg) return
    const plan = partyJoinPlan({ players: playersNode, myId, status: 'waiting', maxPlayers: effectiveCap(latestGame.current, cfg) })
    if (plan.action !== 'join') {
      // Full for now — waiting here as a spectator is what prompts the host's
      // ghost sweep below; look again in a while regardless.
      const t = setTimeout(() => setSeatRecheck(n => n + 1), 15_000)
      return () => clearTimeout(t)
    }
    partyJoining.current = true
    joinPartySeat(gameId, latestGame.current, cfg, { name: readName() || guestName(myId), avatar: readAvatar() })
      .then(joined => {
        if (!joined) return
        toast("A SEAT OPENED — YOU'RE IN")
      })
      .finally(() => { partyJoining.current = false })
    // Re-evaluated when the lobby opens or the seat count changes — not on
    // every snapshot (chat, presence) while waiting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partyLobbyOpen, partySeatCount, gameId, seatRecheck])

  // Ghost sweep — members only, and only the room host so one client writes:
  // while the lobby is full and spectators are waiting, remove seats that
  // have been offline past the grace window (roomLogic.ghostsToSweep). Each
  // removal is a transaction on that one seat that re-checks it is still a
  // ghost on the server, so a player reconnecting at that moment keeps it.
  const amSweeper = partySeated && game?.status === 'waiting' && pickRoomHost(playersNode, game?.hostUid) === myId
  const waitingCount = amSweeper ? spectatorCount(game?.spectators, seatedIds(playersNode)) : 0
  const [sweepTick, setSweepTick] = useState(0)
  useEffect(() => {
    if (!amSweeper || !cfg || waitingCount === 0) return
    const ghosts = ghostsToSweep({ players: playersNode, status: 'waiting', maxPlayers: effectiveCap(latestGame.current, cfg), waiting: waitingCount, game: latestGame.current, cfg })
    // Nobody past the grace window yet — check again once someone may be.
    const t = setTimeout(() => setSweepTick(n => n + 1), 15_000)
    for (const uid of ghosts) {
      runTransaction(ref(db, `games/${gameId}/players/${uid}`), cur => (
        cur && cur.playerId && isGhost(cur, Date.now()) ? null : undefined
      )).catch(() => {})
    }
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amSweeper, waitingCount, partySeatCount, gameId, sweepTick])

  // Party cap races: two joiners each write only their own seat, so both can
  // get in past the cap. Every client sees the same join order; the host's
  // client moves the latest joiners out (they can still watch, and see PARTY
  // FULL). Seated 2P players are never moved mid-game.
  const amPartyHost = !!game?.partyRoom && hostUidOf(game) === myId
  const overCap = amPartyHost && cfg ? overCapMembers(game, party, effectiveCap(game, cfg)).join(',') : ''
  useEffect(() => {
    if (!overCap || !db) return
    const room = latestGame.current
    const updates = {}
    for (const uid of overCap.split(',')) {
      if (party && room?.players?.[uid]) updates[`players/${uid}`] = null
      else if (room?.queue?.[uid]) updates[`queue/${uid}`] = null
    }
    if (Object.keys(updates).length) update(ref(db, `games/${gameId}`), updates).catch(() => {})
  }, [overCap, party, gameId])

  // A party member arriving while the party plays a 2P game (an invite, a
  // reload) lines up for the next seat instead of being left to find JOIN
  // QUEUE. Once per visit, so LEAVE LINE sticks.
  const autoQueued = useRef(false)
  // Judged from the room itself, not this client's seat state, which lags a
  // switch by a snapshot (a seated player would otherwise queue themselves).
  const isMember = !!game && (game.players?.X?.playerId === myId || game.players?.O?.playerId === myId || !!game.queue?.[myId])
  const canAutoQueue = !!game && !party && !!game.partyRoom && !isMember && !needName && !loading
    && canTakeSeat(game, myId) && !!cfg && !partyFullFor(game, false, effectiveCap(game, cfg), myId)
  useEffect(() => {
    if (!canAutoQueue || autoQueued.current) return
    autoQueued.current = true
    joinQueue(gameId, latestGame.current).catch(() => {})
  }, [canAutoQueue, gameId])

  // One-time spectator notice — fires only once, when a full 2-seat room
  // resolves us to a spectator (never for the never-seated-but-empty-room case).
  // Not in a party room: its two seats are not the party's size, and its page
  // says where a visitor stands (place in line, PARTY FULL) without a toast,
  // which would cover the faces.
  useEffect(() => {
    if (!game || game.partyRoom || spectatorToastShown.current) return
    if (!mySymbol.current && game.players?.X && game.players?.O) {
      spectatorToastShown.current = true
      toast("ROOM'S FULL — YOU'RE SPECTATING")
    }
  }, [game])

  // Public rooms: the host's onDisconnect deletes the lobby listing, so put it
  // back whenever the host is (re)connected here and the room is still
  // waiting for an opponent (matchmaking.js republishPublicRoom).
  // Race rooms (uid-keyed seats) list the same way, hosted by their only
  // seated player; the host also takes the listing down once someone joins.
  const listedHostUid = listingHost(game)?.uid ?? null
  const shouldList = connected === true && listedHostUid === myId && isListableRoom(game)
  useEffect(() => {
    if (!shouldList) return
    republishPublicRoom({ gameId, game: latestGame.current }).catch(() => {})
  }, [shouldList, gameId])
  const shouldDelist = game?.visibility === 'public' && partySeated && !listedHostUid
  useEffect(() => {
    if (shouldDelist) removePublicListing(gameId).catch(() => {})
  }, [shouldDelist, gameId])

  // The invite screen's JOIN. The name is already in localStorage (the screen
  // saves it and the profile); this only takes the seat.
  const joinRoom = async () => { await enterFromInvite.current?.() }

  // The look picker the invite screen left out. The editor saves the profile;
  // a seat keeps its own copy, which the other players read.
  const pickLook = () => openAvatarStudio((avatar) => {
    setLookOffer(false)
    const players = latestGame.current?.players
    const key = players?.[myId] ? myId : mySymbol.current
    if (!players?.[key]) return
    update(ref(db, `games/${gameId}/players/${key}`), { avatar })
      .catch(() => toast.error("COULDN'T SHOW YOUR NEW LOOK IN THIS ROOM"))
  })

  // "YOU'RE UP NEXT" — a 2P spectator takes a seat that freed up while the
  // room is in its lobby, by a transaction on the seat alone. Not while
  // game night's queue has people lined up (their order wins), the room is
  // locked, or this player was kicked.
  // With a queue (a party-origin 2P game), only its head may take the seat.
  const queueHead = normalizeQueue(game?.queue)[0]?.uid ?? null
  const seatOffer = !party && !mySeat && !!openSeat(game) && canTakeSeat(game, myId) && (!queueHead || queueHead === myId)
  const takeSeat = async () => {
    const seat = openSeat(game)
    if (!seat || mySymbol.current || !db || !seatOffer) return false
    const name = readName() || guestName(myId)
    const { committed } = await runTransaction(
      ref(db, `games/${gameId}/players/${seat}`),
      current => (current !== null ? undefined : { name, joinedAt: Date.now(), playerId: myId, avatar: readAvatar() }),
    )
    if (!committed) return false
    assignSeat(seat)
    sessionStorage.setItem(`game-${gameId}`, JSON.stringify({ symbol: seat, name }))
    const other = seat === 'X' ? 'O' : 'X'
    const after = game.players?.[other] ? secondSeatUpdates(game) : {}
    if (queueHead === myId) after[`queue/${myId}`] = null // seated: out of the line
    if (Object.keys(after).length) await update(ref(db, `games/${gameId}`), after)
    return true
  }

  // Mid-match JOIN (registry `midJoin`, e.g. Sketch): a watcher of a match in
  // progress may take a seat with an explicit tap — never automatically, so a
  // laptop on the TV is not seated by accident. The page shows the offer and
  // calls `join`; null when it does not apply.
  const midJoinState = party && cfg && !needName
    ? midJoinOffer({ game, myId, midJoin: !!cfg.midJoin, maxPlayers: effectiveCap(game, cfg) })
    : null
  const joinMidMatch = async () => {
    const room = latestGame.current
    if (!room || !cfg || partyJoining.current) return false
    partyJoining.current = true
    try {
      const joined = await joinPartySeat(gameId, room, cfg, { name: readName() || guestName(myId), avatar: readAvatar() })
      if (joined) trackRoomJoined(room.gameType, 'link')
      return joined
    } finally {
      partyJoining.current = false
    }
  }
  const midJoin = midJoinState ? { state: midJoinState, join: joinMidMatch } : null

  const opSym = mySeat === 'X' ? 'O' : 'X'
  const opPresence = mySeat ? game?.presence?.[opSym] : null
  const opponentOnline = mySeat ? isSeatOnline(opPresence) : true
  const opponentLeft = mySeat ? seatLeft(opPresence) : false
  const opponentAway = mySeat ? seatAway(opPresence) : false

  return {
    game, loading, error, errorGameType, needName, invite, joinRoom, opponentOnline, opponentLeft, opponentAway,
    mySeat, mySymbol, connected, seatOffer, takeSeat, midJoin,
    lookOffer: lookOffer ? { pick: pickLook, dismiss: () => setLookOffer(false) } : null,
  }
}

// Takes a seat only if it is empty: a create-once transaction. When the
// connection drops before the answer, the client fails it with 'disconnect'
// whether or not it landed; while `askAgain()` holds it is repeated, which waits
// for the connection and then finds the seat empty, or this player in it.
async function claimEmptySeat(seatRef, seat, askAgain = () => false) {
  for (;;) {
    try {
      return await runTransaction(seatRef, current => (current ? undefined : seat))
    } catch (err) {
      if (err?.message !== 'disconnect' || !askAgain()) throw err
    }
  }
}

// The second 2P seat and the room's start in one write: the rules take it whole
// or not at all, and refuse it once someone else holds the seat, so two guests
// cannot both get in. A refusal falls back to claiming the seat alone, then
// starting: that tells a lost race apart from rules that predate the one-step
// write (hosting can deploy before them), and from a write that landed without
// its answer and was refused when the client sent it again. Returns whether this
// player is seated.
async function claimSecondSeat(gameRef, data, seat, askAgain) {
  const start = secondSeatUpdates(data)
  try {
    await update(gameRef, { 'players/O': seat, ...start })
    return true
  } catch { /* refused */ }
  const { committed, snapshot } = await claimEmptySeat(child(gameRef, 'players/O'), seat, askAgain)
  if (!committed && snapshot.val()?.playerId !== seat.playerId) return false
  // Seated by an earlier write, the room may be in play, or over, already.
  const started = !committed && (await get(child(gameRef, 'status'))).val() !== 'waiting'
  if (!started) await update(gameRef, start)
  return true
}

// Party seat claim. Capacity, lock and kick are checked against `room` (the
// latest read of games/{id}); the write touches only this player's own seat —
// a create-once transaction on players/{myId}, which rules can hold to
// `playerId === auth.uid` — never anyone else's. `joinedAt` is set here once;
// a returning player's seat is reclaimed as is. In the lobby, or mid-match in
// a game that allows it (registry `midJoin`); a mid-match seat's `joinedAt`
// is server time after the round in flight began, which is what keeps the
// newcomer out of that round (see sketchJoinLogic).
async function joinPartySeat(gameId, room, cfg, { name, avatar, askAgain }) {
  const myId = getPlayerId()
  const midJoin = !!cfg?.midJoin && room?.status === 'playing'
  if (!room || (room.status !== 'waiting' && !midJoin) || !canTakeSeat(room, myId)) return false
  const plan = partyJoinPlan({ players: room.players, myId, status: room.status, maxPlayers: effectiveCap(room, cfg), midJoin })
  if (plan.action === 'reclaim') return true
  if (plan.action !== 'join') return false
  const joinedAt = midJoin ? midJoinSeatTime(getServerNow(), room) : Date.now()
  const seat = { name, joinedAt, playerId: myId, online: true, avatar }
  try {
    const { committed, snapshot } = await claimEmptySeat(ref(db, `games/${gameId}/players/${myId}`), seat, askAgain)
    // A lobby with no moves never bumps lastActivityAt, and the hourly cleanup
    // deletes rooms idle for a day: a join counts as activity.
    if (committed) update(ref(db, `games/${gameId}`), { lastActivityAt: Date.now() }).catch(() => {})
    return committed || !!snapshot?.val()
  } catch { return false }
}
